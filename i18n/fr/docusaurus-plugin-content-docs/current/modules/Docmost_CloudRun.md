---
title: "Docmost sur Google Cloud Run"
description: "Référence de configuration pour déployer Docmost sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Docmost_CloudRun.md @ 2ea88681 sha256:42ef23e61911 -->

# Docmost sur Google Cloud Run {#docmost-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Docmost_CloudRun.png" alt="Docmost sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Docmost est une plateforme de documentation et de wiki collaboratif en temps réel open source
(une alternative à Confluence/Notion) conçue sur NestJS. Ce module déploie Docmost sur
**Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui
provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Docmost ainsi que sur la manière de les explorer
et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à
toutes les applications Cloud Run — identité du service, trafic entrant et répartition de charge, mise à l'échelle
et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls,
sauvegardes et cycle de vie du déploiement — reportez-vous au
[guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Docmost sur RAD et comment cela se compare {#what-docmost-costs-on-rad-and-how-that-compares}

**Docmost sur le module Cloud Run de RAD coûte environ 82,03 $ par mois, sans licence par utilisateur.** En comparaison, l'offre Business hébergée de Docmost coûte au minimum 60 $ par mois (6 $ par utilisateur, minimum de 10 utilisateurs). Un serveur auto-géré revient moins cher en espèces, mais vous devez alors gérer vous-même la base de données, les sauvegardes, les correctifs de sécurité et les mises à niveau. GKE Autopilot convient à Docmost si celui-ci doit rester opérationnel en continu ou s'étendre sur plusieurs pods ; pour un coût minimal, ce module Cloud Run constitue déjà l'option la plus économique — consultez le [guide GKE](Docmost_GKE.md) si vous avez besoin de l'autre option. Les chiffres sont valables au 8 octobre 2026 ; les sources sont répertoriées à la fin de cette section.

Si vous n'en avez besoin que de manière occasionnelle (études, démo, activité saisonnière), un projet géré par RAD peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires, ramenant ainsi les 82,03 $ à quelques dollars par mois. Voir **Le suspendre gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 110 crédits (11 $ au prix de la recharge) | 99 crédits (10 % de réduction) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien en cas de suppression ou de build échoué (jusqu'à 10 builds échoués par jour UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **82,03 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Comptabilisé à l'heure en crédits ; RAD publie **67 crédits par jour**, soit environ 2 010 par mois (environ 201 $ au prix de la recharge) |
| Propriété | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console, et un solde minimum acheté est maintenu en réserve |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quels qu'ils soient : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins sur un abonnement mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une seconde application n'ajoute pas de seconde base de données.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, tarifs publics Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1x vCPU / 1 Go (scaleToZero) | 11,58 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, SSD de 10 Go | 51,02 $ |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ |
| Cloud NAT et réseau | 5 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ |
| **Total** | **environ 82,03 $** |

### Comment cela se compare {#how-it-compares}

| Option | Par mois | Qui l'exécute |
|---|---|---|
| Docmost, formule Business (10 utilisateurs) | 60 $ par mois (annuel), minimum de 10 utilisateurs | Docmost |
| **RAD, Cloud Run, votre propre projet** | **Environ 82,03 $** | L'automatisation de RAD, dans votre projet |
| **RAD, Cloud Run, un projet géré par RAD** | **Environ 96 $** | RAD |

- L'offre Business de Docmost ajoute le SSO et des permissions avancées que l'édition open source **Community** — celle que déploie RAD — n'inclut pas ; ne comparez avec l'offre Business que si vous avez réellement besoin de ces fonctionnalités. Le palier gratuit Community de Docmost correspond au logiciel auto-hébergé que RAD automatise pour vous.
- Le coût de la licence sur l'offre propre de Docmost augmente avec chaque utilisateur ajouté au-delà de dix ; le coût de RAD correspond à l'infrastructure, qui ne change pas lorsque vous ajoutez un nouvel éditeur.

### Le suspendre gratuitement : supprimer un projet géré par RAD, le restaurer lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Docmost s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une seconde option qui va bien
au-delà de la mise à l'échelle à zéro : **supprimer l'ensemble du projet et le restaurer dans les 30 jours pour presque
rien.** Cette solution convient beaucoup mieux à un usage occasionnel de Docmost (études, démo, activité
saisonnière) que de le laisser tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; il ne faut donc pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google
  de supprimer le projet. Google ne supprime pas immédiatement le projet : il le conserve, récupérable,
  pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est prélevé pendant cette attente. Contrairement
  à la suppression d'un seul module, cela ne détruit pas Cloud SQL, la VM NFS ou Cloud Run un par un — tout le projet
  et tout ce qu'il contient s'arrêtent simplement.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, le propriétaire du projet
  peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation,
  puis vous demande d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Comme
  rien n'a été individuellement détruit, cet Update retrouve les mêmes ressources déjà présentes — il
  s'agit d'une vérification et non d'un rebuild, et un Update ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ainsi, un mois d'utilisation occasionnelle peut coûter quelques dollars, et non les 201 $ par mois nécessaires pour le maintenir en fonctionnement.** Déployez Docmost, utilisez-le
  pendant un certain temps, puis supprimez le projet. Restaurez-le la prochaine fois que vous en aurez besoin, confirmez avec Update, et
  supprimez-le à nouveau lorsque vous aurez terminé. Vous ne payez que les frais de module une seule fois ainsi
  que les heures où Docmost a réellement été actif.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet « bring-your-own » où RAD gère uniquement
  la facturation), et vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime
  définitivement. La restauration est acceptée comme la création d'un nouveau projet : votre solde de crédits achetés
  doit toujours atteindre le seuil minimum du palier (100 crédits pour le palier sandbox utilisé pour la plupart des études et démos). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Une lacune réelle : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un bucket à l'intérieur du
  projet, et ce bucket conserve les objets supprimés pendant seulement 7 jours (suppression logique Cloud Storage, telle que le
  configure le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet
  lui-même est récupérable pendant 30 jours. Si vous avez personnalisé les données et souhaitez les conserver, copiez une
  sauvegarde à l'extérieur (sur Google Drive ou dans un bucket hors du projet) avant la suppression, de la même manière que pour le
  flux de redéploiement ci-dessous. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a
  pas d'importance.

### Payez uniquement lorsque vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Cloud Run passe déjà à l'échelle à zéro entre les requêtes. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou
une fois la période de 30 jours écoulée, la méthode pour cesser de payer consiste à supprimer le déploiement et à le déployer
à nouveau lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 110 crédits (11,00 $), et environ une heure, car RAD recrée le projet et les services partagés avant Docmost. La suppression permet d'économiser de l'argent dès lors que Docmost resterait autrement inutilisé
  pendant environ **4 jours ou plus** dans votre propre projet (environ 2,73 $ par jour), ou environ
  **2 jours ou plus** dans un projet géré par RAD (67 crédits par jour).
- **Supprimez tout ce que Docmost utilise.** La majeure partie du coût de fonctionnement provient de la base de données et de la VM NFS/cache. Celles-ci s'arrêtent uniquement lorsque rien d'autre dans le projet ne les utilise ; par conséquent, supprimer le déploiement alors qu'un autre élément partage le projet n'économise que la partie calcul propre à Docmost.
- **Conservez vos données au préalable.** Les sauvegardes de base de données nocturnes sont écrites dans un bucket à l'intérieur du déploiement, et ce bucket est supprimé avec lui. Avant la suppression, copiez la dernière sauvegarde sur Google Drive ou dans un bucket que vous conservez.
- **Notez vos paramètres.** RAD ne recrée pas un déploiement supprimé pour vous ; vous saisissez à nouveau les
  paramètres lors du déploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient
  Docmost dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans le cadre d'un quota fixé par
  le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour son propre compte.
  Tout est supprimé à la fin de la session et les crédits non utilisés sont restitués au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute Docmost pour un client à partir d'un
  portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le solde du portefeuille faibli,
  la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le
  partenaire remet le projet au client et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR,
par carte, virement bancaire ou paiement mobile.

**Sources (8 octobre 2026) :** Tarifs publics Google Cloud issus de l'API Cloud Billing Catalog ;
frais propres de RAD et estimations de crédits quotidiens issus de [radmodules.dev/pricing](https://radmodules.dev/pricing) ;
[Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects)
pour les mécanismes et la fenêtre de suspension/restauration. [Tarification Docmost](https://docmost.com/pricing) pour les chiffres de l'offre Business ;

## 1. Vue d'ensemble {#1-overview}

Docmost s'exécute en tant que conteneur Node.js (NestJS) sur Cloud Run v2. Le déploiement associe
un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | Cloud Run v2 | Service NestJS sur le port 3000, 1 vCPU / 1 Go par défaut, mise à l'échelle automatique serverless ; prise en charge du passage à l'échelle à zéro (scale-to-zero) |
| Base de données | Cloud SQL pour PostgreSQL 15 | Requis — Docmost ne prend pas en charge MySQL ou d'autres moteurs |
| Cache & collaboration | Redis | **Requis** pour l'édition en temps réel et les files d'attente en arrière-plan ; activé par défaut |
| Stockage de fichiers | Filestore / NFS | Pièces jointes écrites sur le volume basé sur NFS à l'emplacement `/app/data/storage` |
| Stockage objet | Cloud Storage | Un bucket de données provisionné automatiquement (inutilisé par le pilote par défaut `local`) |
| Secrets | Secret Manager | `APP_SECRET` généré automatiquement ; mot de passe de base de données |
| Trafic ingress | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Le moteur de base de données est figé par la couche
  d'application partagée ; la sélection de tout autre moteur provoque l'échec du démarrage.
- **Redis est requis et activé par défaut.** Docmost utilise Redis pour l'édition collaborative en temps réel
  et les files d'attente de jobs en arrière-plan. `enable_redis = true` constitue la
  valeur par défaut ; laisser `redis_host` vide co-localise Redis sur la VM du serveur NFS.
- **NFS est activé par défaut** (`enable_nfs = true`, `nfs_mount_path = /app/data/storage`).
  Le pilote de stockage `local` de Docmost y écrit les pièces jointes téléchargées afin qu'elles survivent
  aux redémarrages et soient partagées entre les instances.
- **`APP_SECRET` est généré automatiquement** et stocké dans Secret Manager. Il signe
  et chiffre les sessions ainsi que les données sensibles et ne doit jamais être permuté après un premier démarrage
  sans fenêtre de maintenance — sa rotation déconnecte tout le monde et rend irrécupérables les données
  chiffrées sous l'ancienne valeur.
- **La base de données est rejointe via l'IP privée et non via le socket.** Le pilote
  `postgres.js` de Docmost ne peut pas utiliser le chemin du socket Unix Cloud SQL (ses deux-points perturbent l'analyse
  des URL), de sorte que le point d'entrée se connecte à **l'IP privée de Cloud SQL via TCP avec
  `sslmode=require`**. `enable_cloudsql_volume = true` monte toujours le socket pour le
  job `db-init`.
- **Le passage à l'échelle à zéro est activé par défaut** (`min_instance_count = 0`, `max_instance_count = 1`).
  Les démarrages à froid ajoutent quelques secondes de latence après une période d'inactivité ; définissez `min_instance_count = 1` pour
  maintenir le point de terminaison de collaboration chaud.
- **`APP_URL` est injecté en tant d'URL de service prédite** (via `service_url_env_var_name = "APP_URL"`)
  et utilisé pour construire les liens absolus ainsi que le point de terminaison WebSocket de collaboration de l'éditeur.
- **Le premier administrateur est créé pour vous**, avec un mot de passe généré dans Secret Manager. La
  sortie `admin_password_secret` nomme le secret.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms des services et des ressources sont
indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Docmost {#a-cloud-run--the-docmost-service}

Docmost s'exécute en tant que service Cloud Run v2 qui s'adapte automatiquement en fonction de la charge de requêtes entre les
nombres d'instances minimal et maximal. Chaque déploiement crée une révision immuable ;
le trafic peut être réparti entre les révisions pour des déploiements en douceur.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et les
  métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution
et la répartition du trafic.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Docmost stocke toutes les données de l'application (espaces, pages, commentaires, utilisateurs, permissions) dans une
instance Cloud SQL pour PostgreSQL 15 gérée. Sur Cloud Run, le service en cours d'exécution se connecte
à **l'IP privée de Cloud SQL via TCP avec SSL** (le pilote `postgres.js` ne peut pas utiliser
le chemin du socket du proxy d'authentification) ; le job `db-init` se connecte via le socket monté. Lors du
premier déploiement, ce job crée la base de données et l'utilisateur de l'application ; Docmost applique ensuite
ses propres migrations de schéma automatiquement au démarrage.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs).
Consultez [App_CloudRun](App_CloudRun.md) pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Redis (collaboration en temps réel et files d'attente) {#c-redis-real-time-collaboration--queues}

Redis est **activé par défaut** et est requis pour l'éditeur collaboratif en temps réel
de Docmost et le traitement des files d'attente en arrière-plan. Lorsque `redis_host` est laissé vide et que `enable_nfs`
est vrai, l'IP de la machine virtuelle du serveur NFS est utilisée comme point de terminaison Redis ; définissez `redis_host`
(et éventuellement `redis_auth`) pour pointer vers une instance Redis managée ou externe à la place.

- **Console :** Memorystore → Redis (si vous utilisez une instance managée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  # Confirm the assembled REDIS_URL is present in the running revision:
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

### D. Cloud Storage et stockage de fichiers NFS {#d-cloud-storage--nfs-file-storage}

Docmost écrit les pièces jointes téléchargées dans son pilote de stockage `local` à
l'emplacement `/app/data/storage`, qui s'appuie sur le volume **NFS** afin que les fichiers persistent et soient
partagés entre les instances. Un bucket de données **Cloud Storage** dédié est également provisionné
automatiquement (disponible si vous basculez Docmost vers un pilote de stockage objet).

- **Console :** Cloud Storage → Buckets ; Filestore → Instances.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les options NFS, GCS Fuse et CMEK.

### E. Secret Manager {#e-secret-manager}

Un secret cryptographique est généré automatiquement et stocké dans Secret Manager :
`APP_SECRET` (utilisé pour signer et chiffrer les sessions et les données sensibles). Le mot de passe
de la base de données est géré séparément par le socle.

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~docmost"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour plus de détails sur l'injection et la rotation.

### F. Réseau et trafic ingress {#f-networking--ingress}

Le service est accessible via son URL `run.app` par défaut (`ingress_settings = "all"`),
ce qui permet l'accès public nécessaire pour partager des pages de wiki et atteindre le point de terminaison de collaboration. Un équilibreur de charge HTTPS externe avec un domaine personnalisé, Cloud CDN et Cloud
Armor peut être superposé ; les paramètres d'ingress et le contrôle d'egress VPC régissent la connectivité.

- **Console :** Cloud Run (URL du service) ; Network services → Load balancing.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les journaux des conteneurs affluent vers Cloud Logging ; les métriques de Cloud Run et Cloud SQL affluent vers Cloud
Monitoring, avec des tests de disponibilité et des stratégies d'alerte optionnels.

- **Console :** Logging → Logs Explorer ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Docmost {#3-docmost-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation exécute `db-init.sh` en utilisant
  `postgres:15-alpine`. Il se connecte via le socket du proxy d'authentification Cloud SQL et
  crée de manière idempotente la base de données et l'utilisateur de l'application, puis octroie les privilèges. Ce
  job peut être relancé en toute sécurité.
- **Les migrations s'exécutent automatiquement au démarrage.** Docmost exécute ses propres migrations de schéma à
  chaque démarrage, de sorte que la mise à niveau de la version de l'application
  applique les modifications de schéma sans étape de migration séparée.
- **`APP_SECRET` est immuable après le premier démarrage.** Il est généré une seule fois et écrit dans
  Secret Manager. Sa rotation invalide toutes les sessions existantes et rend irrécupérables les données
  chiffrées sous l'ancienne valeur — ne procédez à sa rotation que lors d'une fenêtre de maintenance
  planifiée.
- **`APP_URL` doit correspondre à l'URL réelle du service.** Il est injecté en tant qu'URL
  `run.app` prédite et utilisé pour les liens absolus et le WebSocket de collaboration. Si vous placez
  Docmost derrière un domaine personnalisé, définissez `APP_URL` (via `environment_variables`) sur cette
  URL externe. Inspectez la révision en cours d'exécution :
  ```bash
  gcloud run services describe <service-name> \
    --region "$REGION" --project "$PROJECT" --format='value(status.url)'
  ```
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent `/api/health` — le point de terminaison
  public 200 de Docmost. Prévoyez environ 2 minutes au premier démarrage (délai initial de 60 secondes plus la fenêtre
  de nouvelle tentative) pendant que les migrations s'exécutent.
- **Premier administrateur.** Le module crée `admin@example.com` avant que le site ne soit public. Lisez
  le mot de passe généré, connectez-vous et modifiez les deux dans Docmost :
  ```bash
  gcloud secrets versions access latest --project "$PROJECT" --secret=<admin_password_secret output>
  ```
- **Inspecter l'exécution du job :**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres
spécifiques ou notables pour Docmost sont répertoriés ; toutes les autres entrées sont héritées de
[App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | Adresses e-mail disposant d'un accès au projet et recevant les alertes de surveillance. |
| `resource_labels` | `{}` | Libellés appliqués à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `docmost` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | `Docmost` | Nom explicite affiché dans la console. |
| `application_version` | `latest` | `latest` installe la version avec laquelle ce module a été testé (0.98.2). Définissez une autre version pour la choisir vous-même. |

### Groupe 4 — Runtime et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner l'infrastructure uniquement. |
| `cpu_limit` | `1000m` | CPU par instance (1 vCPU). |
| `memory_limit` | `1Gi` | Mémoire par instance. |
| `cpu_always_allocated` | `false` | Facturation basée sur les requêtes ; CPU facturé uniquement pendant le traitement. |
| `min_instance_count` | `0` | `0` active le passage à l'échelle à zéro (scale-to-zero) ; définissez `1` pour maintenir le point de terminaison de collaboration chaud. |
| `max_instance_count` | `1` | À augmenter uniquement si Redis est activé (il l'est par défaut). |
| `container_port` | `3000` | Docmost écoute sur le port 3000. |
| `execution_environment` | `gen2` | Gen2 requis pour les montages NFS et GCS Fuse. |
| `timeout_seconds` | `300` | Durée maximale des requêtes (0 à 3600 secondes). |
| `enable_cloudsql_volume` | `true` | Monte le socket du proxy d'authentification Cloud SQL (utilisé par `db-init`). |
| `enable_image_mirroring` | `true` | Met en miroir l'image construite dans Artifact Registry. |

### Groupe 5 — Accès et contrôle d'ingress {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | `all` autorise l'accès public aux pages partagées et au point de terminaison de collaboration. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Acheminer uniquement le trafic RFC 1918 via le VPC. |
| `enable_iap` | `false` | Exiger une connexion Google en amont de Docmost. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Personnes autorisées à accéder via IAP. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires. Les valeurs principales (`NODE_ENV`, `STORAGE_DRIVER`, `APP_URL`) sont définies automatiquement — ne définissez pas `APP_SECRET`, `DATABASE_URL` ou `REDIS_URL` ici. |
| `secret_environment_variables` | `{}` | Association de variable d'env → nom du secret Secret Manager. |
| `service_url_env_var_name` | `APP_URL` | Injecte l'URL de service prédite en tant que `APP_URL`. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence des notifications de rotation Secret Manager. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Créer les buckets GCS définis dans `storage_buckets`. |
| `enable_nfs` | `true` | NFS est **activé** par défaut — prend en charge le chemin des pièces jointes `/app/data/storage`. |
| `nfs_mount_path` | `/app/data/storage` | Chemin de montage correspondant au pilote de stockage local de Docmost. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Buckets GCS supplémentaires au-delà du bucket de données provisionné automatiquement. |
| `gcs_volumes` | `[]` | Montages de volumes GCS Fuse (nécessite gen2). |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixé — Docmost requiert PostgreSQL 15. |
| `db_name` | `docmost` | Nom de la base de données PostgreSQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `docmost` | Utilisateur de la base de données de l'application. Mot de passe généré automatiquement dans Secret Manager. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré. |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | off | Rotation du mot de passe de la BD. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/api/health` délai de 60s | Sonde de démarrage (startup). Prévoyez environ 2 minutes au premier démarrage. |
| `liveness_probe` | HTTP `/api/health` délai de 60s | Sonde de vivacité. |
| `uptime_check_config` | `{ enabled = false, path = "/" }` | Test de disponibilité Cloud Monitoring ; désactivé par défaut (lorsque le point de terminaison est public). |
| `alert_policies` | `[]` | Politiques d'alerte sur métriques. |

### Groupe 21 — Cache et file d'attente Redis {#group-21--redis-cache--queue}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | **Requis** — Docmost utilise Redis pour l'édition en temps réel et les files d'attente. |
| `redis_host` | `""` | Point de terminaison Redis. Laissez vide pour utiliser l'IP du serveur NFS. |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis optionnel (sensible). |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR des niveaux d'accès / mode simulation (dry-run). |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

Toutes les autres entrées suivent le comportement standard de [App_CloudRun](App_CloudRun.md).

---

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site que vous restaurez : les clés du site qui a effectué la sauvegarde. Voir ci-dessous. |

**Clés après une restauration.** Une partie de ce que cette application conserve dépend d'une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` la nomme) — `APP_SECRET` : les jetons OAuth des intégrations ; les clés d'API sont également signées avec celle-ci. Elle ne figure pas dans une sauvegarde. Chaque sauvegarde la nomme dans son journal. Une restauration ne s'arrête pas à cause d'elle : avec une autre clé, tout le reste est présent, seule celle-ci ne l'est pas. Conservez la valeur là où vous conservez vos copies de sauvegardes (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site que vous restaurez lors de son premier déploiement : `restore_data_keys = { APP_SECRET = "..." }`. Une clé n'est prise en compte que lors de la création du secret du site ; sur un site existant, le paramètre ne change rien. Détails : guide App_CloudRun, « Clés après une restauration ».

## 5. Sorties {#5-outputs}

Retournées lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les
ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région où s'exécute le service. |
| `stage_services` | URL de service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom / utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison / port de la base de données. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs de configuration. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Statut de la journalisation d'audit et CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe de admin@example.com. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment du plan (plan-time) : un réplica de lecture sans son primaire, IAP sans identités autorisées, un runtime `gen1` avec des montages NFS/GCS, un `database_type` qui ne correspond pas à une extension activée, un `redis_port`/`backup_retention_days` hors limites. Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée. La plupart des erreurs ci-dessous sont donc détectées en amont plutôt qu'au moment du apply ou à l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `APP_SECRET` (généré automatiquement) | Ne jamais renouveler après le premier démarrage | Critique | Le renouveller invalide toutes les sessions et rend irrécupérables les données chiffrées avec l'ancienne valeur. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_type` | `POSTGRES_15` | Critique | Docmost nécessite PostgreSQL 15 ; tout autre moteur empêche le démarrage. |
| `enable_redis` | `true` | Critique | L'éditeur en temps réel et les files d'attente de jobs de Docmost ont besoin de Redis ; sa désactivation empêche l'application de fonctionner correctement. |
| `enable_nfs` | `true` | Élevé | Sans NFS, les pièces jointes importées atterrissent sur un disque éphémère et sont perdues au redémarrage / ne sont pas partagées entre les instances. |
| `APP_URL` | URL réelle du service / domaine personnalisé | Élevé | Une URL erronée rompt les liens absolus et l'endpoint WebSocket de collaboration. |
| `max_instance_count` | Augmenter uniquement avec Redis | Élevé | Plusieurs instances sans coordination Redis partagée dégradent l'édition collaborative. |
| `ingress_settings` | `all` | Élevé | `internal` bloque le partage externe et l'endpoint public de collaboration. |
| `enable_iap` | uniquement pour les wikis privés | Moyen | IAP bloque tous les accès non authentifiés, y compris les vues de pages anonymes si vous les utilisez. |
| `memory_limit` | `1Gi`+ | Moyen | Des limites très basses risquent de provoquer un OOM en cas de charge d'édition/d'import simultanée. |
| `min_instance_count` | `1` pour les usages sensibles à la latence | Moyen | Le passage à zéro (`0`) ajoute un délai de démarrage à froid sur la première requête après une période d'inactivité. |
| `backup_retention_days` | `7` (à augmenter pour la prod) | Moyen | Trop court pour la conformité en matière de rétention. |

---

Pour le comportement du socle mentionné tout au long de ce document (identité de service, mise à l'échelle et concurrence, trafic entrant et répartition de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images), consultez **[App_CloudRun](App_CloudRun.md)**. La configuration applicative spécifique à Docmost partagée avec la variante GKE est décrite dans **[Docmost_Common](Docmost_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Docmost sur Cloud Run](../labs/Docmost_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Docmost sur GKE Autopilot](Docmost_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Docmost Common — Shared Application Configuration](Docmost_Common.md) — la configuration partagée par les deux cibles de déploiement.
