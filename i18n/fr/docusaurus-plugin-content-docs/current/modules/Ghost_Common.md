---
title: "Ghost Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Ghost — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Ghost_Common.md @ 2ea88681 sha256:6b4ce6787046 -->

# Ghost Common — Configuration d'application partagée {#ghost-common--shared-application-configuration}

`Ghost_Common` est la **couche application partagée** pour Ghost. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à Ghost sur laquelle s'appuient [Ghost_GKE](Ghost_GKE.md) et [Ghost_CloudRun](Ghost_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais directement cette couche (elle ne possède aucune entrée d'interface de déploiement propre), mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut observées dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Ghost, consultez les guides de plateforme ([Ghost_GKE](Ghost_GKE.md), [Ghost_CloudRun](Ghost_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par Ghost_Common | Où cela apparaît |
|---|---|---|
| Image conteneur | Éingle l'image Ghost officielle et construit une variante personnalisée via un Dockerfile (`curl`, `ca-certificates`, `jq`, `netcat-openbsd`, `default-mysql-client`) | Sortie `container_image` du déploiement de la plateforme |
| Point d'entrée personnalisé | Installe un script de démarrage qui détecte l'URL du service, mappe les variables d'environnement de base de données du socle vers les paramètres `database__connection__*` de Ghost, injecte `database__client=mysql` et répare automatiquement un verrou de migration obsolète au premier démarrage | Comportement de l'application dans les guides de plateforme |
| Moteur de base de données | Fixe **Cloud SQL pour MySQL 8.0** comme le seul moteur pris en charge | § Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit le job `db-init` du premier déploiement qui crée la base de données avec le jeu de caractères `utf8mb4`, crée l'utilisateur et accorde les privilèges | Sortie `initialization_jobs` |
| Stockage objet | Déclare un bucket **Cloud Storage** (suffixe `content`) | Sortie `storage_buckets` |
| Tests de santé | Fournit le comportement par défaut pour le test de démarrage (`/`, délai initial de 90 s, 10 échecs) et de vivacité (`/`, délai de 60 s) | § Observabilité dans les guides de plateforme |
| Sonde de disponibilité (readiness) | HTTP `/`, délai initial de 30 s, période de 10 s, 3 échecs | Appliqué au conteneur en cours d'exécution |

---

## 2. Image conteneur et point d'entrée personnalisé {#2-container-image-and-custom-entrypoint}

`Ghost_Common` étend l'image Docker Hub officielle `ghost:<version>` avec un Dockerfile personnalisé qui installe `curl`, `ca-certificates`, `jq`, `netcat-openbsd` et `default-mysql-client` (ce dernier permet au point d'entrée de libérer un verrou de migration obsolète — voir l'étape 5 ci-dessous), puis ajoute un script de démarrage (`entrypoint.sh`) en tant que `/usr/local/bin/custom-entrypoint.sh`.

Le script de démarrage effectue ces actions à chaque démarrage du conteneur :

1. **Détection de l'URL du service.** Interroge l'API de métadonnées GCP (`/computeMetadata/v1/instance/service-accounts/default/token`, l'API Cloud Run et `K_SERVICE`) pour découvrir l'URL publique du service et l'exporte en tant que `url` et `admin__url` pour Ghost. Une variable d'environnement explicite `url` a la priorité ; sinon, le système utilise par défaut la valeur `CLOUDRUN_SERVICE_URL` injectée par le socle, puis `GKE_SERVICE_URL`, puis `http://localhost:2368` pour le développement local.
2. **Mappage des identifiants de base de données.** Mappe `DB_HOST` (ou `DB_IP` en repli), `DB_USER`, `DB_NAME`, `DB_PASSWORD` et `DB_PORT` (injectés par le socle) vers `database__connection__socketPath`, `database__connection__host`, `database__connection__user`, `database__connection__database`, `database__connection__password` et `database__connection__port` de Ghost. Lorsque `DB_HOST` commence par `/`, il est traité comme un socket Unix (le chemin du socket Cloud SQL Auth Proxy).
3. **Mappage SMTP.** Mappe `SMTP_HOST`/`SMTP_PORT`/`SMTP_USER`/`SMTP_PASSWORD`/`SMTP_SSL`/`EMAIL_FROM` vers les clés nconf de Ghost `mail__*` (Ghost ne lit que `mail__*` ; sans ce mappage, il se replie sur une distribution "Direct" non authentifiée sur le port 25, ce qui est bloqué par la sortie de Cloud Run/GKE, et même l'e-mail de connexion administrateur de Ghost 6 se bloque jusqu'à l'expiration de la requête).
4. **Validation de la configuration.** Avertit lorsque `database__client` n'est pas défini (Ghost se replierait sur SQLite) et vérifie la connectivité MySQL avant de démarrer Ghost.
5. **Auto-réparation du verrou de migration obsolète.** Étant donné que ce module exécute un seul réplica Ghost, toute ligne `migrations_lock` encore détenue plus de 120 secondes après le démarrage ne peut pas appartenir à une migration en cours d'exécution légitime — il s'agit d'un reste d'un pod tué au milieu d'une migration (apply interrompu, OOM, éviction de nœud). Le point d'entrée efface uniquement ces verrous obsolètes avant le démarrage de Ghost, évitant ainsi la boucle de redémarrage permanent (« Migration lock was never released ») qui nécessitait auparavant une intervention manuelle sur la base de données pour récupérer.
6. **Lancement de Ghost.** Délègue à `docker-entrypoint.sh "$@"` — la séquence de démarrage officielle de Ghost.

Pour explorer la configuration en cours d'exécution :

```bash
# Cloud Run — check what URL Ghost detected
gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 30 | grep -E "URL:|Starting Ghost"

# GKE — check the Ghost pod startup output
kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=50 | grep -E "URL:|Database|Starting"
```

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Ghost nécessite **MySQL 8.0** ; le moteur est fixé à `MYSQL_8_0` dans `Ghost_Common` et ne peut pas être changé en PostgreSQL. Lors du premier déploiement, un job unique `db-init` se connecte à Cloud SQL via le Auth Proxy et effectue de manière idempotente les actions suivantes :

1. Crée la base de données Ghost avec `CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci` (la valeur par défaut de MySQL 8.0, requise par Ghost 6.x).
2. Crée l'utilisateur de l'application.
3. Accorde tous les privilèges sur la base de données Ghost ainsi que `CREATE`, `ALTER`, `DROP`, `INDEX`, `REFERENCES` pour les migrations.
4. Envoie un signal d'arrêt `POST /quitquitquit` au conteneur secondaire (sidecar) Cloud SQL Proxy afin que le job Kubernetes se termine proprement.

Le job s'exécute à chaque apply (`execute_on_apply = true`) et est idempotent. Inspectez la base de données directement :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données et de l'utilisateur se trouvent dans les sorties du déploiement de la plateforme.

---

## 4. Paramètres principaux de l'application {#4-core-application-settings}

`Ghost_Common` établit l'environnement Ghost de référence afin que l'application s'initialise correctement au premier démarrage :

- **Client de base de données** — `database__client = "mysql"` est injecté via le point d'entrée. Sans cela, Ghost utilise silencieusement SQLite, même lorsque toutes les autres variables de connexion à la base de données sont présentes.
- **Migrations au démarrage** — Ghost exécute ses migrations de base de données automatiquement à chaque démarrage, de sorte que les mises à niveau de version appliquent les modifications de schéma sans étape manuelle.
- **Sensibilité à l'URL** — le point d'entrée découvre et exporte l'URL du service au démarrage afin que Ghost génère des liens absolus corrects dans les newsletters et la navigation de l'administration. C'est essentiel lors de l'utilisation de domaines personnalisés ou de l'URL dynamique `run.app` de Cloud Run.
- **Le propriétaire** — Ghost n'a pas de propriétaire sur un nouveau site, et quiconque a terminé sa configuration en premier en est devenu le propriétaire. Le job `ghost-first-owner` termine désormais la configuration avec `admin_email` et un mot de passe généré (Secret Manager) avant que le site ne soit public, et le site ne démarre pas tant qu'il n'a pas de propriétaire. Un site qui possède déjà un propriétaire n'est pas modifié, et le site en cours d'exécution ne reçoit jamais le mot de passe.
- **Code de connexion par e-mail** — désactivé par le point d'entrée lorsqu'aucun serveur de messagerie n'est configuré, car Ghost ne pourrait pas l'envoyer et la connexion échouerait ; réactivé dès que `SMTP_HOST` est défini.
- **Pré-remplissage SMTP** — le module d'application appelant pré-remplit `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SSL` et `EMAIL_FROM` en tant que variables d'environnement par défaut. Définissez de vraies valeurs SMTP avant d'inviter des membres — sans configuration SMTP fonctionnelle, Ghost ne peut pas envoyer de confirmations d'inscription, de réinitialisations de mot de passe ou de newsletters.

---

## 5. Comportement des sondes de santé {#5-health-probe-behaviour}

Les sondes par défaut ciblent le chemin racine de Ghost (`/`), qui ne renvoie un code HTTP 200 qu'une fois l'application entièrement initialisée, avec un délai de démarrage généreux pour permettre les migrations de base de données du premier démarrage et la compilation des thèmes.

- **Sonde de démarrage (startup)** — HTTP `/`, délai initial de 90 s, période de 10 s, seuil d'échec de 10. Cela donne à Ghost jusqu'à 90 + (10 × 10) = 190 secondes à compter du démarrage du conteneur avant qu'il ne soit tué comme étant non sain.
- **Sonde de vivacité (liveness)** — HTTP `/`, délai initial de 60 s, période de 30 s, seuil d'échec de 3.
- **Sonde de disponibilité (readiness)** — HTTP `/`, délai initial de 30 s, période de 10 s, seuil d'échec de 3.

GKE et Cloud Run utilisent tous deux des sondes HTTP sur `/`. Contrairement à Mautic (qui émet des redirections HTTP→HTTPS provoquant des échecs de sonde sur Cloud Run), Ghost sert son chemin racine directement en HTTP sur le port 2368 sans redirection, de sorte que les sondes HTTP fonctionnent sur les deux plateformes.

Ne réduisez pas `initial_delay_seconds` en dessous de 60 secondes. Au premier démarrage, Ghost doit se connecter à MySQL, exécuter toutes les migrations en attente et compiler les thèmes par défaut avant de pouvoir répondre aux requêtes HTTP. Tuer Ghost pendant cette fenêtre provoque une boucle de redémarrage.

---

## 6. Stockage objet {#6-object-storage}

Un bucket **Cloud Storage** dédié (suffixe de nom `content`, par ex. `gcs-ghost<tenant>-content`) est déclaré ici et provisionné par le socle, qui accorde également l'accès au compte de service de la charge de travail. Ce bucket est disponible pour le stockage de contenu via GCS Fuse ou un accès SDK direct. Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~ghost"
```

Combiné avec le volume Filestore (NFS) partagé, cela offre à Ghost un stockage de contenu durable qui est cohérent sur tous les réplicas.

---

Pour la configuration spécifique à Ghost et destinée à l'utilisateur (variables par groupe, sorties et méthodes d'exploration de chaque service depuis la Console et la CLI), consultez les guides de plateforme :
**[Ghost_GKE](Ghost_GKE.md)** et **[Ghost_CloudRun](Ghost_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Ghost sur Google Cloud Run](Ghost_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Ghost sur GKE Autopilot](Ghost_GKE.md) — cette configuration déployée sur GKE.
