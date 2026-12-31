---
title: "Fider on Google Cloud Run"
description: "Configuration reference for deploying Fider on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/Fider_CloudRun.md @ 3ab7d334 sha256:8f7b0cc16d77 -->

# Fider on Google Cloud Run {#fider-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Fider_CloudRun.png" alt="Fider on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Fider est un tableau de bord open source auto-hébergé pour les retours utilisateurs et les votes sur les fonctionnalités : les clients publient des idées, votent et commentent, et vous priorisez en fonction de la demande. Ce module déploie Fider sur **Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Fider et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité de service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que Fider coûte sur RAD, et comparaison {#what-fider-costs-on-rad-and-how-that-compares}

**Dans un projet Google Cloud qui vous appartient, Fider sur le module Cloud Run de RAD coûte environ 89 $ par mois, plus 11 $ une seule fois par déploiement et sans licence par utilisateur.** GKE Autopilot est l'alternative pour les charges de travail qui doivent rester disponibles en continu ou s'exécuter à côté d'autres applications Kubernetes ; consultez le [guide GKE](Fider_GKE.md), environ 136 $ par mois. Fider est un tableau de bord open source de retours et de votes sur les fonctionnalités où les clients suggèrent, discutent et votent sur des idées. Les chiffres sont datés du 8 octobre 2026 ; les sources sont listées à la fin de cette section.

