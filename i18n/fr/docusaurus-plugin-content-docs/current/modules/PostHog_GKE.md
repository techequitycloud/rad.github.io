---
title: "PostHog sur GKE Autopilot"
description: "Référence de configuration pour le déploiement de PostHog sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/PostHog_GKE.md @ cd6b5825 sha256:d3f6a66990fa -->

# PostHog sur GKE Autopilot {#posthog-on-gke-autopilot}

> **Ce module ne collecte pas encore d'événements.** L'application s'installe, l'administrateur peut se connecter
> et les requêtes s'exécutent, mais les événements envoyés au site sont perdus : chaque adresse répond `200` et rien
> n'arrive dans PostHog (testé en direct le 25 décembre 2026). PostHog a déplacé les composants qui reçoivent et
> traitent les événements, ainsi que les feature flags, dans des services distincts que ce module n'installe pas. Ne l'utilisez pas pour de la véritable analyse d'audience.

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/PostHog_GKE.png" alt="PostHog on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

PostHog est une plateforme open source d'analyse de produits — analyse d'événements, enregistrement de sessions (session replay), feature flags, tests A/B et entonnoirs de conversion — publiée sous une licence hybride MIT / commerciale PostHog. Elle s'exécute sous la forme d'une application web Python/Django dotée d'un planificateur Celery worker+beat colocalisé, et son pipeline d'événements s'articule autour de deux services stateful supplémentaires : **Kafka** comme dorsale d'ingestion et **ClickHouse** comme véritable magasin d'événements analytiques. Ce module déploie PostHog sur **GKE Autopilot** au-dessus du socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par PostHog et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, trafic entrant, mise à l'échelle automatique, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

> **Pas de variante Cloud Run, par conception.** Le pipeline d'événements de PostHog impose Kafka et
> ClickHouse — deux services stateful et persistants incompatibles avec le modèle sans serveur (serverless) et
> de réduction à zéro de Cloud Run. Seuls `PostHog_GKE` et `PostHog_Common` existent.

> **Prérequis de déploiement (recommandé, non obligatoire) :** Déployer `ClickHouse_GKE`
> en premier et y pointer `clickhouse_host` est le parcours de production recommandé — ce qui correspond au
> précédent de dépendance inter-modules `RAGFlow_GKE` → `Elasticsearch_GKE` de ce catalogue. Contrairement à `elasticsearch_hosts` (qui est obligatoire pour RAGFlow), PostHog propose également une solution de repli ClickHouse à nœud unique intégrée au module (`enable_inline_clickhouse = true`) pour un usage de développement/test, de sorte que le plan n'est pas rejeté d'emblée sans instance externe — mais la règle de validation au moment du plan exige tout de même que l'un des deux chemins soit résolu.

---

## Ce que coûte PostHog sur RAD et comment cela se compare {#what-posthog-costs-on-rad-and-how-that-compares}

**L'exécution de PostHog dans votre propre projet Google Cloud coûte environ 257,89 $ US par mois en infrastructure, plus des frais de module uniques de 300 crédits RAD** (dimensionné à 4 vCPU / 16 GiB sur les pods GKE Autopilot). RAD facture les frais de module une seule fois, lors du déploiement — et jamais lors d'une mise à jour (Update) —, les builds étant inclus dans le prix ; l'utilisation de Google Cloud proprement dite est facturée sur votre propre compte de facturation aux tarifs publics de Google. Sur un projet **géré par RAD**, les mêmes ressources sont facturées à l'heure en crédits au tarif public majoré de la marge de RAD — soit environ 206 crédits/jour — et les frais de module sont inférieurs de 10 %, s'établissant à 270 crédits. Reportez-vous à la section « Mettre en pause gratuitement » ci-dessous pour savoir comment un déploiement PostHog géré par RAD peut être arrêté, sans coût d'exécution, jusqu'à ce que vous en ayez à nouveau besoin.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| Élément | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | 300 crédits (une fois) | 270 crédits (une fois) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | ~257,89 $US/mois, facturé sur votre propre compte de facturation aux tarifs publics de Google | ~206 crédits/jour, facturés à l'heure au tarif public + marge de RAD |

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | US$/mois (prix catalogue Google, us-central1) |
|---|---|
| Pod GKE Autopilot, 4 vCPU / 16 GiB | 187.44 |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 |
| Cloud NAT et réseau | 5 |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 |
| Frais de gestion de cluster GKE\* | partagés entre toutes les applications GKE du projet ; 0 $ si c'est votre seul cluster, sinon ~73 |
| **Total** | **257,89 $** |

\* Non inclus dans le total ci-dessus — il est partagé entre toutes les applications GKE exécutées dans le même projet, il est donc de 0 $ si c'est votre seul cluster GKE.

### Comment cela se compare {#how-it-compares}

