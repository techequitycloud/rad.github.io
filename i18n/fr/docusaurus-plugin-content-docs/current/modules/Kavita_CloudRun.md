---
title: "Kavita sur Google Cloud Run"
description: "Référence de configuration pour déployer Kavita sur Google Cloud Run avec le module RAD — variables, architecture, réseau et exploitation."
---

<!-- translated-from: docs/modules/Kavita_CloudRun.md @ 3ab7d334 sha256:e740460873d8 -->

# Kavita sur Google Cloud Run {#kavita-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Kavita_CloudRun.png" alt="Kavita sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Kavita est un serveur de lecture et de bibliothèque numérique rapide et auto-hébergé pour les bandes dessinées, les mangas et les e-books. Il offre une interface web épurée, des flux OPDS, des collections, des listes de lecture et une recherche textuelle complète dans votre bibliothèque. Construit sur .NET avec une base de données SQLite interne, ce module déploie Kavita sur **Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Kavita et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité de service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du module socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Kavita sur RAD, et comment cela se compare {#what-kavita-costs-on-rad-and-how-that-compares}

**Kavita sur le module Cloud Run de RAD coûte environ 19 $ US par mois dans votre propre projet, plus des frais de module de 40 crédits (4 $ US) une fois par déploiement.** Si vous ne lisez que par intermittence plutôt que continuellement, consultez la section "Mettez-le en pause gratuitement" ci-dessous pour arrêter de payer sans perdre votre progression de lecture. Kavita est également disponible en tant que module GKE, qui coûte plus cher ici (environ 42 $ US/mois) en raison des frais de gestion du cluster — Cloud Run est le choix le moins cher, sauf si vous utilisez déjà GKE Autopilot pour d'autres applications.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 40 crédits (4,00 $ US) | 36 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés pour le temps de build à la minute | Idem |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation, environ **19,14 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **17 crédits par jour**, environ 510 par mois (environ 51 $ US au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est détenu en réserve |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ US pour une recharge ponctuelle, moins sur un plan. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par chaque application du projet, de sorte qu'une deuxième application n'ajoute pas de deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (module par défaut) | Par mois |
|---|---|
| Cloud Run, 1x vCPU / 1 GiB (chaud) | 13,14 $ US |
| Cloud NAT et réseau | 5,00 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ US |
| **Total** | **environ 19,14 $ US** |

### Comment cela se compare {#how-it-compares}

