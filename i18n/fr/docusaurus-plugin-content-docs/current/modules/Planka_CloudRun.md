---
title: "Planka sur Google Cloud Run"
description: "Documentation de référence pour déployer Planka sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Planka_CloudRun.md @ cd6b5825 sha256:0002604759f9 -->

# Planka sur Google Cloud Run {#planka-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Planka_CloudRun.png" alt="Planka on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Planka est une application de tableau kanban open-source auto-hébergée, semblable à Trello, dotée d'un backend Node.js (Sails.js) et d'un frontend React, utilisée pour la gestion de projets d'équipe et personnels — tableaux, listes, cartes, dates d'échéance, libellés et pièces jointes. Ce module déploie Planka sur **Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Planka et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité de service, passerelle entrante (ingress) et répartition de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Planka sur RAD, et comment cela se compare {#what-planka-costs-on-rad-and-how-that-compares}

**Exécuter Planka dans votre propre projet Google Cloud coûte environ 88,56 $ / mois en infrastructure, plus des frais de module uniques de 75 crédits RAD** (dimensionné à 2 vCPU / 4 Go sur une instance Cloud Run à mise à l'échelle à zéro). RAD facture les frais de module une seule fois, au moment du déploiement — jamais lors d'une mise à jour (Update) —, et les builds sont inclus dans le prix ; l'utilisation de Google Cloud proprement dite est facturée sur votre propre compte de facturation aux prix publics de Google. Sur un projet **géré par RAD**, les mêmes ressources sont facturées à l'heure en crédits au prix public majoré de la marge de RAD — environ 61 crédits/jour — et les frais de module sont réduits de 10 %, s'établissant à 67,50 crédits. Voir la section "Mettre en pause gratuitement" ci-dessous pour découvrir comment un déploiement de Planka géré par RAD peut être arrêté, sans coût de fonctionnement, jusqu'à ce que vous en ayez à nouveau besoin (ou consultez le [guide GKE](Planka_GKE.md) si vous avez besoin de Kubernetes).

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| Élément | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | 75 crédits (une fois) | 67,50 crédits (une fois) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | ~88,56 $/mois, facturé sur votre propre compte de facturation au tarif public de Google | ~61 crédits/jour, comptabilisés horairement au tarif public + la marge de RAD |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | US$/mois (prix catalogue Google, us-central1) |
|---|---|
| Cloud Run, 2x vCPU / 4 GiB (scaleToZero) | 31,53 |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 |
| Cloud NAT et réseau | 5 |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 |
| **Total** | **88,56 $** |

### Comment cela se compare {#how-it-compares}

- Nous n'avons pas pu vérifier un prix SaaS commercial actuel, directement comparable, pour ce projet open source exact, donc la comparaison honnête est un serveur autogéré nu : Hetzner CPX22 (2 vCPU/4 Go, ~24 $/mois), un Droplet DigitalOcean 2 vCPU/4 Go (~24 $/mois), ou un GCP Compute Engine e2-standard-2 (2 vCPU/8 Go, ~49 $/mois).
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

L'autre levier, pour un **propre projet** (ou un projet géré par RAD dont la fenêtre de restauration de 30 jours est expirée), est de supprimer purement et simplement Planka pour le redéployer plus tard. Un redéploiement refacture les frais de module (les builds sont inclus) — **75 crédits** au total pour ce module.

La suppression ne fait économiser de l'argent que si Planka serait resté inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son propre coût d'exécution — pour ce module, cela représente environ 3 jours d'inactivité ou plus, d'après son coût d'exécution mensuel de 88,56 $ mentionné ci-dessus. La plus grande partie de ce coût d'exécution provient généralement de la base de données et de toute machine virtuelle de fichiers/cache partagée, et celles-ci ne s'arrêtent que lorsque plus rien d'autre dans le projet ne les utilise ; par conséquent, supprimer cette application seule n'économise que sa propre part de calcul si autre chose partage le projet.

**Conservez d'abord les données :** les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par
  carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les propres frais de RAD et les estimations de crédits quotidiens ; [Resource Manager : supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restauration.

## 1. Vue d'ensemble {#1-overview}

Planka s'exécute sous la forme d'un conteneur Node.js unique sur Cloud Run v2, desservant à la fois son API et son interface React à partir d'un seul port. Le déploiement assemble un ensemble restreint et ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Service Node.js, 2 vCPU / 4 Go par défaut, passage à l'échelle à zéro |
| Base de données | Cloud SQL pour PostgreSQL 15 | Le constructeur de requêtes Knex de Planka ne prend en charge aucun autre moteur |
| Stockage d'objets | Cloud Storage | Un bucket `storage` est créé et monté à `/app/data` pour les pièces jointes, les avatars et les arrière-plans |
| Cache et file d'attente | aucun | Planka n'a pas de dépendance Redis ou de file d'attente — les mises à jour en temps réel passent par Socket.io en cours de processus |
| Secrets | Secret Manager | `SECRET_KEY` et `DEFAULT_ADMIN_PASSWORD` — deux secrets réels et fonctionnels — plus le mot de passe de la base de données |
| Trafic entrant | URL Cloud Run | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est le seul moteur pris en charge.** `Planka_Common` corrige `database_type = "POSTGRES_15"` — Knex ne dispose d'aucun autre backend pour Planka.
- **Un build personnalisé léger, et non l'image préconstruite.** Planka a besoin d'un point d'entrée cloud pour composer `DATABASE_URL` à partir des valeurs injectées par le module socle `DB_*` au moment de l'exécution (le mot de passe est une valeur Secret Manager, indisponible au moment du plan) et pour dériver `BASE_URL` à partir de l'URL du service, de sorte que `container_image_source = "custom"` compile `FROM
  ghcr.io/plankanban/planka:<version>` via Cloud Build.
- **`DATABASE_URL` est une chaîne de connexion avec autorité d'URL, mais le SSL est configuré via des variables d'environnement distinctes — et non via un paramètre de requête `?sslmode=`.** Contrairement à certaines applications Node/Postgres de ce catalogue (par exemple Logto), la propre documentation `.env.sample` de Planka indique que Knex n'analyse aucun paramètre de requête de la chaîne de connexion. Le mode TLS est contrôlé à la place par les variables d'environnement simples `PGSSLMODE` et `KNEX_REJECT_UNAUTHORIZED_SSL_CERTIFICATE`, que node-postgres lit nativement — consultez le [Guide commun](Planka_Common.md) pour tout ce qui concerne la logique de branchement des sockets, du loopback et des IP privées.
- **Deux secrets d'application réels et fonctionnels.** `SECRET_KEY` (signature des sessions/jetons, requis au démarrage) et `DEFAULT_ADMIN_PASSWORD` (initialise le compte administrateur par défaut lors du premier démarrage avec une base de données vide) sont tous deux réellement consommés par Planka (confirmé par son propre code source : `server/.env.sample`, `server/db/seeds/default.js`). Planka ne comporte **aucune invite forcée de réinitialisation du mot de passe** ; changez donc immédiatement le mot de passe initialisé après le premier déploiement.
- **Les pièces jointes persistent par défaut.** Le module monte le compartiment GCS `storage` sur le chemin `/app/data` de Planka, qui contient tous les types de téléversements (pièces jointes, avatars, arrière-plans, favicons). Les *données* des tableaux, cartes et listes se trouvent dans PostgreSQL.
- **Facturation basée sur les requêtes par défaut.** `cpu_always_allocated = false`, `min_instance_count = 0` — Les mises à jour en temps réel de Planka s'appuient sur Socket.io en interne au sein du processus traitant les requêtes. Les webhooks, notifications aux autres services et e-mails de notification sont envoyés après la réponse, depuis la mémoire. Tant qu'un utilisateur a un tableau ouvert, ils partent normalement immédiatement ; sinon, ils sont généralement retardés d'environ une minute au maximum (mesuré avec une autre application, Rallly). Ils ne peuvent être perdus que si le conteneur est arrêté avant d'avoir terminé. Si vous les voulez immédiatement, définissez `cpu_always_allocated = true`. Le site se met toujours en veille lorsqu'il est inactif, mais vous payez alors pour toute la durée pendant laquelle le conteneur est actif (pour la taille par défaut, environ 0,16 $ par heure au tarif public dans us-central1, en décembre 2026).
- **Pas de Redis.** Planka n'a aucune dépendance envers un cache ou une file d'attente ; `enable_redis` utilise par défaut `false`.
- **Pas de NFS.** `enable_nfs` utilise par défaut `false` — Planka n'a pas besoin de partage de système de fichiers POSIX ; le compartiment GCS monté automatiquement couvre le stockage des fichiers.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de services et de ressources sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — Le service Planka {#a-cloud-run--the-planka-service}

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  # Confirm the injected DB_HOST / DB_IP / BASE_URL on the running revision:
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence et la répartition
du trafic.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Planka stocke tous les tableaux, listes, cartes et données utilisateur dans une instance gérée Cloud SQL pour PostgreSQL 15. Lors du premier déploiement, un job d'initialisation crée la base de données de l'application et le rôle associé ; Planka exécute ensuite ses propres migrations Knex et son amorçage (seed) à chaque démarrage via la commande `start.sh` de l'image officielle.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

### C. Cloud Storage {#c-cloud-storage}

Un compartiment `storage` est provisionné automatiquement pour les pièces jointes des éléments, les avatars et les arrière-plans, et est monté via GCS FUSE sur `/app/data`, le chemin de base des téléversements de Planka (les pièces jointes, avatars, images d'arrière-plan et favicons y résident tous), avec `uid=1000`/`gid=1000` afin que l'utilisateur non root de l'application puisse écrire.

- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~planka"
  ```

### D. Secret Manager {#d-secret-manager}

Deux secrets d'application — `SECRET_KEY` et `DEFAULT_ADMIN_PASSWORD` — ainsi que le mot de passe de la base de données y sont stockés.

- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~planka"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

### E. Réseau et ingress {#e-networking--ingress}

Planka construit toutes les URL absolues (liens de pièces jointes, notifications par e-mail et URI de redirection OIDC optionnelle si le SSO est configuré) à partir de `BASE_URL`, que le point d'entrée cloud dérive de l'URL du service.

- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  ```

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Planka {#3-planka-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation exécute `db-init.sh` à l'aide de `postgres:15-alpine`, créant de manière idempotente le rôle et la base de données de l'application (aucun `CREATEROLE`/`CREATEDB` requis — les propres rôles de Planka sont des lignes de RBAC au niveau de l'application, et non des rôles Postgres).
- **Migrations de schémas et amorçage à chaque démarrage.** Le propre script `start.sh` de l'image officielle exécute `node db/init.js` (migrations + amorçage) avant de démarrer le serveur — de manière idempotente, de sorte qu'aucun job de migration séparé ne s'exécute au niveau de la plateforme.
- **Véritable identifiant d'amorçage administrateur — pas de réinitialisation forcée.** Planka initialise `admin@example.com` avec la valeur générée `DEFAULT_ADMIN_PASSWORD` lors du premier démarrage (avec une base de données vide). Contrairement aux applications qui forcent une réinitialisation du mot de passe à la première connexion, Planka ne le fait pas — connectez-vous et changez le mot de passe via l'interface de Planka rapidement après le déploiement.
- **`DATABASE_URL` composé par le point d'entrée cloud.** Étant donné que le mot de passe de la base de données n'est disponible que sous forme de valeur Secret Manager à l'exécution, le point d'entrée cloud construit `DATABASE_URL` au démarrage du conteneur plutôt qu'au moment du plan, en se ramifiant sur l'élément `DB_HOST` résolu (répertoire de sockets → IP privée ; bouclage → TCP en clair ; IP privée → chiffré, sans vérification de certificat). Consultez [Planka_Common](Planka_Common.md) pour tous les détails.
- **Chemin de santé.** Les sondes de démarrage et de vivacité sont configurées via les variables `startup_probe`/`liveness_probe`. Le propre point de contrôle de Planka `server/healthcheck.js` cible le **chemin racine `/`** sans authentification, et les variables `startup_probe`/`liveness_probe` de ce module ont désormais pour valeur par défaut correcte `path = "/"` pour correspondre.
- **Inspecter l'exécution du job :**
  ```bash
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Planka sont répertoriés ; tous les autres paramètres sont hérités de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `planka` | Nom de base des ressources. |
| `application_version` | `latest` | Release de Planka à exécuter, sous forme de tag exact de son image. `latest` désigne la release testée `2.3.1`, afin qu'un site ne change pas de lui-même. Pour passer à une release plus récente, effectuez une sauvegarde, définissez le tag exact de cette release et faites un apply. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `container_image_source` | `custom` | Planka a besoin du wrapper de point d'entrée cloud — conservez `custom`. |
| `container_port` | `1337` | Port par défaut natif de Planka — un port unique dessert l'API et le front-end. |
| `cpu_always_allocated` | `false` | Facturation basée sur les requêtes. Les webhooks et les notifications sont envoyés après la réponse, généralement avec un retard d'environ une minute ; définissez `true` si vous les voulez immédiatement. |
| `min_instance_count` / `max_instance_count` | `0` / `5` | Valeur par défaut de mise à l'échelle à zéro (scale-to-zero). |
| `memory_limit` | `4Gi` | Planka nécessite au moins 2Go pour un fonctionnement fiable. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `storage_buckets` | un bucket `storage` | Créé et monté automatiquement sur `/app/data`. |
| `gcs_volumes` | `[]` | Non nécessaire pour les téléchargements — le module monte déjà son bucket à `/app/data`. |
| `enable_nfs` | `false` | Non nécessaire — Planka n'a pas d'exigence de système de fichiers POSIX. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixe — Knex ne prend en charge aucun autre moteur. |
| `db_name` / `db_user` | `planka` / `planka` | Nom de la base de données PostgreSQL et nom d'utilisateur de l'application. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` / `liveness_probe` | HTTP `/`, délai de 60s | Fixé à la cible de santé réelle et non authentifiée de Planka (selon `server/healthcheck.js`), qui effectue simplement une requête GET sur `/` sans chemin et vérifie le code HTTP 200. |
| `startup_probe_config` / `health_check_config` | HTTP `/`, délai de 60s | Valeurs par défaut au niveau du socle ; remplacées par `startup_probe`/`liveness_probe` ci-dessus chaque fois que `application_config` en fournit une (c'est toujours le cas ici) — de fait inactives. |

### Groupe 21 — Redis {#group-21--redis}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Planka n'a pas de dépendance de cache/file d'attente. |

---

## 5. Sorties {#5-outputs}

| Sortie | Description |
|---|---|
| `service_name` / `service_url` | Nom du service Cloud Run et URL `run.app` par défaut. |
| `database_instance_name` / `database_name` / `database_user` / `database_host` / `database_port` | Détails de connexion Cloud SQL. |
| `storage_buckets` | Le bucket `storage` pour les pièces jointes. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (connectez-vous avec admin@example.com). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `container_image_source` | `custom` (par défaut) | Élevé | `"prebuilt"` déploie l'image officielle directement, en contournant le point d'entrée cloud — Planka démarre sans `DATABASE_URL` et ne peut pas atteindre la base de données. |
| `DEFAULT_ADMIN_PASSWORD` (secret généré) | Se connecter et le modifier immédiatement après le premier déploiement | **Critique** | Contrairement aux applications avec une invite de réinitialisation forcée du mot de passe, Planka ne force pas la réinitialisation — quiconque obtient le mot de passe initial (par exemple via l'accès à Secret Manager) peut se connecter en tant qu'administrateur indéfiniment jusqu'à ce qu'il soit modifié. |
| `DATABASE_URL` / Configuration SSL | Ne jamais modifier manuellement — contrôlé par le point d'entrée cloud via les variables d'environnement `PGSSLMODE`/`KNEX_REJECT_UNAUTHORIZED_SSL_CERTIFICATE`, et NON par un paramètre de requête `?sslmode=` | **Critique** | Planka dispose de deux chemins de connexion à la base de données indépendants dotés de mécanismes SSL différents, confirmés par le traçage de la chaîne de dépendance réelle (et non pas seulement par l'élément `.env.sample` de Planka) : (1) la CLI de migration (`server/db/knexfile.js`) lit `KNEX_REJECT_UNAUTHORIZED_SSL_CERTIFICATE` ; (2) l'ORM Sails du serveur en cours d'exécution (`sails-postgresql` → `machinepack-postgresql`) analyse `DATABASE_URL` avec l'élément hérité `url.parse()` de Node, qui **supprime silencieusement tous les paramètres de requête** y compris `?sslmode=` — de sorte qu'un paramètre sslmode intégré à l'URL n'a aucun effet pour le chemin d'exécution. En l'absence de configuration `ssl` explicite, l'élément brut `pg` se replie sur la *variable d'environnement* `PGSSLMODE`, où `require` signifie « chiffrer ET vérifier » (et non « chiffrer uniquement » comme le libpq classique) — seul `PGSSLMODE=no-verify` ignore la vérification du certificat. Le certificat auto-signé de Cloud SQL ne se trouvant pas dans le magasin de autorités de certification (CA) de Node, tout ce qui n'est pas `no-verify` échoue au démarrage avec l'erreur `UNABLE_TO_VERIFY_LEAF_SIGNATURE` et le hook Sails `orm` ne se charge jamais (confirmé en production : deux tentatives précédentes utilisant `?sslmode=no-verify` dans l'URL et `PGSSLMODE=require` ont toutes deux échoué de cette manière avant que la variable d'environnement correcte `PGSSLMODE=no-verify` ne soit identifiée). |
| `gcs_volumes` sur `/app/data` | Laisser vide | Moyen | Le module monte déjà son bucket `storage` sur `/app/data` ; un deuxième point de montage sur le même chemin entre en conflit. Sans ce montage, les fichiers téléchargés résideraient sur le système de fichiers éphémère de Cloud Run et ne survivraient pas au redémarrage d'une révision — les données textuelles des tableaux/cartes/listes ne sont pas affectées. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité de service, mise à l'échelle et concurrence, trafic entrant (ingress) et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_CloudRun](App_CloudRun.md)**. La configuration d'application spécifique à Planka partagée avec la variante GKE est décrite dans **[Planka_Common](Planka_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Planka sur Cloud Run](../labs/Planka_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Planka sur GKE Autopilot](Planka_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Planka Common — Configuration d'application partagée](Planka_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Plane sur Google Cloud Run](Plane_CloudRun.md), [Vikunja sur Google Cloud Run](Vikunja_CloudRun.md), [Kimai sur Google Cloud Run](Kimai_CloudRun.md) dans la solution **Project & Task Delivery**.