- Nous n'avons pas pu vérifier un prix SaaS commercial actuel, directement comparable, pour ce projet open source exact, donc la comparaison honnête est un simple serveur autogéré : Hetzner CPX22 (2 vCPU/4 Go, ~24 $/mois), un Droplet DigitalOcean 2 vCPU/4 Go (~24 $/mois), ou un GCP Compute Engine e2-standard-2 (2 vCPU/8 Go, ~49 $/mois). L'empreinte propre de cette application (4+ vCPU, des dizaines de Gio de mémoire) est plus grande que n'importe laquelle de ces classes — une machine autogérée dimensionnée pour correspondre coûterait bien plus que les chiffres ci-dessous, avant de compter l'effort distinct de faire fonctionner sa propre base de données/couche de cache à la main.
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

L'autre levier, pour un **propre projet** (ou un projet géré par RAD au-delà de sa fenêtre de restauration de 30 jours),
consiste à supprimer purement et simplement PostHog et à le redéployer ultérieurement. Un redéploiement entraîne à nouveau des frais de module (les builds sont inclus) — **300 crédits** au total pour ce module.

La suppression ne permet de faire des économies qu'une fois que PostHog serait resté inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son propre coût d'exécution — pour ce module, cela représente environ 4 jours d'inactivité ou plus, sur la base de son coût d'exécution de 257,89 $ US/mois mentionné ci-dessus. La plus grande partie de ce coût d'exécution correspond généralement à la base de données et à toute machine virtuelle de fichiers ou de cache partagée, et celles-ci ne s'arrêtent que lorsque plus rien dans le projet ne les utilise ; par conséquent, la suppression de cette seule application ne permet d'économiser que sa part de calcul si d'autres éléments partagent le projet.