- Kavita n'a pas de plan SaaS hébergé officiel à comparer — il est livré purement comme un serveur de lecture auto-hébergé avec une base de données SQLite interne — donc la comparaison honnête est un serveur nu.
- L'empreinte de Kavita est légère (1 vCPU, 1 GiB), donc même un niveau de VPS moins cher/plus petit que ceux ci-dessous ferait fonctionner confortablement une bibliothèque personnelle ; à titre de référence, un Hetzner CPX22 ou un droplet DigitalOcean 2 vCPU/4 Go coûte environ 24 $/mois, et un GCP Compute Engine e2-standard-2 environ 49 $/mois.
- Ce que RAD ajoute par rapport à un VPS nu : persistance basée sur Cloud Storage, mise en réseau et surveillance gérées — Kavita n'a pas besoin de service de base de données séparé, donc la majeure partie de la valeur ici est opérationnelle plutôt que d'administration de base de données.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Kavita s'exécute dans un projet géré par RAD pour vous et que vous prévoyez d'y revenir (une pause entre deux cours, un creux saisonnier ou tout simplement l'incertitude quant à votre besoin le mois prochain), c'est la meilleure option, et elle ne coûte presque rien.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration. Par conséquent, la restauration ne peut pas être considérée comme une méthode fiable pour récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet : c'est la suppression douce (soft delete) récupérable de 30 jours propre à Google. Contrairement à la suppression de Kavita en tant que module unique, cela ne supprime pas un par un le service Cloud Run/GKE et la mise en réseau : tout le projet s'arrête simplement et rien n'est facturé pendant l'attente, puisque la facturation est déjà dissociée.

La restauration, effectuée dans les 30 jours et uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et rattaché son compte de facturation, puis vous demande d'exécuter Update sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucun élément n'a été détruit individuellement, cet Update constate que les mêmes ressources sont déjà présentes : il s'agit d'une vérification, et non d'une reconstruction, et un Update ne refacture jamais les frais de module. Les updates sont inclus dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Conditions requises : vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez le restaurer vous-même dans les 30 jours (passé ce délai, Google le supprime définitivement) et la restauration est admise de la même manière que la création d'un projet, de sorte que votre solde de crédits achetés doit toujours atteindre le seuil minimal du palier (100 crédits pour le palier sandbox, que la plupart utilisent, conviennent). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.

Une lacune importante : les sauvegardes nocturnes sont écrites dans un bucket situé à l'intérieur du projet, et ce bucket conserve les objets supprimés pendant seulement 7 jours (suppression douce de Cloud Storage, telle que configurée par le module). Par conséquent, ne comptez pas dessus une fois que vous avez supprimé le projet, même si le projet lui-même reste récupérable pendant 30 jours. L'exportation nocturne propre à Kavita couvre sa base de données SQLite (progression de lecture, collections, listes de lecture) ; pour une installation par défaut, c'est la seule copie qui vaille la peine d'être conservée, puisque les fichiers source de votre bibliothèque proviennent généralement d'ailleurs.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois que la fenêtre de 30 jours ci-dessus est passée, la solution de repli est de supprimer Kavita purement et simplement et de le redéployer plus tard.

- **Ce que coûte un redéploiement :** les frais de module à nouveau (les builds sont inclus) — les frais de module indiqués ci-dessus.
- **Quand cela en vaut la peine :** la suppression ne permet d'économiser de l'argent que si Kavita devait rester inutilisé pendant environ 7 jours ou plus dans votre propre projet (environ 5 jours ou plus dans un projet géré par RAD). Kavita n'a pas de base de données ou de VM partagée propre, donc sa suppression supprime à elle seule son coût d'exécution total.
- **Conservez d'abord les données.** Les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du déploiement, et ce bucket est supprimé avec lui — copiez la dernière sauvegarde (vers Google Drive, ou un bucket que vous conservez) avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés retournent au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing Catalog ; frais RAD et estimation des crédits quotidiens de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Google Cloud : supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour le mécanisme de pause/restauration. Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.

---

## 1. Vue d'ensemble {#1-overview}

Kavita s'exécute sous forme de conteneur .NET unique sur Cloud Run v2 **sans
base de données ni cache externes** — tout ce dont il a besoin (paramètres,
base de données SQLite interne et index de bibliothèque) réside sur le disque
dans `/kavita/config`.

| Capacité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | Cloud Run v2 | Conteneur Web .NET sur le port 5000, `1000m` de processeur / `1Gi` de mémoire par défaut ; `min=1`/`max=1` |
| Base de données | **Aucune** — SQLite interne | `database_type` est fixé à `NONE` par `Kavita_Common` ; aucune instance Cloud SQL n'est créée |
| Persistance des données | Bucket Cloud Storage monté via **GCS Fuse** | `/kavita/config` contient la base de données SQLite (`kavita.db`), les paramètres, les couvertures et les journaux — c'est la **seule** option de persistance de Cloud Run (pas de PVC de type bloc) |
| Stockage d'objets | Cloud Storage | Un bucket `storage` est provisionné automatiquement et monté sur `/kavita/config` |
| Secrets | Secret Manager | Mot de passe généré du premier administrateur, `admin` |
| Trafic entrant | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **SQLite n'a d'autre choix que de résider sur GCS Fuse ici.** Cloud Run ne
  propose pas d'option de volume persistant (PVC) de type bloc, de sorte que
  `/kavita/config` (la base de données SQLite et les paramètres de Kavita) est toujours
  monté via gcsfuse. C'est le seul endroit de ce module où la mise en garde
  habituelle du dépôt (« gcsfuse corrompt SQLite ») est inévitable plutôt
  qu'une erreur de configuration — la description du module elle-même
  recommande [Kavita_GKE](Kavita_GKE.md) pour les bibliothèques de production,
  où les mêmes données résident à la place sur un véritable PVC de type bloc.
  Considérez `Kavita_CloudRun` comme étant le mieux adapté aux bibliothèques légères à
  moyennes.
- **`min_instance_count` a pour valeur par défaut `1`, et non `0`.** Contrairement à la
  plupart des modules d'application Cloud Run (dont le comportement par défaut
  est de passer à zéro), Kavita maintient une instance toujours chaude par
  défaut, évitant ainsi les délais de démarrage à froid lorsqu'il recharge son
  index de bibliothèque et remonte le volume gcsfuse.