Si cela s'exécute dans un projet géré par RAD pour vous, il peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires au lieu de tourner en permanence — un déploiement à usage occasionnel ne coûte donc que quelques dollars par mois, et non les 183 $ par mois nécessaires pour le maintenir actif. Voir **Pause it for free**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud qui vous appartient | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 110 crédits (11 $ au prix de la recharge) | 99 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build à la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **89 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Facturé à l'heure en crédits ; RAD publie **61 crédits par jour**, soit environ 1 830 par mois (environ 183 $ au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes de budget ; vous obtenez l'accès à la console, et un solde minimum acheté est maintenu en réserve |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quels qu'ils soient : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins sur une formule mensuelle. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas de seconde base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix publics Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 2 vCPU / 4 Go, mise à l'échelle à zéro | 32 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51 $ |
| Passerelle Cloud NAT et adresse IP | 5 $ |
| Cloud Storage pour les sauvegardes | 1 $ |
| **Total** | **environ 89 $** |


### Comment cela se compare {#how-it-compares}

Fider propose sa propre formule hébergée officielle, **Fider Pro** : la formule Pro hébergée propre à Fider coûte 25 $/mois (éléments de rétroaction illimités plus modération de contenu, de mois en mois) — consulté le 8 octobre 2026.

| Option | Par mois | Qui l'exécute |
|---|---|---|
| Fider Pro (formule hébergée officielle) | 25 $/mois | Fider |
| **RAD, Cloud Run, votre propre projet** | **89 $**, plus 11 $ une fois | L'automatisation de RAD, dans votre projet |
| **RAD, Cloud Run, un projet géré par RAD** | **environ 780 crédits (78 $)** | RAD |
| RAD, GKE Autopilot | environ 136 $ ; consultez le [guide GKE Autopilot](Fider_GKE.md) | RAD |

Le prix de Fider Pro a été relevé sur sa propre page de tarification le 8 octobre 2026 et a pu changer depuis — vérifiez la source avant de vous fier à ce chiffre.

- **Fider Pro est la comparaison fixe ; un serveur auto-géré est l'option flexible.** Sur votre propre serveur Hetzner ou DigitalOcean (2 vCPU/4 Go, environ 24 $/mois) ou un GCP Compute Engine e2-standard-2 (2 vCPU/8 Go, environ 49 $/mois), vous paieriez moins en espèces que l'une ou l'autre option, mais vous gérez vous-même le système d'exploitation, la base de données, les sauvegardes, les correctifs de sécurité et les mises à niveau — exactement ce que Cloud SQL géré par RAD, Secret Manager et la surveillance font pour vous.
- **Un serveur bon marché ne l'est que jusqu'à ce que quelque chose casse.** Sur RAD, les sauvegardes, la récupération à un instant précis (point-in-time recovery), la rotation des mots de passe via Secret Manager, ainsi que la journalisation et la surveillance sont assurées par défaut par Google Cloud. Sur votre propre serveur, ou sur une formule hébergée à prix fixe sans contrôle de l'infrastructure, chacune de ces tâches reste à la charge de quelqu'un ou constitue une limite que vous ne pouvez pas modifier.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Fider s'exécute dans **un projet géré par RAD**, vous disposez d'une option au-delà de la réduction de l'échelle : **supprimer le projet entier et le restaurer dans les 30 jours pour presque rien.** Cela convient beaucoup mieux à un déploiement dont vous n'avez besoin qu'occasionnellement — préparation d'une certification, démo, besoin saisonnier — que de le faire tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; il ne faut donc pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir pris des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de secours consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne le supprime pas immédiatement : il le conserve, récupérable, pendant 30 jours, et comme la facturation est déjà dissociée, aucun frais n'est généré pendant cette attente. Contrairement à la suppression d'un seul module, cela ne détruit pas Cloud SQL, la VM ou Cloud Run un par un — le tout, projet et contenu compris, s'arrête simplement.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattachche son compte de facturation, puis vous demande d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Étant donné que rien n'a été détruit individuellement, cet Update retrouve les mêmes ressources déjà présentes — c'est une vérification et non un rebuild, et un Update ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ainsi, un mois d'utilisation occasionnelle peut coûter quelques dollars, et non les 183 $ par mois nécessaires pour le maintenir en fonctionnement.** Déployez Fider, utilisez-le pour une session, supprimez le projet. Restaurez-le la prochaine fois que vous en aurez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois et les heures où il a réellement été actif.
- **Ce dont cela a besoin.** Vous devez être propriétaire du projet (et non d'un projet apporté par vos soins pour lequel RAD gère uniquement la facturation), et vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement. La restauration est admise comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours respecter le plancher du palier (100 crédits pour le palier bac à sable utilisé par la plupart des études/démos). Google indique que la plupart des services fonctionnent de nouveau pleinement dans les 36 heures suivant une restauration.
- **Une lacune réelle : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un compartiment (bucket) à l'intérieur du projet, et ce compartiment ne conserve les objets supprimés que pendant 7 jours (suppression douce Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même est récupérable pendant 30 jours. Si vous avez personnalisé ce déploiement et souhaitez conserver ce travail, copiez une sauvegarde à l'extérieur (sur Google Drive ou dans un compartiment hors du projet) avant la suppression. Pour une installation par défaut sans élément irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Cloud Run passe déjà à zéro entre les requêtes, de sorte que la majeure partie de ses coûts de calcul s'arrête d'elle-même lorsque personne ne l'utilise. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la période de 30 jours écoulée, la solution pour arrêter de payer consiste à supprimer le déploiement et à le déployer à nouveau lorsque vous en avez besoin.**

- **Ce que coûte un nouveau déploiement.** À nouveau les frais de module (les builds sont inclus) : 110 crédits (11,00 $ US). La suppression permet d'économiser de l'argent si Fider devait sinon rester inutilisé pendant environ 4 jours ou plus dans votre propre projet (environ 2,95 $ US par jour), ou environ 2 jours ou plus dans un projet géré par RAD (61 crédits par jour).
- **Supprimer tout ce que Fider utilise.** La majeure partie du coût d'exécution provient généralement de la base de données et de toute machine virtuelle de fichiers/cache partagée. Celles-ci ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, de sorte que la suppression de cette application alors qu'une autre partage le projet n'économise que la partie calcul propre à cette application.
- **Conserver les données en premier.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui. Veillez donc à copier la dernière sauvegarde hors du système avant la suppression si vous souhaitez la conserver.
- **Notez vos paramètres.** RAD ne recrée pas un déploiement supprimé pour vous ; vous saisissez à nouveau les paramètres lors du déploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab pour la formation.** Un formateur lance une session pour une classe. Chaque participant obtient Fider dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'un quota fixé par le formateur. Alternativement, le formateur crée un environnement partagé pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque emplacement, soit chaque participant paie pour le sien. Tout est supprimé à la fin de la session et les crédits inutilisés sont restitués au formateur.
- **Environnements gérés pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le solde du portefeuille baisse, la facturation est mise en pause et les données sont conservées, de sorte que personne ne reçoit de facture imprévue. À la fin, le partenaire remet le projet et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, dont le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou mobile money.

**Sources (8 octobre 2026) :** Liste des prix de Google Cloud provenant de l'API Cloud Billing Catalog ; frais propres à RAD et estimation des crédits quotidiens sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour le mécanisme de pause/restauration ; [Tarification de Fider Pro](https://fider.io/pricing). Les prix changent ; consultez chaque chiffre source avant de vous y fier.

## 1. Vue d'ensemble {#1-overview}

Fider s'exécute sous la forme d'un conteneur Go unique sur Cloud Run v2. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Binaire Go unique, 2 vCPU / 4 Go par défaut, mise à l'échelle automatique serverless |
| Base de données | Cloud SQL for PostgreSQL 15 | Obligatoire — Fider ne prend pas en charge MySQL ou d'autres moteurs |
| Stockage d'objets | Cloud Storage | Un bucket `storage` dédié provisionné automatiquement |
| Stockage de fichiers | Aucun par défaut | Fider stocke les pièces jointes sous forme de blobs dans PostgreSQL ; le montage NFS optionnel (`enable_nfs`) est désactivé par défaut et inutilisé |
| Secrets | Secret Manager | `JWT_SECRET` généré automatiquement ; premier lien de connexion de l'administrateur ; mot de passe de la base de données |
| Trafic entrant | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut ; LB HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Le moteur de base de données est fixé par la couche applicative partagée (`database_type = POSTGRES_15`) ; la sélection de tout autre moteur provoque un échec au démarrage.
- **`JWT_SECRET` est généré automatiquement** et stocké dans Secret Manager. Il signe tous les jetons d'authentification et de session (y compris les liens de connexion magiques envoyés par e-mail) et **ne doit jamais être renouvelé (rotated) après le premier démarrage** — cela invaliderait toutes les sessions actives et les liens de connexion en attente.
- **Fider est un binaire Go unique ; sa file d'attente s'exécute dans le même processus.** Les publications, votes et commentaires résident dans PostgreSQL. Les e-mails et webhooks sont envoyés à partir d'une file d'attente située à l'intérieur du conteneur, qui exécute également de petites tâches de nettoyage périodiques. Avec les valeurs par défaut (`min_instance_count = 0`, `cpu_always_allocated = false`), ils s'interrompent entre les requêtes ; un e-mail de notification peut donc être en retard, ou perdu si le conteneur s'arrête en premier. Pour un travail ponctuel, configurez `cpu_always_allocated = true` et `min_instance_count = 1` ; cela nécessite un conteneur toujours en cours d'exécution.
- **Pas de Redis.** Fider n'a pas besoin de Redis (`VALKEY_URL` vide), de sorte que `enable_redis` prend par défaut la valeur `false`. Laissez cette option désactivée sauf si vous externalisez délibérément vers Redis.
- **Le service NFS est désactivé par défaut** (`enable_nfs = false`). Fider stocke les pièces jointes sous forme de blobs dans PostgreSQL (son comportement par défaut), et ce module ne le bascule jamais en mode système de fichiers, de sorte qu'un partage NFS ne recevrait rien.
- **Le conteneur écoute sur le port 3000.** Le point d'entrée exporte `PORT = 3000` ; Cloud Run injecte également automatiquement `PORT = <container_port>`.
- **Les migrations de schéma s'exécutent au démarrage.** Le point d'entrée personnalisé exécute `./fider migrate` avant de démarrer le serveur, de sorte que la mise à niveau de la version applique les modifications de schéma sans étape supplémentaire.
- **L'administrateur est créé pour vous.** Le job `fider-first-admin` crée le site et son administrateur (`admin_email`) avant que le site ne soit public. La page d'inscription publique est fermée, de sorte que le premier visiteur ne peut pas s'emparer du site. Le premier lien de connexion de l'administrateur se trouve dans Secret Manager (sortie `admin_sign_in_link_secret`).
- **L'e-mail est désactivé pour la démo, et Fider en a besoin.** Des valeurs SMTP fictives permettent à l'application de démarrer, mais aucun e-mail n'est envoyé. Fider n'a pas de mots de passe : chaque connexion après la première de l'administrateur utilise un lien envoyé par e-mail. Configurez un véritable SMTP via `environment_variables` avant de vous fier au site.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms des services et des ressources sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Fider {#a-cloud-run--the-fider-service}

Fider s'exécute en tant que service Cloud Run v2 qui met à l'échelle automatiquement selon la charge des requêtes entre les nombres d'instances minimal et maximal. Chaque déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour des déploiements progressifs en toute sécurité.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION" \
    --filter="metadata.name~fider"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Fider stocke toutes les données de l'application (publications, votes, commentaires, utilisateurs, paramètres) dans une instance Cloud SQL pour PostgreSQL 15 gérée. Le service se connecte en mode privé via le **Cloud SQL Auth Proxy** sur un socket Unix ; aucune adresse IP publique n'est exposée. Lors du premier déploiement, le Job `db-init` crée le rôle applicatif ainsi que la base de données et accorde les privilèges ; Fider exécute ensuite ses propres migrations au démarrage.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Consultez [App_CloudRun](App_CloudRun.md) pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Cloud Storage {#c-cloud-storage}

Un bucket **Cloud Storage** dédié (suffixe `storage`) est provisionné automatiquement.
D'autres buckets peuvent être déclarés via `storage_buckets`.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<storage-bucket>/        # bucket name is in the Outputs
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les options GCS Fuse et CMEK.

### D. Cloud Filestore (NFS) {#d-cloud-filestore-nfs}

Le service NFS est **désactivé par défaut** (`enable_nfs = false`) : Fider conserve les pièces jointes sous forme de blobs dans PostgreSQL, il n'a donc pas besoin de système de fichiers partagé. Si vous l'activez malgré tout, la machine virtuelle du serveur NFS partagé (gérée par `Services_GCP`) doit être `RUNNING` avant le déploiement de l'application, et le partage restera vide à moins de configurer également Fider pour utiliser le stockage de blobs sur système de fichiers.

- **Console :** Filestore → Instances.
- **CLI :**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  # Confirm the mount path injected into the running revision:
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.volumes)'
  ```

Fider n'utilise **pas** Redis — n'attendez pas de Memorystore ni d'endpoint Redis.

### E. Secret Manager {#e-secret-manager}

Deux secrets sont générés automatiquement et stockés dans Secret Manager : `JWT_SECRET` (qui signe les tokens d'authentification et de session) et le lien de première connexion de l'administrateur (sortie `admin_sign_in_link_secret` ; voir [Comportement de l'application Fider](#3-fider-application-behaviour)). Le mot de passe de la base de données est géré séparément par le socle.

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~fider"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### F. Réseau et ingress {#f-networking--ingress}

Le service est accessible par défaut via son URL `run.app` (`ingress_settings = "all"`).
Un équilibreur de charge HTTPS externe avec un domaine personnalisé, Cloud CDN et Cloud Armor peut être superposé ; les paramètres d'ingress et le trafic sortant (egress) VPC contrôlent la connectivité. Définissez un `BASE_URL` personnalisé via `environment_variables` lors d'un service depuis un domaine personnalisé.

> **Utilisez l'URL avec le numéro de projet, pas `status.url`.** Chaque service Cloud Run est accessible via deux noms d'hôte équivalents : un format avec le numéro de projet (`https://<service>-<project-number>.<region>.run.app`) et un format avec un suffixe aléatoire (`https://<service>-<random8>-<regioncode>.a.run.app`, que rapporte `gcloud run services
> describe --format='value(status.url)'`). L'en-tête Content-Security-Policy de Fider est restreint au nom d'hôte avec lequel il a démarré — généralement le format avec le numéro de projet — si bien qu'un navigateur arrivant sur le format à suffixe aléatoire `status.url` verra toutes ses requêtes de ressources (CSS, JS) bloquées par la CSP et affichera une page complètement blanche. Partagez et visitez toujours le format avec le numéro de projet.

- **Console :** Cloud Run (URL du service) ; Network services → Load balancing.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les logs de conteneur sont acheminés vers Cloud Logging ; les métriques de Cloud Run et de Cloud SQL vont vers Cloud Monitoring, avec des tests de disponibilité et des règles d'alerte optionnels.

- **Console :** Logging → Logs Explorer ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Fider {#3-fider-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Le job `db-init` exécute `db-init.sh` en utilisant `postgres:15-alpine`. Il se connecte via le proxy d'authentification Cloud SQL et crée de manière idempotente le rôle et la base de données `fider`, accorde les privilèges et réattribue la propriété du schéma `public` au rôle de l'application. Le job peut être relancé sans risque.
- **Migrations de schéma au démarrage.** Le point d'entrée personnalisé exécute `./fider migrate` avant de lancer le serveur (le `CMD` de l'image est remplacé uniquement par `./fider`). Les migrations sont idempotentes, de sorte que la mise à niveau de la version de l'application applique les modifications de schéma au prochain démarrage sans étape de migration séparée.
- **`JWT_SECRET` est immuable après le premier démarrage.** Il est généré une seule fois et écrit dans Secret Manager. Le modifier invalide toutes les sessions utilisateur actives ainsi que tous les liens de connexion envoyés par e-mail en attente. N'effectuez une rotation que pendant une fenêtre de maintenance planifiée.
- **L'administrateur est créé avant que le site ne soit public.** Il n'y a pas d'identifiants par défaut ni d'inscription au premier lancement. Le job `fider-first-admin` s'exécute pendant le déploiement. Sur un nouveau site, il crée le site, nommé d'après `display_name`, et l'administrateur avec l'adresse indiquée dans `admin_email`. La page d'inscription publique (`/signup`) est fermée : elle redirige vers la page d'accueil. Un site qui possède déjà des utilisateurs n'est pas modifié. Un site provenant d'une ancienne version de ce module sur lequel quelqu'un avait commencé l'inscription sans jamais la terminer (le site a un nom mais aucun utilisateur) est réparé : l'inscription inachevée est supprimée et l'administrateur est créé. Fider refuse de démarrer tant que le site n'a aucun utilisateur, un site n'est donc jamais servi sans propriétaire.
- **Première connexion.** Fider n'utilise pas de mots de passe : les utilisateurs se connectent via un lien envoyé par e-mail. Le premier lien de l'administrateur est stocké dans Secret Manager ; la sortie `admin_sign_in_link_secret` nomme le secret. Lisez-le :
  ```bash
  gcloud secrets versions access latest --secret=<admin_sign_in_link_secret> --project "$PROJECT"
  ```
  Le secret contient un chemin, `/signin/verify?k=…`. Ouvrez l'adresse du site suivie de ce chemin.
  Utilisez l'URL **avec le numéro de projet**, et non le format à suffixe aléatoire `status.url` (voir l'avertissement concernant la CSP et la page blanche sous [Networking & ingress](#f-networking--ingress)) :
  ```bash
  gcloud run services describe <service-name> \
    --region "$REGION" --project "$PROJECT" \
    --format='value(metadata.annotations."run.googleapis.com/urls")'
  ```
  Le lien fonctionne une fois (Fider l'accepte à nouveau pendant cinq minutes après sa première utilisation). S'il n'est pas utilisé, il expire au bout de sept jours.
  Pour rendre ce même lien valide pour sept jours supplémentaires, relancez le job :
  ```bash
  gcloud run jobs execute <service-name>-fider-first-admin --region "$REGION" --project "$PROJECT" --wait
  ```
- **Toute connexion ultérieure nécessite un serveur de messagerie fonctionnel.** Fider envoie chaque lien de connexion par e-mail, et les paramètres de messagerie par défaut sont des espaces réservés. Configurez SMTP (élément suivant) avant de vous fier au site. D'ici là, le seul moyen pour l'administrateur d'accéder au site est le lien provenant du job.
- **L'e-mail est désactivé par défaut.** Les valeurs SMTP par défaut permettent à Fider de démarrer avec `EMAIL_NOEMAIL = true` ; aucun e-mail n'est envoyé.
  Pour envoyer de vrais e-mails, configurez les variables SMTP de Fider (`EMAIL_SMTP_HOST`, `EMAIL_SMTP_PORT`, `EMAIL_SMTP_USERNAME`, `EMAIL_SMTP_PASSWORD`, `EMAIL_NOREPLY`) via `environment_variables` et supprimez `EMAIL_NOEMAIL`.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent `/_health` — un endpoint non authentifié renvoyant `200`. Prévoyez environ 7 minutes lors du premier démarrage (la sonde de démarrage par défaut fournit un délai initial de 30 secondes suivi d'une fenêtre de nouvelle tentative de 30 échecs à un intervalle de 15 secondes).
- **Inspecter l'exécution du job :**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Fider sont répertoriés ; tous les autres inputs sont hérités de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `fider` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | `Fider` | Nom lisible affiché dans la console. |
| `application_version` | `latest` | Version (release) de Fider à exécuter, sous forme de tag exact de son image. `latest` désigne la version testée `v0.42.0`, de sorte qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et lancez un apply. Un tag mobile tel que `stable` suit chaque nouvelle version sans test préalable et n'est pas recommandé. |
| `admin_email` | `admin@example.com` | Adresse e-mail de l'administrateur du site. Fider n'utilise pas de mots de passe : les utilisateurs se connectent avec un lien envoyé par e-mail. Sur un site qui n'a pas d'utilisateur, le module crée cet administrateur ainsi qu'un premier lien de connexion (Secret Manager, sortie `admin_sign_in_link_secret` : ajoutez sa valeur à l'adresse du site ; il fonctionne une fois, dans un délai de sept jours). Chaque connexion ultérieure nécessite un serveur de messagerie (par exemple, `you@example.com`). |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `cpu_limit` | `2000m` | CPU par instance. |
| `memory_limit` | `4Gi` | Mémoire par instance. |
| `min_instance_count` | `0` | Scale-to-zero ; ne coûte rien en période d'inactivité. La file d'attente des e-mails et les jobs de nettoyage planifiés s'exécutent à l'intérieur du conteneur, donc définissez `1`, avec `cpu_always_allocated = true`, si les e-mails de notification doivent partir à l'heure. |
| `max_instance_count` | `5` | Plafond de coût ; doit être ≥ `min_instance_count`. |
| `cpu_always_allocated` | `false` | Facturation basée sur les requêtes. La file d'attente des e-mails et des webhooks ainsi que les jobs de nettoyage se mettent en pause entre les requêtes, ce qui peut entraîner du retard ou la perte d'un e-mail ; définissez `true`, avec `min_instance_count = 1`, pour un envoi ponctuel. |
| `container_port` | `3000` | Fider écoute sur le port 3000 ; Cloud Run injecte automatiquement `PORT`. |
| `execution_environment` | `gen2` | Gen2 requis pour les montages NFS et GCS Fuse. |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy pour les connexions par socket. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image Fider dans Artifact Registry. |

### Groupe 5 — Accès et contrôle des entrées {#group-5--access--ingress-control}

| Variable | Par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Accès public ; requis pour accéder au site depuis les navigateurs. |
| `enable_iap` | `false` | Exiger la connexion Google devant Fider. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder via IAP. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires. Configurez un vrai SMTP (`EMAIL_SMTP_*`, `EMAIL_NOREPLY`) ou un `BASE_URL` personnalisé ici. Ne définissez pas `DATABASE_URL`, `JWT_SECRET` ou `PORT`. |
| `secret_environment_variables` | `{}` | Correspondance variable d'env → nom du secret Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Créer les buckets GCS définis dans `storage_buckets`. |
| `enable_nfs` | `false` | Laisser désactivé — Fider stocke les pièces jointes dans PostgreSQL, pas sur un système de fichiers. |
| `nfs_mount_path` | `/opt/fider/storage` | Chemin de montage à l'intérieur du conteneur. |
| `gcs_volumes` | `[]` | Montages de volumes GCS Fuse (nécessite gen2). |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixe — Fider nécessite PostgreSQL. |
| `db_name` | `fider` | Nom de la base de données PostgreSQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `fider` | Utilisateur de la base de données de l'application. Mot de passe généré automatiquement dans Secret Manager. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/_health`, délai de 30s | Prévoyez environ 7 minutes au premier démarrage. |
| `liveness_probe` | HTTP `/_health`, période de 30s | Sonde de vivacité. |
| `uptime_check_config` | `{ enabled=false, path="/" }` | Test de disponibilité Cloud Monitoring optionnel. |

### Groupe 21 — Cache et file d'attente Redis {#group-21--redis-cache--queue}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Fider utilise Postgres ; laisser désactivé sauf externalisation vers Redis. |
| `redis_host` / `redis_port` / `redis_auth` | `""` / `6379` / `""` | Uniquement pertinent si Redis est activé. |

Tous les autres inputs suivent le comportement standard de [App_CloudRun](App_CloudRun.md).

---

## 5. Sorties {#5-outputs}

Retournées en cas de déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région où s'exécute le service. |
| `stage_services` | Détails du service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL du répartiteur de charge (load balancer) HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom / utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison / port de la base de données. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs d'installation (`db-init`, `fider-first-admin`). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Statut de la journalisation d'audit et de CMEK. |
| `admin_sign_in_link_secret` | Secret Secret Manager contenant le lien de première connexion de l'administrateur : ajoutez sa valeur à l'adresse du site. Il fonctionne une seule fois, dans les sept jours suivant le job `fider-first-admin`. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment du plan — un réplica de lecture sans son primaire, IAP sans identités autorisées, un runtime `gen1` avec des montages NFS/GCS, un `database_type` qui ne correspond pas à une extension activée, un `redis_port`/`backup_retention_days` hors limites. Une configuration non valide provoque l'échec du **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `JWT_SECRET` (généré automatiquement) | Ne jamais faire pivoter après le premier démarrage | Critique | Faire pivoter ce secret invalide toutes les sessions actives et les liens de connexion par e-mail en attente. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_type` | `POSTGRES_15` | Critique | Tout moteur autre que PostgreSQL empêche le démarrage — Fider est exclusif à Postgres. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | Activer cette option sans source de sauvegarde valide fait échouer le job d'importation. |
| `container_port` | `3000` | Élevé | Un port non concordant fait que les sondes ciblent un port mort et la révision ne devient jamais Ready. |
| `application_version` | `latest` (`v0.42.0`) ou un tag exact | Élevé | Version de Fider à exécuter, sous forme de tag exact de son image. `latest` désigne la version testée `v0.42.0`, ce qui évite que le site ne change de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et lancez un apply. Un tag mobile tel que `stable` suit chaque nouvelle version sans test et n'est pas recommandé. |
| `memory_limit` | `4Gi` (défaut) | Moyen | Sous-dimensionner risque une erreur OOM en cas de forte charge ; Fider lui-même est léger. |
| `enable_nfs` | `false` (défaut) | Moyen | Fider stocke les pièces jointes dans PostgreSQL, donc activer NFS ajoute une dépendance de démarrage sur la machine virtuelle NFS partagée (qui doit être `RUNNING`) et ne stocke rien. |
| `min_instance_count` / `cpu_always_allocated` | `0` / `false` (défaut), ou `1` / `true` pour des e-mails ponctuels | Moyen | Avec `0` / `false`, la file d'attente des e-mails et des webhooks se met en pause entre les requêtes : un e-mail de notification peut être en retard, ou perdu si le conteneur s'arrête d'abord. `1` / `true` implique le coût d'un conteneur toujours en cours d'exécution. |
| SMTP (`EMAIL_SMTP_*`) | Configurer pour de vrais e-mails | Élevé | Laissés comme espaces réservés, aucun e-mail n'est envoyé. Fider connecte les utilisateurs via un lien envoyé par e-mail, de sorte que personne ne peut se connecter à part l'administrateur avec le lien de première connexion. |
| `admin_email` | Votre propre adresse | Élevé | L'administrateur est créé avec cette adresse sur un site qui n'a pas d'utilisateur. Avec la valeur par défaut `admin@example.com`, les liens de connexion envoyés par e-mail par la suite iront vers une adresse que vous ne consultez pas. |
| `enable_iap` | uniquement lorsque l'accès public n'est pas nécessaire | Élevé | IAP bloque toutes les requêtes non authentifiées, y compris la navigation anonyme sur le forum. |
| Quelle URL Cloud Run visiter | format de projet numérique, pas `status.url` | Élevé | La CSP de Fider est limitée au nom d'hôte du projet numérique ; visiter le format avec suffixe aléatoire `status.url` entraîne le blocage de toutes les ressources par le navigateur, affichant une page blanche. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité du service, mise à l'échelle et concurrence, trafic entrant (ingress) et répartition de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_CloudRun](App_CloudRun.md)**. La configuration de l'application spécifique à Fider partagée avec la variante GKE est décrite dans **[Fider_Common](Fider_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Fider sur Cloud Run](../labs/Fider_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Fider sur GKE Autopilot](Fider_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Fider Common — Configuration d'application partagée](Fider_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Chatwoot sur Google Cloud Run](Chatwoot_CloudRun.md), [FreeScout sur Google Cloud Run](FreeScout_CloudRun.md), [BookStack sur Google Cloud Run](BookStack_CloudRun.md), [Gotify sur Google Cloud Run](Gotify_CloudRun.md) dans la solution **Customer Support Desk**.