**Conservez d'abord les données :** les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par
  carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les propres frais de RAD et les estimations de crédits quotidiens ; [Resource Manager : supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restauration.

## 1. Vue d'ensemble {#1-overview}

PostHog s'exécute sous la forme d'une charge de travail Python/Django unique conteneurisée avec un worker Celery et un planificateur beat colocalisés (ce qui correspond au point d'entrée tout-en-un par défaut de l'image amont — reprenant le même schéma que le modèle de worker colocalisé Saleor/Woodpecker de ce catalogue). Le déploiement relie quatre banques de données indépendantes, chacune ayant un job distinct, et aucune d'elles n'est optionnelle :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pod PostHog construit sur mesure, 4 vCPU / 8 GiB par défaut |
| Métadonnées de l'application | Cloud SQL for PostgreSQL 15 | Uniquement les tables de l'application Django — utilisateurs, équipes, indicateurs de fonctionnalités (feature flags), tableaux de bord. Aucune donnée d'analytique. |
| Magasin d'événements analytiques | ClickHouse | **Obligatoire.** `ClickHouse_GKE` externe recommandé (production) ; solution de repli (fallback) monoposte intégrée au module pour le dev/test |
| Socle d'ingestion | Kafka | **Obligatoire.** Broker Redpanda monoposte inclus par défaut (pas encore de module Kafka autonome dans ce catalogue) |
| Cache / broker | Redis | **Obligatoire.** Broker Celery, pub/sub du serveur de plug-ins, cache Django — la plateforme injecte par défaut l'IP du serveur Redis co-hébergé avec le serveur NFS |
| Stockage objet | Cloud Storage (interopérabilité S3) | Enregistrements de relecture de sessions et exportations de données, via le client natif compatible S3 de PostHog — et non un montage GCS FUSE |
| Secrets | Secret Manager | Django `SECRET_KEY`, `ENCRYPTION_SALT_KEYS` (la clé propre au site pour les identifiants qu'il stocke), paire de clés HMAC d'interopérabilité S3, mot de passe du premier administrateur, mot de passe de la base de données, `CLICKHOUSE_PASSWORD` (externe, ou généré pour la solution de repli intégrée) |
| Ingress | Cloud Load Balancing | Service External LoadBalancer ; domaine personnalisé facultatif + certificat géré |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est figé, et ce N'est PAS là que résident vos données analytiques.** Postgres
  n'héberge que les métadonnées de l'application Django. Chaque événement, personne, index d'enregistrement de session
  et requête d'analyse s'exécute sur ClickHouse à la place — une structure fondamentalement différente
  de la plupart des applications basées sur des bases de données de ce catalogue.
- **Redis est obligatoire et ne peut pas être désactivé.** Une règle de validation au moment du plan rejette
  catégoriquement `enable_redis = false`. En l'absence de `redis_host`, la plateforme injecte
  l'IP du serveur Redis co-hébergé avec le serveur NFS — c'est pourquoi `enable_nfs` prend par défaut la valeur `true`,
  bien que PostHog lui-même n'ait aucune dépendance vis-à-vis d'un système de fichiers pour ses médias.
- **ClickHouse est obligatoire et externe par défaut.** `clickhouse_host` est vide et
  `enable_inline_clickhouse = false` par défaut — définissez `clickhouse_host` sur une
  instance `ClickHouse_GKE` déployée séparément pour la production, ou activez
  `enable_inline_clickhouse = true` pour une solution de repli monoposte sans persistance en dev/test.
- **Kafka est obligatoire et inclus par défaut.** `enable_inline_kafka = true` déploie un
  broker Redpanda monoposte (compatible avec l'API Kafka, sans Zookeeper) en tant qu'
  entrée `additional_services` — sans volume persistant, ce qui est acceptable pour un pipeline
  d'ingestion puisque les événements sont réémis ou recapturés en cas de perte.
- **La montée en charge horizontale (scale-out) est désactivée.** `max_instance_count` est strictement plafonné à `1` — validé au
  moment du plan. Le conteneur principal co-localise le worker Celery et son planificateur beat
  (`--with-scheduler`) ; N réplicas exécuteraient N planificateurs beat en double, déclenchant chaque
  tâche périodique N fois.
- **Une image personnalisée est toujours compilée.** Cloud Build étend `posthog/posthog` avec un point d'entrée cloud
  et un remplacement (override) `docker-boot.sh` (voir la §3). `latest` désigne la
  version de PostHog testée avec ce module.
- **ClickHouse nécessite les fonctions propres à PostHog.** Les migrations et les rapports de entonnoirs (funnel) de PostHog appellent
  de petits programmes provenant de son dépôt. Le ClickHouse de ce module les récupère lors de son
  premier démarrage depuis `raw.githubusercontent.com`, pour la version exacte de PostHog déployée,
  et les conserve sur son disque. Avec votre propre ClickHouse (`clickhouse_host`), vous devez
  les y installer vous-même (`posthog/user_scripts` et
  `docker/clickhouse/user_defined_function.xml` dans le dépôt de PostHog), sinon le
  job `clickhouse-migrate` échoue avec l'erreur "Function ... does not exist".
- **Le stockage objet utilise l'interopérabilité S3, et non GCS FUSE.** Le stockage des relectures de sessions et des exports passe
  par le client natif compatible S3 de PostHog interagissant avec l'API d'interopérabilité S3 de GCS via un
  compte de service dédié et une paire de clés HMAC.
- **`enable_custom_domain` prend par défaut la valeur `true`.** Combiné avec le paramètre par défaut
  `reserve_static_ip = true`, cela provisionne un certificat géré et HTTPS prêts à l'emploi
  via un nom d'hôte `<ip>.nip.io`, même lorsque `application_domains` est laissé vide.
- **Le processeur et la mémoire (CPU/RAM) sont surdimensionnés par rapport aux valeurs par défaut génériques.** `cpu_limit = "4000m"` /
  `memory_limit = "8Gi"` — tous deux revus à la hausse après vérification en conditions réelles du premier démarrage, particulièrement
  lourd, de PostHog (Django enregistre environ 80 sous-applications `products`, en plus du worker
  et du beat Celery co-localisés).
- **Mot de passe administrateur généré.** Le job de configuration `create-admin` crée le compte avant que le site ne soit créé ou mis à jour. La sortie `admin_password_secret` indique le secret Secret Manager qui contient le mot de passe de `admin@example.com`.

---


**Ses propres bases de données Redis.** Sur le Redis partagé du tenant, ce site utilise son propre bloc de dix bases de données ; la plateforme attribue la première en tant que `RAD_REDIS_DATABASE`. Jusqu'au 2026-12-26, il utilisait la base de données 0, que tous les autres sites de cette application au sein du tenant utilisaient également, de sorte qu'un site pouvait lire le cache d'un autre et récupérer ses jobs en attente. Lors de la première mise à jour suivant cette date, le site bascule vers ses propres bases de données, et le contenu de l'ancienne est abandonné, une seule fois : les utilisateurs peuvent avoir à se reconnecter, et un job qui était en attente à ce moment-là ne s'exécute pas. Si `redis_host` est défini (un serveur Redis qui vous est propre), rien ne change.

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail PostHog {#a-gke-autopilot--the-posthog-workload}

Le pod PostHog exécute le serveur web Django/gunicorn ainsi que le worker et le planificateur beat Celery
co-localisés dans un seul conteneur, ce qui correspond à la séquence de démarrage par défaut propre à PostHog
`bin/docker`.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail PostHog pour afficher
  les pods, les révisions et les événements.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  # First lines of a healthy boot show the resolved config the cloud entrypoint composed:
  kubectl logs -n "$NAMESPACE" deploy/<service-name> | grep -A6 'cloud-entrypoint'
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type
de charge de travail (Deployment ou StatefulSet) sont gérés. Notez que `max_instance_count` est
strictement plafonné à `1` pour ce module — voir la §4.

### B. Cloud SQL for PostgreSQL 15 — métadonnées de l'application Django uniquement {#b-cloud-sql-for-postgresql-15--django-app-metadata-only}

PostHog stocke ses propres métadonnées d'application Django (comptes utilisateurs, équipes/projets,
définitions d'indicateurs de fonctionnalités, tableaux de bord) dans une instance gérée Cloud SQL for PostgreSQL 15,
accessible de manière privée via le conteneur secondaire (**sidecar**) **Cloud SQL Auth Proxy** sur `127.0.0.1`. **Ce n'est
PAS là que résident les données analytiques** — voir la §C. Lors du premier déploiement, un job d'initialisation
(`db-init`) crée la base de données de l'application et l'utilisateur ; les migrations Django de PostHog
s'exécutent automatiquement à chaque démarrage de conteneur.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, le nom de la base de données, l'utilisateur et le secret Secret Manager contenant le
mot de passe sont tous affichés dans les [Sorties](#5-outputs). Pour le modèle de connexion,
les sauvegardes automatisées et la rotation des mots de passe, voir [App_GKE](App_GKE.md).

### C. ClickHouse — le véritable magasin d'événements analytiques {#c-clickhouse--the-actual-analytics-event-store}

Chaque événement, enregistrement de personne, index de relecture de session et requête d'analyse/entonnoir s'exécute sur
ClickHouse, et non sur Postgres — il s'agit de la conception fondamentale de PostHog, et non d'un détail
d'implémentation. Ce module ne gère **pas** directement une instance ClickHouse durable :

- **Recommandé (production) :** déployez `ClickHouse_GKE` séparément et définissez
  `clickhouse_host` sur son IP ou son DNS de service interne. `clickhouse_password_secret` accepte
  un identifiant de secret Secret Manager (par exemple, la sortie de ce déploiement) et est injecté sous la
  forme de `CLICKHOUSE_PASSWORD`.
- **Solution de repli (dev/test) :** `enable_inline_clickhouse = true` déploie une instance
  ClickHouse monoposte en tant que `additional_service` GKE aux côtés de PostHog — un seul nœud,
  dont le répertoire de données se trouve sur un volume persistant (`clickhouse_disk_size`, par défaut `20Gi`).
  Le mot de passe de son utilisateur `default` est généré à chaque déploiement et fourni par Secret
  Manager.

```bash
# Confirm PostHog can reach ClickHouse (native protocol, port 9000):
kubectl exec -n "$NAMESPACE" deploy/<service-name> -- \
  sh -c 'echo "SELECT 1" | curl -s "http://$CLICKHOUSE_HOST:8123/" --data-binary @-'

# If using the in-module fallback, inspect it directly:
kubectl get pods -n "$NAMESPACE" -l component=clickhouse
kubectl logs -n "$NAMESPACE" deploy/<service-name>-clickhouse
```

Le mécanisme de secours intégré nécessitait un bootstrap réellement étendu pour que les migrations de schéma de PostHog réussissent sur un nœud unique — un ClickHouse Keeper embarqué (les tables de suivi des migrations de PostHog utilisent `ReplicatedMergeTree`, qui nécessite un coordinateur compatible ZooKeeper même pour un seul nœud), des macros de cluster/shard/réplica, dix clusters nommés (tous pointant vers le même nœud), des collections nommées pour les tables Kafka Engine, et un mot de passe — généré à chaque déploiement et lu par l'application, le job de migration et le pod ClickHouse (**un mot de passe vide désactive entièrement l'accès réseau pour l'utilisateur `default` — cela ne signifie pas "ouvert et sans authentification"**, confirmé par rapport au point d'entrée officiel `clickhouse/clickhouse-server`). La migration ClickHouse de PostHog nécessite également l'interface HTTP (port 8123) en plus du protocole natif (port 9000) — l'utilisation par ce module d'un second port sur une seule entrée `additional_services` est ce qui a motivé l'ajout d'un nouveau champ `extra_ports` à `App_GKE` lui-même (voir §3). Étant donné que les dictionnaires de PostHog stockent le mot de passe ClickHouse dans leur DDL sur le volume persistant, le script de démarrage du pod réécrit ces mots de passe stockés avec le mot de passe actuel avant que le serveur ne démarre, de sorte qu'un changement de mot de passe n'interrompt pas `dictGet`.

### D. Kafka — le socle d'ingestion {#d-kafka--the-ingestion-backbone}

Kafka se place entre la capture d'événements et ClickHouse. Sans lui, le pipeline d'ingestion de PostHog (vérifié sur le terrain par rapport à l'actuel `docker-compose.hobby.yml` : web/worker/plugin-server en dépendent tous) n'a nulle part où mettre en file d'attente les événements entrants.

- **Valeur par défaut :** `enable_inline_kafka = true` déploie un courtier Redpanda à nœud unique (compatible avec l'API Kafka, sans Zookeeper — prend officiellement en charge un mode « dev-container » à processus unique) en tant que `additional_service` GKE. Aucun volume persistant — une relocalisation de pod entraîne la perte des événements non consommés, ce qui est acceptable pour un pipeline d'ingestion où les événements sont renvoyés/recapturés.
- **Alternative de production :** définissez `kafka_hosts` pour pointer vers un courtier géré en externe.

```bash
kubectl get pods -n "$NAMESPACE" -l component=kafka
kubectl logs -n "$NAMESPACE" deploy/<service-name>-kafka --tail=50
```

### E. Redis — courtier Celery, pub/sub de plugin-server, cache Django {#e-redis--celery-broker-plugin-server-pubsub-django-cache}

Redis est obligatoire et ne peut pas être désactivé — `enable_redis = false` est rejeté au moment de l'apply. Si aucun `redis_host` n'est défini, la plateforme injecte l'adresse IP du serveur NFS co-hébergé Redis (c'est pourquoi `enable_nfs` a pour valeur par défaut `true`, alors même que PostHog n'a aucune dépendance de média propre au système de fichiers).

- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info clients
  ```

### F. Cloud Storage — stockage d'objets interopérable S3 {#f-cloud-storage--s3-interop-object-storage}

PostHog ne dispose d'aucune bibliothèque de médias sur le système de fichiers. Les enregistrements de sessions et les exportations de données transitent par le **client natif compatible S3** de PostHog, pointant vers l'API XML interopérable S3 de GCS via un compte de service dédié et une paire de clés HMAC — et non via un montage FUSE GCS.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<storage-bucket>/     # bucket name is in the Outputs
  ```

### G. Secret Manager {#g-secret-manager}

Le paramètre `SECRET_KEY` de Django (signature de session — généré une seule fois, jamais régénéré lors d'un nouveau déploiement ; sa rotation invalide chaque session active), la paire de clés d'accès/secrète HMAC interopérable S3 et le mot de passe de la base de données sont tous stockés en tant que secrets Secret Manager et injectés dans les pods au moment de l'exécution.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~posthog"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

### H. Réseau & Ingress {#h-networking--ingress}

`enable_custom_domain` a pour valeur par défaut `true`, ce qui achemine la charge de travail via l'équilibreur de charge Gateway API avec un certificat géré par Google — servant automatiquement le protocole HTTPS sur un nom d'hôte `<ip>.nip.io` lorsque `application_domains` est vide. `site_url` (injecté en tant que `SITE_URL`, utilisé par PostHog pour construire des liens absolus — tableaux de bord, insights partagés, charges utiles de webhooks) doit être défini dès qu'un nom d'hôte réel ou une adresse IP statique est configuré ; il prend par défaut la valeur de l'URL prédite au sein du cluster dans le cas contraire.

```bash
kubectl get gateway,svc -n "$NAMESPACE"
gcloud compute addresses list --project "$PROJECT"
```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails des adresses IP statiques.

### I. Cloud Logging et Monitoring {#i-cloud-logging--monitoring}

Les flux stdout/stderr des pods vers Cloud Logging ; les métriques GKE et Cloud
SQL vers Cloud Monitoring. Des tests de disponibilité et des politiques
d'alerte facultatifs sont disponibles.

```bash
gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
  --project "$PROJECT" --limit 50
```

---

## 3. Comportement de l'application PostHog {#3-posthog-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation (`db-init`, `postgres:15-alpine`) crée la base de données PostgreSQL et l'utilisateur avant le démarrage de l'application. Aucune extension n'est installée — contrairement à de nombreuses applications de ce catalogue, PostHog n'en a pas besoin ; l'ensemble du stockage spécifique aux analyses se trouve dans ClickHouse.
- **Un second job d'initialisation `clickhouse-migrate` dédié s'exécute jusqu'à son terme avant le démarrage de l'application.** Le propre mécanisme `bin/migrate` de PostHog (exécuté à chaque démarrage de conteneur) lance la migration du schéma ClickHouse dans un sous-shell *en arrière-plan* qui s'exécute simultanément avec la migration Postgres au premier plan — et atteint sa vérification de migration asynchrone (`run_async_migrations`, qui interroge ClickHouse pour trouver les tables que le job en arrière-plan est peut-être encore en train de créer) *avant* même d'attendre la fin de ce job en arrière-plan. Sur une base de données vierge, cela provoque un plantage avec `IndexError: list index out of range` à chaque démarrage, indéfiniment — un redémarrage ne permet pas à ClickHouse de « rattraper son retard » car `bin/migrate` subit toujours la même concurrence à partir d'un démarrage à froid. Le job `clickhouse-migrate` de ce module pré-exécute `bin/migrate --scope=clickhouse` jusqu'à son terme sans aucune autre concurrence sur le même budget de temps, contournant ainsi complètement le problème de concurrence.
- **Les migrations Django s'exécutent automatiquement à chaque démarrage de conteneur**, via `./bin/migrate` (qui fait partie de la séquence de démarrage par défaut intégrée à l'image personnalisée).
- **Le composant Node.js plugin-server est absent de l'image amont actuelle.** Vérifié en direct : `/code/nodejs` est absent de `posthog/posthog` (à la fois dans `:latest` et dans un build vieux de 6 jours), mais le script de démarrage amont continue d'essayer de s'y connecter toutes les 2 secondes indéfiniment, bloquant le processeur à 100 % et affamant le processus qui doit répondre à la sonde de santé. Le composant `docker-boot.sh` de ce module ignore cet élément. PostHog le publie désormais sous forme d'image séparée, et sans lui, aucun événement n'est traité. Voir [PostHog_Common](PostHog_Common.md) pour le diagnostic complet.
- **Secrets immuables générés au premier démarrage.** `SECRET_KEY` et la paire de clés HMAC interopérable S3 sont générées une seule fois et ne sont jamais régénérées lors d'un nouveau déploiement — effectuer la rotation de `SECRET_KEY` après le premier démarrage invalide chaque session active.
- **Points de terminaison de santé.** `GET /_readyz` (démarrage) effectue des vérifications approfondies des dépendances (état des migrations Postgres, ClickHouse, Kafka, courtier Celery, cache — vérifié à la source par rapport à `posthog/health.py`) avec une valeur `failure_threshold = 145` délibérément élevée (~25 minutes) pour accommoder les migrations Django du premier démarrage. `GET /_livez` (vivacité) est la vérification légère qui ne vérifie pas les dépendances aval.
- **Premier administrateur.** Connectez-vous en tant que `admin@example.com` avec le mot de passe lu par
  `gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"`.
  Le job de configuration `create-admin` crée le compte avant que le site ne soit créé ou mis à jour. Un
  site qui possède déjà des utilisateurs n'est pas modifié : sur un site existant, vérifiez la liste des utilisateurs pour
  détecter les comptes que vous ne connaissez pas.
  Le job crée également l'organisation "My organization". Il s'exécute après
  `clickhouse-migrate` et ne fait rien dès lors que PostHog dispose d'une organisation ou d'un utilisateur.
- **Réplica unique par conception.** `max_instance_count` est plafonné à `1` — le conteneur principal
  associe le worker Celery à son planificateur beat ; exécuter N réplicas
  déclencherait chaque tâche périodique N fois.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls
les paramètres spécifiques ou notables pour PostHog sont listés ; chaque autre entrée est
héritée de [App_GKE](App_GKE.md) avec son comportement et ses valeurs par défaut standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |
| `clickhouse_host` | `""` | Point de terminaison ClickHouse (nom d'hôte brut ou IP, sans protocole). Recommandé : le DNS/IP de Service interne d'un `ClickHouse_GKE` déployé séparément. |
| `clickhouse_port` | `9000` | Port TCP du protocole natif ClickHouse (utilisé uniquement lorsque `clickhouse_host` est défini). |
| `kafka_hosts` | `""` | Adresse(s) des brokers Kafka, `host:port`. Laissez vide pour le broker Redpanda intégré. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | E-mails ayant accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources pour le suivi des coûts/propriétés. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `posthog` | Nom de base pour les ressources. Ne pas modifier après le premier apply. |
| `display_name` | `PostHog Product Analytics` | Nom convivial affiché dans la Console. |
| `application_version` | `latest` | `latest` désigne la version testée avec ce module, et non la plus récente sur Docker Hub : les migrations de base de données de PostHog ne fonctionnent qu'avec un ClickHouse de la même version. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `4000m` | Augmenté par rapport à une valeur par défaut générique de 2000m suite à des timeouts de sonde de démarrage vérifiés en production (~95 % de saturation CPU lors du premier démarrage). |
| `memory_limit` | `"16Gi"` | Augmenté après des arrêts sur OOM vérifiés en production à 4Gi, 6Gi et 8Gi lors du premier démarrage — l'image enregistre plus de 90 sous-applications Django au démarrage. |
| `container_port` | `8000` | Le port natif du serveur Django/gunicorn. |
| `min_instance_count` | `1` | Nombre minimal de réplicas. |
| `max_instance_count` | `1` | **Pafonné à 1, validé au moment du plan** — planificateur Celery beat co-localisé. |
| `enable_cloudsql_volume` | `true` | Sidecar Cloud SQL Auth Proxy pour les connexions socket. |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres supplémentaires non secrets. Ne surchargez pas `CLICKHOUSE_*`, `KAFKA_HOSTS`, `OBJECT_STORAGE_*` — ceux-ci sont injectés automatiquement. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Comment le service est exposé. |
| `session_affinity` | `ClientIP` | Routage persistant (sticky routing). |
| `network_tags` | `["nfsserver"]` | Tags de nœud/pod ; `nfsserver` est requis pour la connectivité NFS (voir la note `enable_nfs` du Groupe 13). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les tags de ses machines. |

### Groupe 7 — Configuration du StatefulSet {#group-7--statefulset-configuration}

S'applique uniquement lorsque `workload_type = "StatefulSet"` ou `stateful_pvc_enabled = true` ;
PostHog lui-même n'a pas d'exigence de stockage persistant par pod (les données analytiques sont
résidentes dans ClickHouse, et non en local).

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe_config` / `startup_probe` | HTTP `/_readyz`, vérifications de dépendances approfondies | `failure_threshold` délibérément long (~25 min) pour couvrir les migrations Django du premier démarrage. |
| `health_check_config` / `liveness_probe` | HTTP `/_livez` | Sonde de vivacité légère — ne vérifie pas les dépendances en aval. |
| `uptime_check_config` | `{ enabled=false, path="/_livez" }` | Test de disponibilité Cloud Monitoring optionnel ; désactivé par défaut. |

### Groupe 11 — Jobs et tâches planifiées {#group-11--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laissez vide pour utiliser les jobs intégrés `db-init`, `postgres-migrate`, `clickhouse-migrate` et `create-admin`. Les jobs que vous ajoutez s'exécutent en parallèle de ceux-ci ; un job portant le même nom remplace le job intégré. |
| `additional_services` | `[]` | Services supplémentaires fournis par l'opérateur uniquement — le broker Redpanda intégré et le mécanisme de secours ClickHouse optionnel au sein du module sont injectés automatiquement et ne font PAS partie de cette liste. |

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Conservé `true` uniquement parce qu'il s'agit du mécanisme qui rend l'adresse IP du Redis hébergé conjointement disponible — PostHog n'a pas de dépendance de média sur le système de fichiers qui lui soit propre. |
| `nfs_mount_path` | `/mnt/nfs` | Sans effet pour PostHog. |

### Groupe 14 — Cloud Storage {#group-14--cloud-storage}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provisionner le bucket GCS utilisé par le client natif compatible S3 de PostHog (session replay, exports). |
| `storage_buckets` | `[{ name_suffix="storage" }]` | L'unique bucket vers lequel écrit le client interopérable S3 de PostHog. |
| `gcs_volumes` | `[]` | Non utilisé — PostHog ne possède pas de bibliothèque de médias sur le système de fichiers. |

### Group 15 — ClickHouse & Kafka {#group-15--clickhouse--kafka}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `clickhouse_database` | `posthog` | Nom de la base de données ClickHouse dans laquelle les événements sont lus/écrits. |
| `clickhouse_user` | `default` | Nom d'utilisateur ClickHouse. |
| `clickhouse_password_secret` | `""` | ID de secret Secret Manager contenant le mot de passe ClickHouse (par exemple depuis un `ClickHouse_GKE` déployé séparément). Laissez vide pour le mécanisme de secours intégré au module, qui obtient un mot de passe généré par déploiement dans Secret Manager. |
| `enable_inline_clickhouse` | `false` | ClickHouse à nœud unique sous forme de `additional_service` GKE. **Développement/test uniquement** — un nœud, données sur un volume persistant (`clickhouse_disk_size`). |
| `clickhouse_image_tag` | `26.9.5.2-posthog-c73aad4ad67d` | ClickHouse utilisé lorsque `enable_inline_clickhouse` est défini sur true : build propre de PostHog, testé avec la version par défaut de PostHog. L'ancienne valeur par défaut `26.6.1.1193` est remplacée par celle-ci. |
| `enable_inline_kafka` | `true` | Broker Redpanda à nœud unique sous forme de `additional_service` GKE — la valeur par défaut. |
| `kafka_image_tag` | `v25.1.9` | Tag d'image Redpanda. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES` (fixé à `POSTGRES_15` par `PostHog_Common`) | Métadonnées de l'application uniquement — les données analytiques résident dans ClickHouse. |
| `db_name` | `posthog_db` | Nom de la base de données. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `posthog_user` | Utilisateur de l'application. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionner Ingress pour les noms d'hôtes personnalisés + certificat géré. |
| `application_domains` | `[]` | Noms d'hôtes à servir. |
| `reserve_static_ip` | `true` | IP externe stable sur les redéploiements. |
| `site_url` | `""` | Injecté en tant que `SITE_URL` — utilisé pour construire des liens absolus (tableaux de bord, insights partagés, charges utiles de webhooks). Par défaut, l'URL prédite dans le cluster ; à définir une fois qu'un domaine personnalisé ou une IP statique est configuré. |

### Groupe 21 — Redis {#group-21--redis}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | **Obligatoire et validé — ne peut pas être désactivé.** Broker Celery, pub/sub du serveur de plugins, cache Django. |
| `redis_host` | `""` | Hôte Redis. Lorsqu'il est vide et que NFS est activé, l'IP du serveur NFS est utilisée. |
| `redis_port` | `6379` | Port Redis. |

Pour tout autre groupe (CI/CD, Backup & Maintenance, SQL personnalisé, IAP, Cloud Armor, VPC Service Controls), PostHog hérite du comportement standard [App_GKE](App_GKE.md) sans surcharges spécifiques à l'application.

---

### Groupe 17 — Sauvegarde et restauration {#group-17--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site dans lequel vous restaurez : les clés du site qui a effectué la sauvegarde. Voir ci-dessous. |

**Clés après une restauration.** Une partie de ce que cette application conserve dépend d'une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` la nomme) — `ENCRYPTION_SALT_KEYS` : les identifiants des intégrations, des sources de données et des destinations. Elle ne figure pas dans une sauvegarde. Chaque sauvegarde en note une empreinte, et une restauration dans un site doté d'une autre clé s'arrête avant de modifier quoi que ce soit et indique la marche à suivre : PostHog transmet une valeur qu'il ne peut pas lire et la stocke une seconde fois, ce que l'attribution ultérieure de la clé ne permet pas toujours de réparer. Conservez la valeur là où vous gardez des copies de vos sauvegardes (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { ENCRYPTION_SALT_KEYS = "..." }`. Une clé n'est créée que lors de la création du secret du site ; sur un site existant, le paramètre ne change rien. Détails : le guide App_GKE, section « Keys after a restore ».

Un site antérieur à ce paramètre se voit attribuer sa propre clé lors de sa prochaine mise à jour. Ce qu'il stockait auparavant reste lisible et est stocké sous la nouvelle clé lors de sa sauvegarde suivante. Si vous avez défini vous-même `ENCRYPTION_SALT_KEYS`, dans `environment_variables` ou `secret_environment_variables`, votre valeur est conservée et le module n'en définit aucune.

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel la charge de travail s'exécute. |
| `service_cluster_ip` | ClusterIP intra-cluster. |
| `service_external_ip` | IP externe du LoadBalancer (lorsqu'une IP statique est réservée). |
| `web_url` | URL de l'interface web de PostHog — desservie par le service principal lui-même (le conteneur co-localisé Django/gunicorn) et non par un frontend séparé. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` | Nom de la base de données de l'application (métadonnées de l'application uniquement). |
| `database_user` | Utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe de `admin@example.com`. |
| `database_host` / `database_port` | Point de terminaison de la base de données (127.0.0.1 via le proxy d'authentification) / port. |
| `storage_buckets` | Buckets Cloud Storage créés (stockage d'objets compatible S3). |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `initialization_jobs` | Noms des jobs d'installation (`db-init`, `postgres-migrate`, `clickhouse-migrate`, `create-admin`). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). `false` lors du premier apply d'un nouveau cluster intégré — relancez un apply pour terminer le déploiement. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `enable_redis` | `true` (ne peut pas être désactivé) | Critique | Le broker Celery, le pub/sub du serveur de plugins et le cache Django de PostHog nécessitent tous Redis ; le serveur refuse de démarrer sans lui. |
| `clickhouse_host` / `enable_inline_clickhouse` | l'un des deux doit résoudre | Critique | Sans point de terminaison ClickHouse accessible, l'ensemble du pipeline d'événements analytiques de PostHog ne peut pas fonctionner : pas d'événements, pas d'insights, pas de session replay. |
| `kafka_hosts` / `enable_inline_kafka` | l'un des deux doit résoudre (valeur par défaut : intégré) | Critique | Sans Kafka, les événements ingérés n'ont nulle part où être mis en file d'attente — le pipeline se bloque. |
| `max_instance_count` | `1` (validé, ne peut pas dépasser) | Critique | Le planificateur Celery beat co-localisé déclenche chaque tâche périodique une fois par réplica ; N réplicas signifient une exécution en double (multipliée par N) des jobs planifiés. |
| `enable_inline_clickhouse` | `false` pour la production | Critique | Le mode de repli intégré au module consiste en un nœud unique sans réplication — son volume persistant survit au redémarrage d'un pod, et la sauvegarde planifiée en détient un instantané (`disk-backups/clickhouse/`), mais il n'y a aucune redondance pour les données analytiques (événements, session replays, insights). |
| `enable_inline_kafka` | `true` acceptable pour la plupart, `false` + broker externe pour une mise en file d'attente durable | Élevé | Le Redpanda fourni groupé n'a pas de volume persistant — la reprogrammation d'un pod entraîne la perte des événements non consommés (ce qui est acceptable pour une ingestion retransmise, mais pas pour une file d'attente durable). |
| `redis_host` | hôte explicite, ou laisser `""` avec `enable_nfs=true` | Critique | Si aucun des deux n'est défini, `REDIS_HOST` est vide et PostHog échoue rapidement au démarrage avec une erreur claire. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `cpu_limit` / `memory_limit` | `4000m` / `8Gi` minimum | Élevé | En deçà, le premier démarrage de PostHog, intrinsèquement très lourd (Django enregistrant environ 80 sous-applications, plus le worker et le beat Celery co-localisés), s'est avéré déclencher des dépassements de délai de la sonde de démarrage (CPU) ou des arrêts par le mécanisme OOM kill (mémoire, confirmé à la fois pour 4Gi et 6Gi). |
| `clickhouse_image_tag` (mode de repli intégré) | Conservez la valeur par défaut sauf si vous modifiez également `application_version` | Élevé | Un ClickHouse plus ancien ou générique bloque les migrations de PostHog, entraînant l'échec d'un nouveau site ou d'une mise à jour. Il n'est pas possible de revenir à un ClickHouse plus ancien avec des données existantes. |
| Rotation de `SECRET_KEY` | ne jamais effectuer de rotation après le premier démarrage | Critique | Faire pivoter la clé de signature de Django invalide toutes les sessions actives. |
| `enable_iap` / `enable_cloud_armor` | activer pour la production | Moyen | L'interface web de PostHog serait autrement accessible publiquement. |
| `site_url` | à définir dès qu'un domaine personnalisé / une IP statique existe | Moyen | Si l'on conserve la valeur par défaut prédite au sein du cluster, les liens du tableau de bord, les insights partagés et les charges utiles de webhooks pointent vers une URL interne inaccessible une fois l'accès externe configuré. |
| `application_version` | `latest` (la version testée avec ce module) | Élevé | Un PostHog plus récent nécessite le `clickhouse_image_tag` correspondant lors de la même mise à jour. Ses migrations ne pouvant pas être annulées, effectuez d'abord une sauvegarde. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration d'application spécifique à PostHog est décrite dans **[PostHog_Common](PostHog_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : PostHog sur GKE Autopilot](../labs/PostHog_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [PostHog Common — Shared Application Configuration](PostHog_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [ClickHouse on GKE Autopilot](ClickHouse_GKE.md), [Plausible Analytics on GKE Autopilot](Plausible_GKE.md), [Metabase on GKE Autopilot](Metabase_GKE.md) dans la solution **Product Analytics**.