- **`max_instance_count` est figé à `1`.** Kavita ne dispose d'aucun mécanisme de
  mise en cluster ou de coordination des écritures partagées ; une deuxième
  instance écrivant dans le même fichier SQLite monté par gcsfuse risquerait de
  corrompre l'index de la bibliothèque.
- **Pas de base de données, pas de Redis.** `database_type` est fixé à `NONE`, et Redis
  est désactivé de force : `main.tf` code en dur `enable_redis = false` indépendamment de la
  valeur par défaut héritée du socle pour cette variable (`true`) — Kavita n'a
  aucune utilité pour une file d'attente ou un cache.
- **L'administrateur existe avant que le site ne soit accessible.** Un nouveau
  site démarre avec l'administrateur `admin` et un mot de passe généré dans
  Secret Manager (sortie `admin_password_secret`), de sorte qu'aucun visiteur ne peut se
  l'approprier. Un site existant conserve ses comptes et mots de passe ; pour
  lui, ce secret n'est pas utilisé.
- **Image personnalisée, tag de version épinglé.** Le Dockerfile enveloppe
  finement `jvmilazz0/kavita:${KAVITA_VERSION}`. `application_version = "latest"` se résout
  par un argument de build épinglé `KAVITA_VERSION = 0.9.2` dans `Kavita_Common` (et non le
  générique `APP_VERSION` injecté par le socle) — augmenter la version nécessite de
  modifier cette valeur épinglée et de relancer un build, et non de simple
  redéploiement.
- **Le chemin de santé est `/api/health`, non authentifié, pour les deux sondes.**
  La sonde de démarrage (startup) dispose d'un budget d'échecs généreux pour
  tolérer l'indexation de la bibliothèque lors du tout premier démarrage.
- **Seul le répertoire d'état de Kavita est persistant avec ce module.** Le
  contenu réel de la bibliothèque (bandes dessinées, mangas, livres
  numériques) n'est pas provisionné ici — ajoutez votre propre `gcs_volumes` (ou NFS)
  pour le contenu et enregistrez-le en tant que bibliothèque dans l'interface
  utilisateur de Kavita après le déploiement.
- **Un seul conteneur utilise les données à la fois.** L'application conserve ses données dans un fichier que deux conteneurs ne doivent pas utiliser en même temps. Un petit conteneur supplémentaire (`rad-one-owner`) s'en charge. Lors d'une mise à jour, le nouveau conteneur attend que l'ancien se soit arrêté, de sorte que le site est brièvement injoignable (environ 20 à 45 secondes dans les applications mesurées). Au plus un conteneur s'exécute, également avec un `max_instance_count` plus élevé. Si une mise à jour échoue, l'ancienne version continue de tourner ou récupère les données. La **première** mise à jour d'un site datant d'avant ce changement est plus longue : environ 7 minutes, le site étant injoignable pendant environ 2 minutes, en deux étapes. Ne configurez pas manuellement la mise à l'échelle à plus d'un conteneur, ne répartissez pas les visiteurs entre deux versions et ne revenez pas à une version dépourvue du conteneur supplémentaire. Avec `min_instance_count = 0`, le site peut mettre jusqu'à environ 4 minutes à répondre après une sortie de veille, environ 1 fois sur 3 ; consultez le guide App_CloudRun.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de services et de ressources sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Kavita {#a-cloud-run--the-kavita-service}

