---
title: "Komga sur Google Cloud Run"
description: "Référence de configuration pour déployer Komga sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Komga_CloudRun.md @ cd6b5825 sha256:b8d967535b85 -->

# Komga sur Google Cloud Run {#komga-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Komga_CloudRun.png" alt="Komga on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Komga est un serveur multimédia gratuit, open source et auto-hébergé pour les bandes dessinées, les mangas et les collections de livres numériques (Kotlin/Jersey, Spring Boot). Il offre une interface de lecture Web épurée, des flux OPDS, des collections, des listes de lecture et une recherche en texte intégral dans votre bibliothèque. Ce module déploie Komga sur **Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Komga ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toute application Cloud Run — identité de service, ingress et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, référez-vous au [guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Komga sur RAD, et comparaison {#what-komga-costs-on-rad-and-how-that-compares}

**Komga sur le module Cloud Run de RAD coûte environ 33 $ par mois dans un projet Google Cloud dont vous êtes propriétaire, plus des frais de module uniques de 40 crédits (4,00 $).** Komga est gratuit et open source, sans base de données à exécuter — son catalogue réside dans un fichier SQLite intégré sur le serveur de fichiers partagé. Si vous n'en avez besoin que de manière occasionnelle, un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, ramenant ainsi ces 33 $ à quelques dollars par mois. Consultez la section **Le suspendre gratuitement** ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 40 crédits (4,00 $ US au prix de la recharge) | 36,0 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation, environ **33 US$ par mois** pour la configuration par défaut (tableau ci-dessous) | Facturé à l'heure en crédits ; RAD publie **23 crédits par jour**, environ 690 par mois (environ 69 US$ au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins sur une formule mensuelle. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas de deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1x vCPU / 1 Gio (chaud) | 13,14 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5,00 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ US |
| **Total** | **environ 33 US$** |

### Comment cela se compare {#how-it-compares}

- **Aucun fournisseur ne vend de SaaS Komga hébergé** — il s'agit par conception d'un serveur multimédia auto-hébergé, il n'y a donc pas de prix officiel de comparaison.
- **Komga est léger** (1 vCPU/1 GiB, pas de base de données), de sorte qu'une machine autogérée plus petite/moins chère que la classe de comparaison habituelle suffit souvent — une petite instance Hetzner ou DigitalOcean bien en deçà de la classe 2 vCPU/4 Go à 24 $/mois peut l'exécuter, en plus de votre propre temps pour le système d'exploitation, les sauvegardes et les correctifs de sécurité.
- Le chiffre de RAD est plus élevé principalement en raison de la passerelle NAT et du serveur de fichiers toujours actifs plutôt que de Komga lui-même, ce qui explique pourquoi l'écart se réduit si ce projet exécute déjà une autre application partageant ces ressources.
- Consultez le [guide GKE](Komga_GKE.md) si vous préférez l'exécuter aux côtés d'autres charges de travail Kubernetes.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Komga s'exécute dans **un projet géré par RAD pour vous**, vous avez une deuxième option qui va bien au-delà de la mise à l'échelle à zéro : **supprimez l'ensemble du projet et restaurez-le dans les 30 jours pour presque rien.** Cela convient bien mieux à Komga dont vous n'avez besoin qu'occasionnellement — un projet de cours, une démo, une évaluation de courte durée — que de le faire fonctionner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas immédiatement le projet : il le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est appliqué pendant cette période d'attente. Contrairement à la suppression d'un seul module, cela ne détruit aucune machine virtuelle ni aucune ressource de calcul propre à Komga une par une — l'ensemble du projet et tout ce qu'il contient s'arrête simplement.
- **La restauration est une vérification, pas une reconstruction.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google de récupérer le projet et de rattacher son compte de facturation, puis vous demande d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Comme rien n'a été détruit individuellement, cette mise à jour trouve les mêmes ressources déjà présentes — c'est une vérification, pas une reconstruction, et une mise à jour ne facture jamais les frais de module à nouveau. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), donc une restauration ne coûte normalement aucun crédit.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (pas un projet que vous apportez et dont RAD ne gère que la facturation), et vous le restaurez vous-même dans les 30 jours — après cela, Google le supprime définitivement. La restauration est admise comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours dépasser le seuil du palier (100 crédits pour le palier sandbox qui convient à la plupart des utilisations d'étude et de démonstration). Google indique que la plupart des services sont de nouveau pleinement fonctionnels dans les 36 heures suivant une restauration.
- **Une réelle lacune : le bucket de sauvegarde ne survit pas.** Les sauvegardes nocturnes de Komga sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression douce Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Komga et souhaitez conserver ce travail, copiez une sauvegarde en dehors (vers Google Drive ou un bucket hors du projet) avant la suppression, de la même manière que pour le workflow de redéploiement ci-dessous. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Ce module maintient Cloud Run à chaud (au moins une instance allouée) plutôt que de passer entièrement à zéro, de sorte qu'une partie de son coût est déjà continue. L'option ci-dessus ne s'applique qu'aux projets gérés par RAD ; **dans votre propre projet, ou une fois la période de 30 jours écoulée, la méthode pour cesser de payer consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 40 crédits (4,00 $), car RAD recrée le projet et les services partagés avant Komga. La suppression ne fait faire des économies que si Komga devait autrement rester inutilisé pendant environ cinq jours ou plus, que ce soit dans votre propre projet (environ 1,09 $ par jour) ou dans un projet géré par RAD (23 crédits par jour).
- **Supprimez tout ce que Komga utilise.** La majeure partie du coût d'exécution provient généralement de la VM partagée de fichiers/cache. Celle-ci ne s'arrête que lorsque rien d'autre dans le projet ne l'utilise. Par conséquent, supprimer Komga alors qu'un autre élément partage le projet n'économise que la partie de calcul propre à Komga.
- **Conservez d'abord vos données.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session Komga pour une classe. Chaque participant dispose de Komga dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places à l'avance, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session, et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute Komga pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin de l'engagement, le partenaire transfère le projet, et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix publics de Google Cloud issus de l'API Cloud Billing Catalog ; frais RAD et estimation journalière de 15 crédits sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de récupération de 30 jours et les informations concernant les objets Cloud Storage sans suppression douce (soft delete). Les prix sont sujets à modification ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Komga s'exécute sous la forme d'un conteneur JVM unique sur Cloud Run v2. Le déploiement relie un ensemble minimal de services Google Cloud — il n'y a pas de base de données externe :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Conteneur JVM (Spring Boot), 1 vCPU / 1 Go par défaut ; instance unique |
| Base de données | Aucune | Komga utilise une base de données SQLite embarquée sous `/config` — aucune instance Cloud SQL n'est créée |
| Stockage partagé | Filestore (NFS) | Monté sur `/config` (`enable_nfs = true`) ; héberge les bases de données SQLite et l'index |
| Stockage d'objets | Cloud Storage | Un bucket `storage`, monté sur `/config` via GCS FUSE uniquement si NFS ne l'est pas |
| Secrets | Secret Manager | Mot de passe généré du premier administrateur (`admin_email`) |
| Trafic entrant (Ingress) | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Pas de base de données externe.** Komga stocke son index de bibliothèque, ses utilisateurs, sa progression de lecture et ses paramètres dans une base de données SQLite intégrée — ce qui est confirmé par le problème en amont n° 1327 (demande de fonctionnalité ouverte et non implémentée pour la prise en charge de bases de données externes). `database_type = "NONE"`.
- **Image légère par-dessus l'officielle.** `container_image_source = "custom"` la build
  avec Cloud Build `FROM gotson/komga` ; son point d'entrée crée l'administrateur. Un
  déploiement qui stocke toujours `prebuilt` conserve l'image officielle, **sans**
  l'administrateur automatique.
- **Instance unique uniquement.** `min_instance_count = 1` et `max_instance_count = 1` — Komga sert une bibliothèque SQLite partagée à partir d'un seul volume ; ne pas dépasser 1.
- **`/config` est la source unique de vérité.** La base de données SQLite
  (`database.sqlite`, mode WAL), l'index de recherche Lucene, le cache de miniatures et la file d'attente de jobs résident tous sous `/config` (dééfini via la variable `KOMGA_CONFIGDIR` de l'image), pris en charge par le partage NFS sur Cloud Run.
- **L'administrateur existe avant que le site ne soit accessible.** Un nouveau site démarre avec
  l'administrateur `admin_email` (par défaut `admin@example.com`) et un mot de passe généré dans
  Secret Manager (sortie `admin_password_secret`), afin qu'aucun visiteur ne puisse se l'approprier. Un
  site existant conserve ses comptes et mots de passe ; pour lui, ce secret n'est pas utilisé.
- **Le point de terminaison de santé est `/actuator/health`.** Confirmé via des tests de conteneur locaux pour renvoyer `200 {"status":"UP"}` non authentifié. Le chemin versionné `/api/v1/actuator/health` est protégé par authentification (401) — ne pas y pointer les sondes.
- **Le dimensionnement de la heap JVM est optionnel.** `jvm_heap_max` (vide par défaut) définit `-Xmx` via `JAVA_TOOL_OPTIONS` ; laissez ce champ vide pour permettre à l'ergonomie de la JVM de dimensionner la heap par rapport à `memory_limit`.
- **`/config` ne doit pas se trouver sur GCS FUSE.** gcsfuse ne dispose pas du verrouillage de fichiers et de la mémoire partagée dont a besoin le mode WAL de SQLite, et les deux bases de données y seraient perdues. La configuration par défaut maintient `/config` sur NFS ; les vérifications de démarrage de Komga refusent une base de données sur n'importe quel système de fichiers réseau (elles testent le type de système de fichiers, et non si le verrouillage fonctionne) ; le module définit `KOMGA_DATABASE_CHECKLOCALFILESYSTEM` et `KOMGA_TASKSDB_CHECKLOCALFILESYSTEM` sur `false` uniquement lorsque `/config` est sur NFS. `Komga_GKE` utilise un PVC de type bloc à la place.
- **Un seul conteneur utilise les données à la fois.** L'application conserve ses données dans un fichier que deux conteneurs ne doivent pas utiliser simultanément. Un petit conteneur supplémentaire (`rad-one-owner`) s'en charge. Lors d'une mise à jour, le nouveau conteneur attend que l'ancien se soit arrêté, de sorte que le site est injoignable pendant un court instant (environ 20 à 45 secondes dans les applications mesurées). Au plus un conteneur s'exécute, également avec une valeur `max_instance_count` plus élevée. Si une mise à jour échoue, l'ancienne version continue de tourner ou récupère les données. La **première** mise à jour d'un site antérieur à cette modification est plus longue : environ 7 minutes, le site étant injoignable pendant environ 2 minutes, en deux parties. Ne définissez pas manuellement le dimensionnement à plus d'un conteneur, ne divisez pas les visiteurs entre deux versions et ne revenez pas à une version dépourvue du conteneur supplémentaire. Avec `min_instance_count = 0`, le site peut prendre jusqu'à environ 4 minutes pour répondre après une sortie de veille, environ une fois sur trois ; consultez le guide App_CloudRun.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de services et de ressources sont
rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Komga {#a-cloud-run--the-komga-service}

Komga s'exécute en tant que service Cloud Run v2. Chaque déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour des déploiements en douceur et sécurisés.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud Storage — l'état persistant de Komga {#b-cloud-storage--komgas-persistent-state}

Par défaut, `/config` est le partage **Filestore (NFS)** (`enable_nfs = true`, `nfs_mount_path = "/config"`). Il contient les bases de données SQLite intégrées, l'index de recherche Lucene, le cache de miniatures et les journaux (logs) — tout ce que Komga persiste. Un bucket `storage` est également créé ; il est monté sur `/config` via GCS FUSE uniquement si NFS est désactivé ou monté ailleurs, et cette configuration ne conserve pas les bases de données SQLite.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<storage-bucket>/        # bucket name is in the Outputs
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les options GCS Fuse et CMEK.

### C. Secret Manager {#c-secret-manager}

Le mot de passe généré du premier administrateur est stocké dans Secret Manager ; la sortie
`admin_password_secret` nomme le secret. Il n'est lu que tant que le site n'a aucun utilisateur : un
mot de passe modifié ultérieurement dans Komga n'est pas réécrit, et la modification du secret ne modifie pas
Komga. Les entrées que vous ajoutez vous-même via `secret_environment_variables` se trouvent également ici.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~komga"
  ```

### D. Réseau et ingress {#d-networking--ingress}

Le service est accessible via son URL `run.app` par défaut. Un équilibreur de charge HTTPS externe doté d'un domaine personnalisé, Cloud CDN et Cloud Armor peut être superposé.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### E. Cloud Logging et Monitoring {#e-cloud-logging--monitoring}

Les journaux des conteneurs sont acheminés vers Cloud Logging ; les métriques Cloud Run sont acheminées vers Cloud Monitoring,
avec des tests de disponibilité (uptime checks) et des politiques d'alerte optionnels.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Komga {#3-komga-application-behaviour}

- **Pas de configuration de base de données au premier déploiement.** Il n'y a pas de job `db-init` — Komga exécute ses propres migrations de schéma Flyway sur la base de données SQLite embarquée au premier démarrage (confirmé via les journaux de conteneur locaux : `org.flywaydb.core.FlywayExecutor`, `Successfully validated 90 migrations`).
- **Première connexion.** Ouvrez l'URL du service et connectez-vous avec `admin_email` et le mot de passe
  provenant du secret nommé par la sortie `admin_password_secret`, puis modifiez le mot de passe dans
  Komga. Si le conteneur ne peut pas déterminer s'il y a un administrateur, il s'arrête et redémarre
  au lieu d'ouvrir le site.
- **Ajouter une bibliothèque après la première connexion.** Une fois connecté, ajoutez une « library » pointant vers un chemin de média monté (voir `gcs_volumes` pour un stockage additionnel de bandes dessinées/livres principalement en lecture seule) et déclenchez un scan. Il s'agit d'une étape manuelle pour l'opérateur ; aucun job d'initialisation ne l'amorce.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent `/actuator/health` (non authentifié, `200 {"status":"UP"}` une fois prêt). N'utilisez **pas** `/api/v1/actuator/health` — confirmé via des tests locaux pour renvoyer `401
  Unauthorized` même lorsque l'application est entièrement saine.
- **Bibliothèque partagée unique, instance unique.** La base de données SQLite de Komga est un fichier unique sur un volume monté — exécuter plus d'une instance risque de corrompre ce fichier en raison d'écritures concurrentes. Conservez `max_instance_count = 1`.
- **Dimensionnement de la heap JVM.** Aucun plancher mémoire officiel n'est documenté en amont ; le module définit `memory_limit = 1Gi` de manière conservatrice par défaut. Pour de très grandes bibliothèques (index Lucene lourd + cache de miniatures important), augmentez `memory_limit` et définissez éventuellement `jvm_heap_max` pour limiter explicitement `-Xmx` de la JVM.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Komga sont listés ; toutes les autres entrées sont héritées de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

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
| `application_name` | `komga` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_display_name` | `Komga` | Nom explicite affiché dans la console. |
| `description` | _(défini)_ | Description du service. |
| `application_version` | `latest` | Version de l'image `gotson/komga` officielle sur laquelle builder ou, avec `prebuilt`, à déployer. |
| `admin_email` | `admin@example.com` | E-mail de connexion du premier administrateur. Utilisé uniquement tant que le site n'a aucun utilisateur. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `custom` | `custom` (par défaut) builde une image légère par-dessus l'image `gotson/komga` officielle qui crée l'administrateur avant qu'un nouveau site ne soit accessible. `prebuilt` exécute l'image officielle inchangée, et le premier visiteur d'un nouveau site en devient l'administrateur. |
| `cpu_limit` | `1000m` | CPU par instance. |
| `memory_limit` | `1Gi` | Mémoire par instance ; à augmenter pour les très grandes bibliothèques. |
| `min_instance_count` | `1` | Maintenir à `1` pour éviter les démarrages à froid pendant la reconstruction de l'index Lucene au démarrage. |
| `max_instance_count` | `1` | **Ne pas augmenter** — Komga sert une bibliothèque SQLite partagée unique. |
| `container_port` | `25600` | Port HTTP par défaut de Komga. |
| `execution_environment` | `gen2` | Gen2 requis pour les montages GCS Fuse. |
| `timeout_seconds` | `300` | Durée maximale de la requête (0–3600 secondes). |
| `enable_cloudsql_volume` | `false` | Komga n'a pas de Cloud SQL — garder `false`. |
| `enable_image_mirroring` | `true` | Mettre l'image Komga en miroir dans Artifact Registry. |
| `jvm_heap_max` | `""` | `-Xmx` JVM facultatif via `JAVA_TOOL_OPTIONS` (par exemple `"512m"`, `"1g"`). |
| `traffic_split` | `[]` | Répartir le trafic entre les révisions pour des déploiements échelonnés. |
| `max_revisions_to_retain` | `7` | Déclaré pour la parité de convention ; non référencé par le déploiement de ce module. |

### Groupe 5 — Contrôle d'accès et d'ingress {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Accès public à l'interface de lecture. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Acheminer uniquement le trafic RFC 1918 via VPC. |
| `enable_iap` | `false` | Exiger la connexion Google devant l'authentification propre à Komga. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder via IAP. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres supplémentaires non secrets. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence de notification de rotation de Secret Manager. |

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). En l'absence de base de données SQL, le job `SERVICE-files-export` archive le dossier du site sur le disque partagé, avec une copie vérifiée de chaque fichier SQLite, et copie le bucket `storage`. |
| `backup_retention_days` | `7` | Rétention ; augmenter pour la production/conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | options de restauration | Restaure les fichiers du site à partir d'une archive de son job de sauvegarde (`backup_source = "gcs"` uniquement) dans un **nouveau** site, avant le démarrage de l'application ; un site dont le dossier sur le disque partagé contient déjà des fichiers est refusé. Consultez [App_CloudRun](App_CloudRun.md). |

### Groupe 8 — CI/CD et Binary Authorization {#group-8--cicd--binary-authorization}

Intégration standard App_CloudRun Cloud Build / Cloud Deploy — voir
[App_CloudRun](App_CloudRun.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 9 — Scripts SQL personnalisés {#group-9--custom-sql-scripts}

Non applicable — Komga n'a pas de base de données SQL. `enable_custom_sql_scripts` et les variables associées ne sont déclarées que par convention.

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
| `storage_buckets` | `[]` | Buckets GCS supplémentaires au-delà du bucket `storage` provisionné automatiquement. |
| `enable_nfs` | `true` | Provisionne une instance Cloud Filestore (NFS) montée dans le service. Nécessite l'environnement d'exécution gen2. |
| `gcs_volumes` | `[]` | Points de montage de volumes GCS FUSE supplémentaires — par exemple, un bucket de bibliothèque de bandes dessinées/livres séparé en lecture seule, monté en lecture seule. Le bucket `storage` est monté sur `/config` uniquement lorsque NFS ne l'est pas. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

Non applicable — `database_type` est fixé à `NONE`. Toutes les variables liées à la base de données sont déclarées pour la parité de convention et transmises au socle sans effet.

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Komga n'a pas besoin de job d'initialisation par défaut. |
| `cron_jobs` | `[]` | Cloud Scheduler + Cloud Run Jobs planifiés, par exemple pour les tâches de maintenance de la bibliothèque. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/actuator/health`, délai de 15s | Sonde de démarrage. |
| `liveness_probe` | HTTP `/actuator/health`, délai de 30s | Sonde de vivacité. |
| `startup_probe_config` | HTTP `/actuator/health` | Sonde structurée alternative. |
| `health_check_config` | HTTP `/actuator/health` | Sonde de vivacité (liveness) structurée alternative. |
| `uptime_check_config` | `{ enabled=false, path="/actuator/health" }` | Test de disponibilité (uptime check) Cloud Monitoring ; désactivé par défaut. |
| `alert_policies` | `[]` | Politiques d'alerte métrique. |

### Groupe 23 — VPC Service Controls et journalisation d'audit {#group-23--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Retourné lors d'un déploiement réussi — le moyen le plus rapide de localiser et
d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `komga_url` | URL VPC interne du service (accessible uniquement à l'intérieur du VPC lorsque `ingress_settings = "internal"`). |
| `service_location` | Région dans laquelle le service s'exécute. |
| `stage_services` | URL de service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `initialization_jobs` | Noms des jobs de configuration (vides par défaut). |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | État et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et état CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du premier administrateur (`admin_email`). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation inhérente au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment du plan. La plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `max_instance_count` | `1` (ne jamais augmenter) | Critique | Plusieurs instances écrivant simultanément dans le même fichier SQLite risquent de corrompre la base de données. |
| Health probe path | `/actuator/health` | Critique | `/api/v1/actuator/health` est protégé par authentification (401) — l'utiliser comme chemin de sonde empêche le réplica / pod d'atteindre l'état Ready, même si Komga est parfaitement sain. |
| `enable_nfs` / `nfs_mount_path` | `true` / `/config` | Critique | Sortir `/config` de NFS le place sur GCS FUSE (ou sur un disque éphémère), où les bases de données SQLite ne sont pas persistées. |
| Premier administrateur | Se connecter et modifier le mot de passe généré | Moyen | Le mot de passe reste lisible dans Secret Manager pour toute personne ayant accès aux secrets du projet tant qu'il n'est pas modifié dans Komga. |
| `min_instance_count` | `1` | Moyen | La mise à l'échelle à zéro (scale-to-zero) ajoute une latence de démarrage à froid (cold start), incluant une reconstruction de l'index Lucene à chaque démarrage à froid. |
| `memory_limit` | `1Gi`, à augmenter pour les bibliothèques volumineuses | Moyen | Une mémoire sous-dimensionnée peut provoquer un kill OOM lors d'un scan de bibliothèque important (index Lucene + cache de miniatures conservés dans la heap de la JVM). |
| `container_image_source` | `custom` | Élevé | Avec `prebuilt`, un nouveau site n'a pas d'administrateur, et le premier visiteur qui atteint l'URL le devient. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité de service, mise à l'échelle et concurrence, trafic entrant et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_CloudRun](App_CloudRun.md)**. La configuration applicative spécifique à Komga partagée avec la variante GKE est décrite dans **[Komga_Common](Komga_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Komga sur Cloud Run](../labs/Komga_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Komga sur GKE Autopilot](Komga_GKE.md) — la même application sur Kubernetes, pour les cas où vous avez besoin de l'autre cible de déploiement.
- [Komga Common — Configuration d'application partagée](Komga_Common.md) — la configuration partagée par les deux cibles de déploiement.
