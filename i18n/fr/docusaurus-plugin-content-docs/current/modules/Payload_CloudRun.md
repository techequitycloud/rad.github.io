---
title: "Payload CMS on Google Cloud Run"
description: "Configuration reference for deploying Payload CMS on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/Payload_CloudRun.md @ 2ea88681 sha256:fb76e94a362c -->

# Payload CMS on Google Cloud Run {#payload-cms-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Payload_CloudRun.png" alt="Payload CMS on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Payload CMS est un CMS headless orienté code natif TypeScript et un framework d'application construit
directement sur Next.js — il ne s'agit pas d'un produit SaaS hébergé, mais d'une bibliothèque installée dans votre propre
application Next.js. Le contenu est modélisé par le biais de "Collections" typées définies dans `payload.config.ts`, et
Payload génère une interface d'administration ainsi que des API REST, GraphQL et locales à partir de cette même configuration. Ce
module déploie une véritable application Payload sur **Cloud Run v2** au-dessus de la
fondation [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud
partagée.

Ce guide se concentre sur les services cloud utilisés par ce déploiement et sur la manière de les explorer et de les exploiter
depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toute application Cloud Run
— identité de service, trafic entrant (ingress) et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud
Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —
veuillez vous référer au [guide de la fondation App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Payload sur RAD, et comment cela se compare {#what-payload-costs-on-rad-and-how-that-compares}

**Pour une petite équipe, Payload sur le module Cloud Run de RAD coûte environ 84 $ US par mois sans licence par utilisateur.** Payload Cloud, l'offre hébergée propre au projet, ne publie pas de liste de prix publique actuelle ; un serveur autogéré est moins cher en espèces que RAD, mais vous devez alors gérer vous-même la base de données, les sauvegardes, les correctifs de sécurité et les mises à niveau. Les chiffres sont datés du 8 octobre 2026 ; les sources sont listées à la fin de cette section.

Si vous n'en avez besoin que de temps en temps — préparation d'une certification, démo, activité saisonnière —, un projet géré par RAD peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires, ce qui ramène ces 84 $ US à quelques dollars par mois. Voir **Pause it for free**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD |
|---|---|---|
| Frais de module, une fois par déploiement | 110 crédits (11 $ US au prix de recharge) | 99 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build à la création, 5 mises à jour par mois (mois civils UTC) gratuites puis 2 crédits chacune, et rien à payer pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation (tableau ci-dessous) | Comptabilisé par heure en crédits ; RAD publie **67 crédits par jour**, soit environ 2 010 par mois (environ 201 $ US au prix de recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console et un solde minimum de crédits achetés est conservé en réserve |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quels qu'ils soient : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ US lors d'une recharge ponctuelle, et moins sur une formule mensuelle. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas de seconde base de données.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix publics Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1x vCPU / 2 Go (scaleToZero) | 13,16 $ US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (add-ons, sauvegardes) | 1 $ US |
| **Total** | **environ 84 $ US** |

- Cloud SQL et Cloud Run coûtent le même prix dans africa-south1 (Johannesburg) ; la VM coûte environ 10 % de plus.
- **La mise à l'échelle à zéro (scale-to-zero) est activée par défaut.** La ligne Cloud Run ci-dessus reflète déjà ce coût ; configurer `min_instance_count = 1` maintient une instance active et augmente ce montant, en échange de l'absence de démarrages à froid (cold starts).
- **Évitez Filestore pour un petit déploiement.** Le module utilise par défaut une petite VM NFS/cache. La plus petite instance de Filestore est de 1 Tio, ce qui coûte environ 164 $ US par mois à elle seule.

### Comment cela se compare {#how-it-compares}

- Payload Cloud, l'offre hébergée propre au projet, ne publie pas de liste de prix publique actuelle ; cette comparaison est donc effectuée face à un serveur nu (bare server).
- Un VPS nu — Hetzner CPX22 ou un droplet DigitalOcean 2 vCPU/4 Go, tous deux à environ 24 $/mois — est moins cher que le chiffre de RAD pour un projet propre mentionné ci-dessus. Payload n'a besoin que de 1 vCPU / 1-2 Go, un palier de VPS plus petit/moins cher conviendrait donc probablement ; les chiffres ci-dessus correspondent à la plus petite catégorie vérifiée de manière indépendante.
- La différence réside dans la gestion de la base de données et des secrets : les sauvegardes Cloud SQL et la récupération à un instant T (point-in-time recovery), ainsi que Secret Manager, sont inclus sur RAD au lieu d'être à votre charge sur un VPS.
- Si Payload doit rester actif sans passer à zéro, ou s'exécuter aux côtés d'autres charges de travail Kubernetes, consultez plutôt le [guide GKE](Payload_GKE.md) — environ 107 $ US par mois dans votre propre projet, ou 2 760 crédits (environ 221 à 276 $ US) par mois dans un projet géré par RAD.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Payload s'exécute dans **un projet géré par RAD**, vous disposez d'une seconde option qui
va bien au-delà de la mise à l'échelle à zéro : **supprimer le projet entier et le restaurer dans un délai de 30
jours pour un coût quasi nul.** Cela convient beaucoup mieux à un usage occasionnel — préparation d'une certification,
environnement de démo, activité saisonnière — que de faire tourner Payload
en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, sera utilisable après sa restauration ; on ne peut donc pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redeployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande
  à Google de supprimer le projet. Google ne supprime pas le projet immédiatement : elle le conserve,
  récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est prélevé
  pendant cette attente. Contrairement à la suppression d'un seul module, cela ne détruit pas Cloud SQL, les machines virtuelles ou Cloud Run
  un par un — c'est le projet entier, et tout ce qu'il contient, qui s'arrête simplement.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, le propriétaire
  du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son
  compte de facturation, puis vous demande d'exécuter **Update** sur chaque déploiement pour confirmer
  que tout est bien revenu. Comme rien n'a été détruit individuellement, cette mise à jour (Update) retrouve
  les mêmes ressources déjà présentes — il s'agit d'une vérification, et non d'un rebuild, et un Update ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Un mois d'utilisation occasionnelle ne coûte donc que quelques dollars, et non les 201 $ US par mois nécessaires pour le maintenir en marche.**
  Déployez Payload, utilisez-le pendant un certain temps, supprimez le projet. Restaurez-le la prochaine fois que vous
  en aurez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que
  les frais de module uniques et le temps pendant lequel Payload a réellement été actif.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet "apportez votre propre cloud" où RAD gère uniquement
  la facturation), et vous le restaurez vous-même dans les 30 jours — après quoi,
  Google le supprime définitivement. La restauration est admise comme la création d'un nouveau projet : votre
  solde de crédits achetés doit toujours respecter le plancher du palier (100 crédits pour le palier bac à sable utilisé pour la plupart des études et démos). Google indique que la plupart des services sont à nouveau pleinement
  opérationnels dans les 36 heures suivant une restauration.
- **Une lacune réelle : le compartiment (bucket) de sauvegarde ne survit pas.** Les sauvegardes de Payload sont écrites dans un
  compartiment à l'intérieur du projet, et ce compartiment ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud
  Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le
  projet — même si le projet lui-même est récupérable pendant 30 jours. Si vous avez apporté
  des modifications à Payload que vous souhaitez conserver, copiez une sauvegarde (sur Google Drive ou dans un compartiment
  extérieur au projet) avant la suppression, de la même manière que pour le flux de travail de redéploiement ci-dessous. Les fichiers
  média téléchargés se trouvent dans un deuxième compartiment à l'intérieur du projet, et non dans la sauvegarde ; copiez ces fichiers
  également. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a
  aucune importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Cloud Run passe déjà à zéro entre les requêtes. L'option ci-dessus s'applique uniquement à un projet géré par RAD ; **dans votre propre projet, ou une fois la période de 30 jours écoulée, la méthode pour cesser de payer consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 110 crédits (11,00 $ US), car RAD recrée le projet et les services
  partagés avant Payload. La suppression ne permet de faire des économies que si Payload
  resterait par ailleurs inutilisé pendant environ 5 jours ou plus, que ce soit dans votre propre projet (environ
  2,79 $ US par jour) ou dans un projet géré par RAD (67 crédits par jour).
- **La majeure partie du coût de fonctionnement provient généralement de la base de données et de la machine virtuelle partagée de fichiers/cache.**
  Elles ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise,
  de sorte que la suppression de Payload alors qu'une autre application partage le
  projet ne permet d'économiser que la partie calcul propre à Payload.
- **Conservez d'abord les données.** Les sauvegardes sont écrites dans un compartiment à l'intérieur du déploiement et sont
  supprimées avec lui, pensez donc à copier la dernière sauvegarde avant la suppression si vous souhaitez la conserver.
- **RAD ne recrée pas un déploiement supprimé à votre place** ; vous saisissez à nouveau les paramètres
  lorsque vous déployez.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur lance une session pour une classe. Chaque participant
  obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans le cadre d'un quota
  défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant
  paie pour sa propre place. Tout est supprimé à la fin de la session et les crédits inutilisés sont
  restitués au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute l'application pour un client à partir d'un
  portefeuille isolé qu'il finance, et règle directement avec le client. Si le portefeuille
  s'épuise, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de frais imprévus. À
  la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et
le ZAR, par carte, virement bancaire ou mobile money.

**Sources (8 octobre 2026) :** Prix publics Google Cloud issus de l'API Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les frais propres de RAD et les estimations de crédits quotidiens ; [Delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de pause/restauration et les informations concernant les objets Cloud Storage sans suppression logique (soft delete).

---

## 1. Vue d'ensemble {#1-overview}

Payload s'exécute en tant que conteneur Node.js (Next.js) sur Cloud Run v2. Il n'existe **pas d'image Docker
officielle Payload** — ce module construit une application de démarrage réelle, vérifiée localement, à partir du code source (un
modèle `create-payload-app` vide utilisant l'adaptateur PostgreSQL) via Cloud Build. Le déploiement
associe un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | Cloud Run v2 | Service Node.js (Next.js autonome), mise à l'échelle automatique sans serveur (serverless) ; mise à l'échelle à zéro prise en charge par défaut |
| Build | Cloud Build | Construit l'application de démarrage Payload fournie à partir de `Payload_Common/scripts/Dockerfile` — aucune image préconstruite n'existe à récupérer |
| Base de données | Cloud SQL pour PostgreSQL 15 | Obligatoire — l'adaptateur Postgres de Payload est utilisé ; MySQL/MongoDB ne sont pas branchés |
| Stockage d'objets | Cloud Storage | Un compartiment, `gcs-<application_name><prefix>-media`, monté sur `/app/media` avec GCS Fuse ; les médias téléchargés y sont conservés |
| Secrets | Secret Manager | `PAYLOAD_SECRET` généré automatiquement ; mot de passe du premier administrateur ; mot de passe de la base de données |
| Trafic entrant (Ingress) | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître au préalable :**

- **PostgreSQL 15 est obligatoire et le schéma n'est pas créé au démarrage.** Le démarrage du serveur construit
  sur une base de données vide crée zéro table — le job d'initialisation `payload-migrate` applique le schéma via
  la CLI `payload migrate`, en utilisant un fichier de migration pré-généré intégré à l'image.
- **`container_image_source` est fixé à `"custom"`.** Il n'y a rien à déployer sans un lancement de Cloud
  Build — le module construit toujours `Payload_Common/scripts/` à partir du code source.
- **Les sondes de santé ciblent `/admin`, et non `/` ou une route API.** `/admin` sert le formulaire de
  connexion de Payload et renvoie un code `200` non authentifié ; les routes REST/GraphQL
  de Payload nécessitent une authentification et ne conviennent pas comme cibles de sonde.
- **Les médias téléchargés sont conservés dans un compartiment.** Le module crée `gcs-<application_name><prefix>-media`
  et le monte sur `/app/media`, où Payload écrit les fichiers téléchargés, afin qu'ils survivent à un redémarrage ou à un
  redéploiement.
- **`enable_redis` et les variables associées du groupe 21 sont déclarées mais inertes.** Elles ne sont pas transmises
  à `Payload_Common`, qui ne dispose d'aucun câblage Redis.
- **La mise à l'échelle à zéro est activée par défaut** (`min_instance_count = 0`). Les démarrages à froid ajoutent de la latence à
  la première requête après une période d'inactivité, aggravée par le coût de démarrage à froid propre à Next.js.
- **Mot de passe administrateur généré.** Le job d'installation `payload-migrate` crée le compte
  avant que le site ne soit créé ou mis à jour. La sortie `admin_password_secret` nomme le secret
  Secret Manager qui détient le mot de passe de `admin@example.com`.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms des services et des ressources sont indiqués dans
les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Payload {#a-cloud-run--the-payload-service}

Payload s'exécute en tant que service Cloud Run v2 qui s'adapte automatiquement en fonction de la charge de requêtes entre le nombre d'instances minimal et
maximal. Chaque déploiement crée une révision immuable.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la
répartition du trafic.

### B. Cloud Build — building the Payload image {#b-cloud-build--building-the-payload-image}

Aucune image Payload officielle n'existant, chaque déploiement (et chaque redéploiement suite à une modification du Dockerfile ou du code source) déclenche un build Cloud Build sur `Payload_Common/scripts/`.

- **Console :** Cloud Build → Historique (History).
- **CLI :**
  ```bash
  gcloud builds list --project "$PROJECT" --limit=10
  gcloud builds log <build-id> --project "$PROJECT"
  ```

### C. Cloud SQL for PostgreSQL 15 {#c-cloud-sql-for-postgresql-15}

Payload stocke toutes les données de l'application (Collections, utilisateurs, métadonnées de documents téléchargés) dans une instance gérée
Cloud SQL pour PostgreSQL 15. Le service se connecte de manière privée via le **Cloud SQL Auth
Proxy** sur un socket Unix ; aucune adresse IP publique n'est exposée. Lors du premier déploiement, `db-init` crée la
base de données et le rôle, puis `payload-migrate` applique le schéma.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Consultez
[App_CloudRun](App_CloudRun.md) pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### D. Secret Manager {#d-secret-manager}

Deux secrets sont générés automatiquement et stockés dans Secret Manager : `PAYLOAD_SECRET`
(utilisé pour signer les propres jetons de session/authentification de Payload) et le mot de passe du premier administrateur (utilisé uniquement par
le job `payload-migrate`). Le mot de passe de la base de données est géré séparément par la fondation.

- **Console :** Sécurité (Security) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour plus de détails sur l'injection et la rotation.

### E. Réseau et ingress {#e-networking--ingress}

Le service est accessible via son URL `run.app` par défaut. Un équilibreur de charge HTTPS externe avec un
domaine personnalisé, Cloud CDN et Cloud Armor peut être superposé.

- **Console :** Cloud Run (URL du service) ; Services réseau (Network services) → Équilibrage de charge (Load balancing).
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md).

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les journaux des conteneurs affluent vers Cloud Logging ; les métriques de Cloud Run et Cloud SQL affluent vers Cloud Monitoring,
avec des tests de disponibilité (uptime checks) et des politiques d'alerte optionnels.

- **Console :** Journaux (Logging) → Explorateur de journaux (Logs Explorer) ; Surveillance (Monitoring) → Tableaux de bord (Dashboards) / Alertes (Alerting).
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Payload {#3-payload-application-behaviour}

- **Configuration de la base de données au premier déploiement.** `db-init` (utilisant `postgres:15-alpine`) se connecte via le
  Cloud SQL Auth Proxy et crée de manière idempotente le rôle d'application et la base de données.
- **La migration de schéma est un job séparé et dépendant.** `payload-migrate` (`depends_on_jobs =
  ["db-init"]`) exécute `./node_modules/.bin/payload migrate` à partir d'une copie complète `/app/cli` de
  `node_modules` + le code source TypeScript intégré dans l'image — l'environnement d'exécution autonome (standalone) Next.js allégé
  utilisé pour servir le trafic n'inclut pas la CLI de Payload ni ses dépendances. Il s'agit d'un
  comportement réel confirmé localement : le démarrage de l'application sur une base de données sans schéma ne sert aucune
  table et chaque requête de collection échoue tant que les migrations n'ont pas été exécutées.
- **`PAYLOAD_SECRET` doit être considéré comme immuable après le premier démarrage.** Il signe les jetons de
  session/authentification de Payload ; sa rotation invalide toutes les sessions actives.
- **Chemin de santé (Health path).** Les sondes de démarrage et de vivacité ciblent `/admin` — la route de l'interface d'administration de Payload, qui
  renvoie un code `200` non authentifié une fois que le serveur Node.js et la connexion à la base de données sont prêts.
  Prévoyez plusieurs minutes lors du premier démarrage pour que le job `payload-migrate` se termine avant que le service
  ne soit en mesure de servir du contenu réel.
- **Premier administrateur.** Connectez-vous en tant que `admin@example.com` avec le mot de passe lu par
  `gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"`.
  Le job d'installation `payload-migrate` crée le compte avant que le site ne soit créé ou mis à jour.
  Un site qui possède déjà des utilisateurs n'est pas modifié : sur un site existant, vérifiez la liste des utilisateurs pour y trouver
  les comptes que vous ne connaissez pas.
- **Les téléchargements de médias persistent.** Les fichiers téléchargés sont écrits dans `/app/media`, qui correspond au compartiment
  monté `gcs-<application_name><prefix>-media`. Testé sur un site réel le 25 décembre 2026 :
  avec l'ancien code, le fichier disparaissait après un redémarrage ; avec le nouveau code, il était toujours présent,
  identique, après un redémarrage et après un second apply. Vos propres entrées `gcs_volumes` sont ajoutées à ce point de montage. Il est omis uniquement si un autre élément
  se trouve déjà sur `/app/media` : l'une de vos entrées `gcs_volumes` (même chemin),
  ou le disque partagé (`enable_nfs` avec `nfs_mount_path` à ce chemin). Les fichiers téléchargés se trouvent alors
  sur ce montage. Vérifié dans un plan, pas sur un site en cours d'exécution. Le montage nécessite `execution_environment = "gen2"`, qui est la valeur
  par défaut (d'après le code, non testé).
  Les sauvegardes couvrent uniquement PostgreSQL ; les médias se trouvent dans le compartiment, et non dans l'archive de sauvegarde.
- **`create_cloud_storage = false` :** le module ne crée aucun compartiment mais monte tout de même
  `gcs-<application_name><prefix>-media`. Créez d'abord un compartiment portant ce nom, sinon le site
  ne démarre pas (d'après le code, non testé).
- **Sites existants :** les fichiers téléchargés avant cette mise à jour se trouvent à l'intérieur du conteneur. Ils sont perdus
  lorsque la mise à jour remplace le conteneur, et rien ne les copie vers le compartiment. Téléchargez-les
  avant d'effectuer la mise à jour.
- **Inspecter l'exécution du job :**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques
ou notables pour Payload sont répertoriés ; tous les autres paramètres d'entrée sont hérités de
[App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Par défaut | Description |
|---|---|---|
| `project_id` | _(required)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Par défaut | Description |
|---|---|---|
| `application_name` | `payload` | Nom de base des ressources. Ne le modifiez pas après le premier déploiement. |
| `display_name` | `Payload CMS` | Nom explicite affiché dans la console. Texte résiduel provenant de la source du clone du module — remplacez-le par `Payload CMS` (ou toute étiquette de votre choix) lors du déploiement ; il est purement cosmétique. |
| `application_version` | `latest` | Tag de suivi de déploiement intégré dans l'image via l'argument de build Cloud Build `application_version`. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` / `memory_limit` | `1000m` / `2Gi` | Payload (Next.js) a besoin de marge pour le serveur autonome ainsi que pour l'empreinte TypeScript/CLI du job de migration. |
| `cpu_always_allocated` | `false` | Facturation basée sur les requêtes — Payload s'exécute uniquement en tant que serveur (aucun processus de worker, tâche cron désactivée), il s'agit donc d'un modèle purement requête/réponse sans rien à brider. |
| `min_instance_count` / `max_instance_count` | `0` / `3` | `0` active la mise à l'échelle à zéro (scale-to-zero). |
| `container_port` | `3000` | Valeur par défaut de Next.js. |
| `container_image_source` | `custom` | Fixe — il n'y a pas d'image Payload préconstruite à déployer. |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy pour les connexions par socket. |
| `enable_image_mirroring` | `true` | Met en miroir l'image construite dans Artifact Registry. |

### Groupe 5 — Accès et contrôle des entrées {#group-5--access--ingress-control}

| Variable | Par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Public par défaut. |
| `enable_iap` | `false` | Exiger la connexion Google — empêche les visiteurs anonymes d'accéder à `/admin`. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires. Ne définissez pas `PAYLOAD_SECRET` ou `DATABASE_URL` ici — tous deux sont calculés automatiquement. |
| `secret_environment_variables` | `{}` | Correspondance variable d'environnement → nom du secret Secret Manager. |

### Group 11 — Cloud Storage & Filesystem {#group-11--cloud-storage--filesystem}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_gcs_storage` | `false` | Déclaré dans `variables.tf` mais **non transmis** à `Payload_Common` — n'a aucun effet. Le compartiment média est créé et monté que cette valeur soit `true` ou `false`. |
| `gcs_volumes` | `[]` | Montages de volumes GCS Fuse. Vos entrées sont ajoutées au montage par défaut du compartiment média sur `/app/media`. Une entrée sur `/app/media` prend sa place. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixe ; Payload nécessite PostgreSQL. |
| `db_name` / `db_user` | `payload` / `payload` | Nom de la base de données PostgreSQL et utilisateur de l'application. Immuable après le premier déploiement. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laissez vide pour utiliser la chaîne intégrée `db-init` → `payload-migrate`. Les jobs que vous ajoutez s'exécutent en parallèle ; un job portant le même nom remplace le job intégré. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/admin`, délai de 120s, période de 15s, 40 essais | Fenêtre totale d'environ 12 minutes. Les migrations s'exécutent avant le démarrage dans le job `payload-migrate`. Les 120 premières secondes constituent une attente fixe à chaque démarrage. |
| `liveness_probe` | HTTP `/admin`, délai de 30s | Sonde de vivacité. |

### Groupe 21 — Cache Redis {#group-21--redis-cache}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_redis` / `redis_host` / `redis_port` / `redis_auth` | `true` / `""` / `6379` / `""` | **Inerte.** Déclaré dans `variables.tf` (avec une description affirmant que Payload v0.4+ nécessite Redis) mais jamais transmis à `Payload_Common`, qui ne dispose d'aucun câblage Redis. Définir ces valeurs n'a aucun effet. |

---

## 5. Sorties {#5-outputs}

Renvoyées lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources
en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région dans laquelle le service s'exécute. |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données de l'application / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe de `admin@example.com`. |
| `database_host` / `database_port` | Point de terminaison (endpoint) / port de la base de données. |
| `storage_buckets` | Les compartiments créés, y compris le compartiment `media` qui conserve les fichiers téléchargés. |
| `container_image` / `container_registry` | Image construite et dépôt Artifact Registry. |
| `initialization_jobs` | Noms des jobs `db-init` et `payload-migrate`. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails de la CI/CD. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journaux d'audit et statut CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen**
> (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `PAYLOAD_SECRET` (généré automatiquement) | Ne jamais faire tourner après le premier démarrage | Critique | Sa rotation invalide chaque session active, obligeant tous les utilisateurs à se reconnecter. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| Minutage `startup_probe` / `payload-migrate` | Conserver la fenêtre par défaut | Moyen | Le job se termine avant le démarrage du service, de sorte que la fenêtre couvre uniquement le démarrage propre du serveur. Une fenêtre trop courte arrête le serveur avant qu'il ne soit prêt. |
| Persistance des médias / téléchargements | Laisser le montage média par défaut en place, ou placer votre propre montage sur `/app/media` | Élevé | Sans montage sur `/app/media`, les téléchargements restent à l'intérieur du conteneur et sont perdus à chaque redémarrage, redéploiement ou démarrage à froid. Les fichiers téléchargés avant la mise à jour qui a ajouté le montage sont perdus lorsque le conteneur est remplacé ; téléchargez-les au préalable. |
| `enable_gcs_storage` | Ne pas compter sur ce bouton bascule (toggle) | Moyen | Déclaré mais non transmis à `Payload_Common` — il n'a aucun effet. Le compartiment média est monté dans tous les cas. |
| `enable_redis` / `redis_*` | Ne pas compter sur ces boutons bascules | Moyen | Déclarés mais non transmis à `Payload_Common`, qui ne dispose d'aucun câblage Redis — les définir n'a aucun effet. |
| Mot de passe du premier administrateur (`admin@example.com`) | Généré (`admin_password_secret`) | Moyen | Le secret conserve uniquement le premier mot de passe ; il ne suit pas un mot de passe que vous choisissez dans Payload. |
| `container_image_source` | Laisser sur `custom` | Faible | Il n'y a pas d'image Payload préconstruite ; définir `prebuilt` sans un `container_image` valide interrompt le déploiement. |

---

Pour le comportement de la fondation mentionné tout au long de ce document — identité de service, mise à l'échelle et concurrence,
trafic entrant et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et
mise en miroir d'images — consultez **[App_CloudRun](App_CloudRun.md)**. La configuration d'application spécifique à Payload
partagée avec la variante GKE est décrite dans
**[Payload_Common](Payload_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Payload CMS sur Cloud Run](../labs/Payload_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Payload CMS sur GKE Autopilot](Payload_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Payload Common — Shared Application Configuration](Payload_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Medusa sur Google Cloud Run](Medusa_CloudRun.md), [Matomo sur Google Cloud Run](Matomo_CloudRun.md), [Listmonk sur Google Cloud Run](Listmonk_CloudRun.md) dans la solution **E-commerce Storefront**.