Kavita s'exécute comme un service Cloud Run v2 unique. Comme il s'agit d'une application SQLite à écrivain unique, sauvegardée par un volume monté sur gcsfuse, ne pas augmenter `max_instance_count` au-dessus de 1.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les logs et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud Storage — le bucket d'état de configuration/bibliothèque monté sur GCS Fuse {#b-cloud-storage--the-gcs-fusemounted-configlibrary-state-bucket}

`Kavita_Common` provisionne un seul bucket Cloud Storage (suffixe `storage`) et ce module le monte à `/kavita/config` via GCS Fuse. Il contient la base de données SQLite de Kavita (`kavita.db`), les images de couverture, les signets, les sauvegardes et les logs — en fait, tout l'état durable de Kavita. Des buckets supplémentaires peuvent être déclarés via `storage_buckets`, et des montages de contenu en lecture seule supplémentaires via `gcs_volumes`.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~kavita"
  gcloud storage ls gs://<config-bucket>/        # bucket name is in the Outputs
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les options de montage GCS Fuse et CMEK.

### C. Secret Manager {#c-secret-manager}

Le mot de passe généré du premier administrateur (`admin`) est stocké dans Secret Manager ; la sortie `admin_password_secret` nomme le secret. Il n'est lu que tant que le site n'a pas d'administrateur : un mot de passe modifié dans Kavita n'est pas réécrit, et modifier le secret ne modifie pas Kavita. La propre clé de signature JWT de Kavita (`TokenKey`) est générée automatiquement par l'application au premier démarrage et persistée sur le volume `/kavita/config` monté via gcsfuse, et non dans Secret Manager. Tous les secrets que vous ajoutez vous-même via `secret_environment_variables` transitent par Secret Manager comme pour tout autre module d'application.

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~kavita"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour plus de détails sur l'injection et la rotation.

### D. Réseau et ingress {#d-networking--ingress}

Le service est accessible par son URL `run.app` par défaut (`ingress_settings =
"all"`), ce qui permet aux navigateurs, aux applications de lecture mobiles et aux clients OPDS de l'atteindre directement. Un équilibreur de charge HTTPS externe avec un domaine personnalisé, Cloud CDN et Cloud Armor peuvent être superposés ; les paramètres d'ingress et de contrôle d'egress VPC contrôlent la connectivité.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### E. Cloud Logging et Monitoring {#e-cloud-logging--monitoring}

Les logs des conteneurs sont envoyés à Cloud Logging ; les métriques Cloud Run sont envoyées à Cloud Monitoring, avec des tests de disponibilité et des stratégies d'alerte facultatifs.

- **Console :** Logging → Explorateur de logs ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Kavita {#3-kavita-application-behaviour}

> **La dernière minute peut manquer après un plantage.** La base de données en direct, avec sa bibliothèque, ses utilisateurs et leur progression de lecture, réside dans un bucket Cloud Storage, et ce bucket reçoit les modifications un peu plus tard que le moment où l'application les écrit. Mesuré sur PocketBase : une copie du bucket avait 53 secondes de retard, et 7 enregistrements sur 115 manquaient après une restauration depuis celui-ci. Cela n'a pas été mesuré sur cette application, dont la base de données rassemble d'abord les modifications dans un second fichier, comme le fait celle de PocketBase. La même règle s'applique à chaque sauvegarde nocturne, qui effectue une copie du bucket. Pour des travaux impossibles à refaire, utilisez [Kavita_GKE](Kavita_GKE.md), qui conserve par défaut la base de données sur son propre disque.

- **Pas de configuration de base de données au premier déploiement.** Kavita ne possède pas de job `db-init` — il n'y a pas de base de données externe à amorcer. `initialization_jobs` utilise par défaut une liste vide ; seuls les jobs personnalisés que vous fournissez sont exécutés.
- **Pas d'étape de migration.** Kavita crée et migre son propre schéma SQLite interne au premier démarrage ; la mise à niveau de `application_version` (et la reconstruction) applique automatiquement les modifications de schéma sans nécessiter de job de migration séparé.
- **Pas de secret immuable.** Contrairement à la plupart des modules applicatifs, aucune clé de chiffrement, aucun jeton d'administrateur et aucun secret JWT n'est généré dans Secret Manager. Le propre JWT `TokenKey` de Kavita est généré en interne au premier démarrage et conservé sur le volume `/kavita/config` — rien à faire pivoter ni à perdre de vue au niveau de Terraform.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent toutes deux le point de terminaison public et non authentifié **`/api/health`**. La sonde de démarrage utilise un budget d'échec plus long (`initial_delay_seconds = 15`, `period_seconds = 10`, `failure_threshold = 55`) pour tolérer un indexement de bibliothèque plus lent au premier démarrage avant que la sonde de vivacité (`initial_delay_seconds = 30`, `period_seconds = 30`, `failure_threshold = 3`) ne prenne le relais.
- **Première connexion.** Ouvrez l'URL du service et connectez-vous en tant que `admin` avec le mot de passe provenant du secret nommé par la sortie `admin_password_secret`, changez le mot de passe dans Kavita et ajoutez votre première bibliothèque. Si le conteneur ne peut pas déterminer s'il existe un administrateur, il s'arrête et redémarre au lieu d'ouvrir le site.
- **Redis est désactivé de force.** `main.tf` définit `enable_redis = false` de manière inconditionnelle lors de l'appel de `App_CloudRun`, remplaçant la propre valeur par défaut `enable_redis = true` du socle — aucun `REDIS_HOST`/`REDIS_PORT` n'est jamais injecté, et les variables `redis_host`/`redis_port`/`redis_auth` n'ont aucun effet.
- **`enable_cloudsql_volume` est définitivement désactivé.** `main.tf` transmet `enable_cloudsql_volume = false` directement au socle, indépendamment de la variable (dont la valeur par défaut est également `false`) — Kavita ne dispose d'aucun sidecar Cloud SQL Auth Proxy.
- **Build d'image personnalisé.** Le conteneur est construit à partir d'un Dockerfile wrapper minimal (`FROM jvmilazz0/kavita:${KAVITA_VERSION}`) ; `application_version = "latest"` se résout à l'argument de build `KAVITA_VERSION = 0.9.2` épinglé (une mise à niveau de version nécessite de modifier la valeur épinglée dans `Kavita_Common`, puis d'effectuer un nouveau rebuild — voir la convention « images de base avec tag latest » du dépôt).
- **Inspecter le service et son état monté :**
  ```bash
  gcloud run services describe <service-name> \
    --region "$REGION" --project "$PROJECT" \
    --format='value(status.url)'
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Kavita sont listés ; toute autre entrée est héritée de [App_CloudRun](App_CloudRun.md) avec son comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(obligatoire)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | E-mails ayant accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Par défaut | Description |
|---|---|---|
| `application_name` | `kavita` | Nom de base des ressources. Ne le modifiez pas après le premier déploiement. |
| `application_display_name` | `Kavita` | Nom lisible par l'homme affiché dans la console. |
| `description` | `Kavita — self-hosted comics, manga and ebook server (.NET, SQLite)` | Description du service. |
| `application_version` | `latest` | Tag d'image Kavita ; `latest` pointe vers l'argument de build `KAVITA_VERSION = 0.9.2` épinglé dans `Kavita_Common`. |

> **Avant la mise à jour vers la version 0.9.2.** Avec `application_version = "latest"`, un site effectue cette étape lors de sa
> prochaine mise à jour. Effectuez d'abord une sauvegarde : la nouvelle version modifie les données du
> site, et la version 0.8.7 pourrait ne plus être en mesure de les lire ensuite. Pour revenir en arrière,
> installez un nouveau site avec `application_version = "0.8.7"` et restaurez cette sauvegarde dedans. Ce chemin de retour en
> arrière n'a pas été testé.

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définir `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `1000m` | CPU par instance ; Kavita est un serveur .NET léger. |
| `memory_limit` | `1Gi` | Mémoire par instance ; confortable pour les grandes bibliothèques. |
| `min_instance_count` | `1` | Maintenu à 1 par défaut pour éviter les démarrages à froid pendant le chargement de l'index de la bibliothèque — la plupart des modules Cloud Run sont par défaut à `0`. |
| `max_instance_count` | `1` | **Maintenir à 1.** Pas de clustering — une deuxième instance écrivant le même fichier SQLite monté sur gcsfuse risque de corrompre les données. |
| `container_port` | `5000` | Port HTTP fixe de Kavita. |
| `execution_environment` | `gen2` | Requis pour le montage GCS Fuse. |
| `timeout_seconds` | `300` | Durée maximale de la requête (0–3600 secondes). |
| `enable_cloudsql_volume` | `false` | Kavita n'a pas de Cloud SQL ; également codé en dur `false` dans `main.tf` quelle que soit cette valeur. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image Kavita dans Artifact Registry. |
| `container_protocol` | `http1` | HTTP/1.1 est suffisant ; Kavita n'a pas d'utilisation gRPC pour `h2c`. |
| `traffic_split` | `[]` | Répartir le trafic entre les révisions pour les déploiements progressifs. |
| `max_revisions_to_retain` | `7` | Déclaré pour la parité de convention ; non référencé par le déploiement de ce module. |
| `service_annotations` / `service_labels` | `{}` | Annotations/étiquettes personnalisées sur la ressource de service Cloud Run. |

### Groupe 5 — Contrôle d'accès et d'ingress {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Accès public pour l'interface utilisateur de lecture, les flux OPDS et les clients d'applications de lecture. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Acheminer uniquement le trafic RFC 1918 via VPC. |
| `enable_iap` | `false` | Exiger la connexion Google. **Les clients OPDS/applications de lecture mobiles ne peuvent généralement pas terminer le flux d'authentification d'IAP.** |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder via IAP. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires ; Kavita n'en a pas besoin par défaut. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence de notification de rotation de Secret Manager — ne concerne que les secrets que vous ajoutez vous-même ; Kavita n'en crée aucun. |

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

| Variable | Par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; à augmenter pour la production. |
| `enable_backup_import` / `backup_source` / `backup_uri` / `backup_format` | options de restauration | Kavita ne dispose pas de dump de base de données distinct ; son état correspond au répertoire de configuration lui-même, situé dans le bucket `storage`, que le job de sauvegarde copie vers `files/storage/` du bucket de sauvegardes. Restauration lors du déploiement, uniquement sur un **nouveau** site : le job `SERVICE-files-import` recopie le bucket `storage` depuis `files/storage/` du bucket de sauvegardes, et ce uniquement vers un bucket ne contenant aucun fichier (sur un site en cours d'exécution, il s'arrête avec une erreur et ne modifie rien). Il n'y a pas d'archive, le paramètre du fichier de sauvegarde peut donc conserver sa valeur par défaut ; commencez par copier le dossier `files/` de l'ancien site dans le nouveau bucket de sauvegardes. Voir *A site that has only buckets* dans [App_CloudRun](App_CloudRun.md). *Lu depuis le code ; non exécuté en direct.* |

### Groupe 8 — CI/CD et Binary Authorization {#group-8--cicd--binary-authorization}

Intégration standard Cloud Build / Cloud Deploy d'App_CloudRun — voir
[App_CloudRun](App_CloudRun.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Group 9 — Custom SQL Scripts & NFS Instance Discovery {#group-9--custom-sql-scripts--nfs-instance-discovery}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_custom_sql_scripts` | `false` | Non applicable — Kavita n'utilise pas de base de données SQL. |
| `custom_sql_scripts_bucket` / `custom_sql_scripts_path` / `custom_sql_scripts_use_root` | — | Non applicable. |
| `nfs_instance_name` / `nfs_instance_base_name` | `""` / `app-nfs` | Uniquement pertinent si vous ajoutez un montage NFS pour du contenu de bibliothèque distinct ; inutilisé par défaut. Parmi ceux-ci, `nfs_instance_base_name` n'a aucun effet et n'apparaît pas dans le formulaire. |

### Groupe 10 — Cloud Armor, CDN et rétention d'images {#group-10--cloud-armor-cdn--image-retention}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provisionner Global HTTPS LB + Cloud Armor WAF. |
| `admin_ip_ranges` | `[]` | Plages CIDR exemptées des règles WAF. |
| `application_domains` | `[]` | Noms de domaine personnalisés pour le LB HTTPS. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend du LB HTTPS. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(défini)_ | Politique de nettoyage d'Artifact Registry. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Crée le bucket `storage` auto-provisionné (monté à `/kavita/config`) plus tout `storage_buckets`. |
| `storage_buckets` | `[]` | Buckets GCS supplémentaires au-delà du bucket de configuration auto-provisionné. |
| `enable_nfs` | `false` | Désactivé par défaut ; activer uniquement pour monter un contenu de bibliothèque séparé via NFS. |
| `nfs_mount_path` | `/mnt/nfs` | Chemin de montage pour ce partage NFS (distinct de `/kavita/config`). |
| `gcs_volumes` | `[]` | Montages de volumes GCS Fuse supplémentaires — par exemple, un bucket en lecture seule de contenu de bibliothèque. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |
| `enable_redis` / `redis_host` / `redis_port` / `redis_auth` | inerte | Déclaré uniquement pour la mise en miroir des variables de la Fondation — `main.tf` code en dur `enable_redis = false` inconditionnellement ; Kavita n'utilise jamais Redis quelles que soient ces valeurs. |

### Groupe 12 — Backend de base de données (non applicable) {#group-12--database-backend-not-applicable}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Fixé par `Kavita_Common` — Kavita stocke tout dans un fichier SQLite interne ; aucune instance Cloud SQL n'est créée. |
| `database_password_length` | `32` | Non référencé — Kavita n'a pas de base de données SQL. |

Toutes les autres variables liées à la base de données dans ce groupe (`sql_instance_name`, `application_database_name`/`_user`, `enable_mysql_plugins`, `enable_postgres_extensions`, l'ensemble `db_*_env_var_name`, `enable_auto_password_rotation`, etc.) sont déclarées uniquement pour la mise en miroir des variables de la Fondation et n'ont aucun effet sur un déploiement Kavita.

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide — Kavita n'a pas de job `db-init`/migration ; il gère son propre schéma SQLite au premier démarrage. |
| `cron_jobs` | `[]` | Non utilisé par défaut ; ajouter des tâches planifiées personnalisées (par exemple, des instantanés de collection) si nécessaire. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/api/health`, 15s delay | Sonde de démarrage (startup) ; budget d'échec de 55 tentatives pour tolérer l'indexation des bibliothèques au premier démarrage. |
| `liveness_probe` | HTTP `/api/health`, 30s delay | Sonde de vivacité. |
| `startup_probe_config` / `health_check_config` | disabled alt / HTTP `/api/health` | Sondes structurées alternatives (inactives par défaut ; `startup_probe`/`liveness_probe` s'appliquent). |
| `uptime_check_config` | `{ enabled=false, path="/api/health" }` | Test de disponibilité Cloud Monitoring ; désactivé par défaut. |
| `alert_policies` | `[]` | Politiques d'alerte sur les métriques. |

### Groupe 15 — Réseau {#group-15--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `network_name` | `""` | Déclaré pour la mise en miroir de convention ; non transmis à `App_CloudRun` par ce module — le réseau VPC est auto-découvert à la place. |

### Groupe 23 — VPC Service Controls et journalisation d'audit {#group-23--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Logs d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Renvoyées lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `kavita_url` | URL VPC interne pour le service Kavita (port 5000) ; accessible uniquement au sein du VPC lorsque `ingress_settings = "internal"`. |
| `service_location` | Région où le service s'exécute. |
| `stage_services` | URLs de service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL du balanceur de charge HTTPS externe (lorsqu'il est activé). |
| `storage_buckets` | Buckets Cloud Storage créés, incluant le bucket `storage` monté sur `/kavita/config`. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des éventuels jobs d'initialisation personnalisés que vous avez fournis (aucun par défaut). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et statut CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du premier administrateur (nom d'utilisateur `admin`). |

Notez qu'il n'y a pas de sorties `database_*` — Kavita ne provisionne aucune instance Cloud SQL.

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment du plan — un réplica de lecture sans sa primaire, IAP sans identités autorisées, un runtime `gen1` avec un montage GCS Fuse, un `redis_port`/`backup_retention_days` hors plage. Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `/kavita/config` sur GCS Fuse | À n'accepter que pour les bibliothèques légères/moyennes | Critique | GCS Fuse est la seule option de persistance de Cloud Run ; les écritures concurrentes ou les analyses de métadonnées lourdes sur un fichier SQLite géré par gcsfuse risquent de corrompre l'index de la bibliothèque. Pour les bibliothèques volumineuses, utilisez le PVC bloc de [Kavita_GKE](Kavita_GKE.md). |
| `max_instance_count` | `1` | Critique | Kavita ne gère pas le clustering ; une seconde instance écrivant dans le même fichier SQLite monté par gcsfuse corrompt l'index de la bibliothèque et les données administrateur/utilisateur. |
| Stockage du contenu de la bibliothèque | Ajouter `gcs_volumes` (ou NFS) séparément de `/kavita/config` | Élevé | `Kavita_Common` ne conserve que le répertoire d'état de configuration/SQLite — sans montage séparé pour les fichiers de bandes dessinées/mangas/e-books proprement dits, il n'y a nulle part où stocker durablement le contenu de la bibliothèque elle-même. |
| `enable_iap` | `false` sauf si tous les clients le prennent en charge | Élevé | Le flux OPDS de Kavita et les applications clientes de lecture mobiles ne peuvent généralement pas terminer le flux d'authentification de Google IAP, donc activer IAP bloque l'accès aux liseuses bien que l'interface de navigation continue de fonctionner via un défi de navigateur. |
| `ingress_settings` | `all` | Élevé | `internal` empêche l'interface de lecture et les clients OPDS d'atteindre directement le service. |
| Premier administrateur | Se connecter en tant que `admin` et modifier le mot de passe généré | Moyen | Le mot de passe reste lisible dans Secret Manager pour toute personne ayant accès aux secrets du projet tant qu'il n'est pas modifié dans Kavita. |
| `application_version` / `KAVITA_VERSION` | Épingler explicitement pour la production | Moyen | `"latest"` résout vers le `KAVITA_VERSION = 0.9.2` épinglé de `Kavita_Common` ; une mise à jour nécessite de modifier cette valeur épinglée et de relancer le build, pas seulement de redéployer. |
| `min_instance_count` | `1` (par défaut) | Moyen | Définir sur `0` active la mise à l'échelle à zéro mais ajoute de la latence de démarrage à froid pendant que gcsfuse se remonte et que Kavita recharge son index de bibliothèque. |
| `enable_redis` (inerte) | Laisser tel quel | Faible | Définir cette variable n'a aucun effet — `main.tf` force en dur `enable_redis = false` quelle que soit la valeur passée. |
| `enable_cloudsql_volume` | `false` | Faible | Kavita n'utilise jamais Cloud SQL ; la valeur est forcée à `false` dans `main.tf` indépendamment de ce paramètre. |
| `backup_retention_days` | `7` (augmenter pour la prod) | Moyen | Trop court pour la conformité de rétention ; l'intégralité de l'état de Kavita réside dans le répertoire `/kavita/config`, c'est donc le seul chemin de sauvegarde. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité de service, mise à l'échelle et concurrence, trafic entrant et répartition de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_CloudRun](App_CloudRun.md)**. La configuration spécifique à l'application Kavita partagée avec la variante GKE — y compris la manière dont l'administrateur est créé, pourquoi elle n'a pas de base de données, et comment le répertoire d'état `/kavita/config` est monté différemment sur chaque plateforme (GCS Fuse ici par rapport à un PVC bloc sur GKE) — est décrite dans **[Kavita_Common](Kavita_Common.md)**.

<!-- related-guides -->

## Guides connexes {#related-guides}

- [Lab pratique : Kavita sur Cloud Run](../labs/Kavita_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Kavita sur GKE Autopilot](Kavita_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Kavita Common — Configuration d'application partagée](Kavita_Common.md) — la configuration partagée par les deux cibles de déploiement.
