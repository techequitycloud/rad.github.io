---
title: "Stalwart Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module Stalwart — paramètres de la couche application consommés par le déploiement GKE Autopilot."
---

<!-- translated-from: docs/modules/Stalwart_Common.md @ 2ea88681 sha256:ddd8151b2b8e -->

# Stalwart Common — Configuration partagée de l'application {#stalwart-common--shared-application-configuration}

`Stalwart_Common` est la **couche application partagée** pour Stalwart Mail Server. Elle n'est pas déployée seule ; elle fournit à la place la configuration spécifique à Stalwart sur laquelle s'appuie [Stalwart_GKE](Stalwart_GKE.md). Il n'existe pas de variante Cloud Run (voir la section [§6](#6-why-gke-only)). Les utilisateurs finaux ne configurent jamais directement cette couche — elle ne possède aucune saisie d'IU de déploiement propre —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut visibles dans le guide de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Stalwart, consultez le guide de la plateforme ([Stalwart_GKE](Stalwart_GKE.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Stalwart_Common | Où cela apparaît |
|---|---|---|
| Secrets applicatifs | L'administrateur, sauf si vous mappez votre propre `STALWART_RECOVERY_ADMIN`. Les identifiants de base de données sont générés par le socle | Sortie `secret_ids` |
| Image de conteneur | Enrobe l'image officielle `stalwartlabs/stalwart` (tag par défaut `v0.16.26`) avec un point d'entrée qui génère `config.json` ; build via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | **Cloud SQL for MySQL 8.0** (`database_type = "MYSQL_8_0"`), joint via l'IP privée sans Auth Proxy (`enable_cloudsql_volume = false`) | §Database dans le guide de la plateforme |
| Amorçage de la base de données | **Aucun job.** L'étape `db-create` du socle crée la base de données et l'utilisateur ; Stalwart crée son propre schéma à la première connexion | `initialization_jobs` est vide sauf si vous fournissez des jobs |
| Stockage objet | Ne déclare **aucun** bucket | Sortie `storage_buckets` (vide) |
| Paramètres principaux | `container_port = 443` ; `STALWART_PUBLIC_URL` (vide) et `STALWART_DATASTORE_TYPE` (`MySql`) | Comportement de l'application dans le guide de la plateforme |
| Contrôles de santé | Transmet les sondes qui lui sont confiées (le module de plateforme fournit des sondes TCP sur le port 443) | §Observability dans le guide de la plateforme |

---

## 2. Le modèle de configuration de Stalwart {#2-stalwarts-configuration-model}

Stalwart divise sa configuration en deux :

- **`/etc/stalwart/config.json`** contient *uniquement* l'objet **DataStore** — le fichier *est* cet objet, identifié par un discriminateur `@type` (`MySql`, `PostgreSql` et d'autres variantes que ce module n'utilise pas). Il n'est pas inclus dans l'image.
- **Tout le reste** — domaines, écouteurs, TLS, annuaire d'authentification — réside dans la base de données et est géré via l'API de Stalwart avec `stalwart-cli`.

Le paramètre `CMD` de l'image est `--config /etc/stalwart/config.json`. Étant donné que `App_GKE` ne permet pas de monter un ConfigMap dans le conteneur de l'application, Terraform ne peut pas y projeter le fichier. Cette couche crée donc une image wrapper légère qui le **génère** au démarrage du conteneur.

---

## 3. Image de conteneur et point d'entrée {#3-container-image-and-entrypoint}

Le Dockerfile est `FROM stalwartlabs/stalwart:${STALWART_VERSION}`. L'argument de build est spécifique à l'application (le paramètre générique `APP_VERSION` injecté par le socle n'est pas utilisé) ; le tag par défaut est `v0.16.26`, et c'est la valeur `application_version` du module de plateforme qui prend effet. Le Dockerfile passe en root uniquement pour copier le point d'entrée, revient à l'utilisateur non privilégié `stalwart` de l'image (uid 2000, propriétaire de `/etc/stalwart` et `/var/lib/stalwart`), définit le nouveau `ENTRYPOINT` et **rétablit `CMD ["--config", "/etc/stalwart/config.json"]`** — Docker réinitialise un paramètre `CMD` hérité chaque fois qu'un Dockerfile définit `ENTRYPOINT`, et un Stalwart démarré sans son argument de configuration ouvre le port 8080 en mode amorçage.

`scripts/entrypoint.sh` (POSIX `sh`, bash brut `set -e`) effectue ensuite les opérations suivantes :

1. **Refuse de démarrer sans les paramètres de base de données.** `DB_IP`, `DB_NAME`, `DB_USER` et `DB_PASSWORD` doivent tous être renseignés ; sinon, il s'arrête en affichant un message `FATAL`. Démarrer sans fichier de configuration ne provoquerait pas d'échec — cela ouvrirait le port 8080 et semblerait sain pour la propre sonde `HEALTHCHECK` de l'image.
2. **Crée `/var/log/stalwart`** par précaution. Le binaire y fait référence mais l'image ne le crée jamais ; les journaux restent sur la sortie standard (stdout), où Cloud Logging les collecte.
3. **Sélectionne le type de DataStore** depuis `STALWART_DATASTORE_TYPE` — `MySql` (port par défaut 3306) ou `PostgreSql` (5432) — et s'arrête sur toute autre valeur.
4. **Écrit `config.json`** (`umask 077`), par exemple :

   ```json
   {
     "@type": "MySql",
     "host": "10.x.x.x",
     "port": 3306,
     "database": "<database>",
     "authUsername": "<user>",
     "authSecret": { "@type": "EnvironmentVariable", "variableName": "DB_PASSWORD" },
     "useTls": false,
     "allowInvalidCerts": false
   }
   ```

   `host` est `DB_IP`, l'IP privée brute Cloud SQL (`DB_HOST` n'est pas utilisable : son format de répertoire de sockets n'est pas un hôte TCP). `port` vaut `DB_PORT` lorsqu'il est défini. `useTls` et `allowInvalidCerts` proviennent de `STALWART_DB_USE_TLS` et `STALWART_DB_ALLOW_INVALID_CERTS`, tous deux ayant pour valeur par défaut `false`. **Aucun identifiant n'est écrit dans le fichier** — `authSecret` nomme la variable d'environnement `DB_PASSWORD`, que Stalwart lit à l'exécution.
   
5. **Consigne ses actions** — la cible du DataStore, si `STALWART_RECOVERY_ADMIN` est défini, et un rappel indiquant que le port 443 (et non 8080) est l'écouteur attendu — puis exécute un `exec` de `/usr/local/bin/stalwart` avec les arguments de l'image.

Le fichier est réécrit à chaque démarrage. `/etc/stalwart` n'est délibérément pas persisté : le fichier est entièrement dérivé des variables de la plateforme, et une copie persistée ne pourrait que diverger de la base de données réellement provisionnée.

---

## 4. Moteur de base de données {#4-database-engine}

`STALWART_DATASTORE_TYPE` est dérivé de la propriété `database_type` de cette couche : toute variante MySQL (`MYSQL`, `MYSQL_5_6`, `MYSQL_5_7`, `MYSQL_8_0`, `MYSQL_8_4`) produit `MySql` ; tout le reste produit `PostgreSql`. La valeur par défaut — et, étant donné que le wrapper GKE ne transmet pas sa propre propriété `database_type`, la valeur toujours active — est **`MYSQL_8_0`**, le moteur avec lequel le module a été déployé et vérifié (Stalwart a créé 27 tables à la première connexion).

`enable_cloudsql_volume` est fixé à `false` : le DataStore accepte un hôte TCP standard, de sorte qu'un sidecar Auth Proxy ne serait jamais sollicité — et dans le cas d'un job, un processus qui ne s'arrête jamais bloquerait `db-create` jusqu'à son échéance.

Aucun job d'initialisation n'est défini. Fournir `initialization_jobs` permet d'ajouter vos propres jobs ; aucun n'est nécessaire pour Stalwart lui-même.

---

## 5. Accès administrateur, secrets et réplicas {#5-administrator-access-secrets-and-replicas}

- **Administrateur.** Cette couche crée `admin` avec un mot de passe aléatoire, stocke `username:password` dans Secret Manager et le transmet en tant que `STALWART_RECOVERY_ADMIN`. Elle n'en crée aucun si vous mappez le vôtre. Stalwart lui-même n'affiche aucun mot de passe dans cette configuration. Les entrées `admin_username` et `admin_email` de cette couche sont purement informatives.
- **Secrets.** L'administrateur est le seul secret que cette couche crée ; elle active l'API Secret Manager.
- **URL publique.** `STALWART_PUBLIC_URL` est l'URL de base que Stalwart publie pour la découverte OAuth, OIDC et JMAP. Lorsqu'elle est vide, le script de démarrage utilise la propre adresse `https` du site. Définissez-la dès que vous disposez d'un domaine, car les clients sont redirigés vers cette adresse.
- **Page d'administration.** Stalwart 0.16 télécharge la page située derrière `/admin` à partir de la dernière version des créateurs, qui correspond à une page pour Stalwart 1.x depuis le 26/10/2026 et refuse chaque connexion (« Sign-in is not configured »). À chaque démarrage, le script de démarrage remplace cette adresse par la dernière page pour la version 0.16 (v1.0.11). Une adresse que vous avez choisie vous-même est conservée.
- **Réplica unique.** L'exécution de plusieurs réplicas de Stalwart nécessite son coordinateur, qui requiert Redis. La connexion Redis de Stalwart étant une URL (`redis://user:pass@host:port`), une chaîne AUTH Memorystore devrait y être encodée en pourcentage ; le module ne le fait pas et est conçu pour exécuter un seul réplica. (Cette couche transmet `max_instance_count` tel quel, de sorte que la valeur du module de plateforme s'applique.)

---

## 6. Pourquoi uniquement GKE {#6-why-gke-only}

- **Protocole.** SMTP, IMAP, POP3 et ManageSieve sont des protocoles textuels (ligne par ligne) ; Cloud Run transfère uniquement HTTP/gRPC.
- **Le contrat `$PORT` est inversé.** Stalwart fonctionne normalement sur le port **443**. Le port **8080** ne s'ouvre que dans deux états anormaux : « No configuration file was found. Port 8080 is open for initial setup » et « Startup failed. Port 8080 is open for troubleshooting and recovery ». Un conteneur Cloud Run satisferait `$PORT=8080` précisément lorsqu'il ne serait pas configuré ou qu'il aurait planté.

---

## 7. Comportement des sondes de santé {#7-health-probe-behaviour}

Le paramètre `HEALTHCHECK` de l'image est `curl -fsSk https://127.0.0.1:443/healthz/live || curl -fsS http://127.0.0.1:8080/healthz/live`, de sorte qu'il indique qu'un serveur bloqué sur le port 8080 est sain. Cette couche définit `container_port =
443`, et le module de plateforme fournit des sondes **TCP** sur ce port :

- Un serveur qui **a échoué à démarrer** n'écoute que sur le port 8080, de sorte que la vérification TCP sur le port 443 échoue — comme prévu.
- Un serveur qui a démarré avec son DataStore connecté mais **sans configuration de serveur** écoute également sur le port 443 (les ports 443 et 8080 ont tous deux répondu 200 lors du déploiement vérifié), de sorte que la sonde réussit. L'indice est que le port 8080 est toujours ouvert, ce qu'aucune sonde Kubernetes ne peut exprimer ; vérifiez-le manuellement (consultez le guide de la plateforme).

Une sonde HTTP n'est pas une option : la sonde HTTP de `App_GKE` ne possède pas de champ `scheme` et ne peut pas vérifier un port HTTPS. Ne redirigez jamais une sonde en échec vers le port 8080.

---

## 8. Ce qui n'est pas câblé {#8-what-is-not-wired}

**Domaines, écouteurs et TLS.** Le parcours déclaratif du fournisseur consiste à : écrire `config.json`, démarrer avec `STALWART_RECOVERY_MODE=1` et `STALWART_RECOVERY_ADMIN`, exécuter `stalwart-cli apply` avec un plan JSON, puis redémarrer sans les variables de récupération. `stalwart-cli` est un binaire distinct publié sous forme de sa propre image (`ghcr.io/stalwartlabs/cli`), de sorte que cette étape constituerait un job d'initialisation utilisant cette image. Elle n'est pas câblée, car chaque valeur d'un tel plan concerne un véritable domaine de messagerie. En attendant son application, le serveur fonctionne avec son DataStore configuré et ses valeurs par défaut pour tout le reste.

**Envoi de mails.** Google Cloud bloque le trafic TCP sortant 25 depuis chaque VM et pod, rendant la livraison MX directe impossible ; les e-mails sortants nécessitent un smart host sur le port 587. Le trafic entrant sur le port 25 n'est pas affecté. Un déploiement de production nécessite également un domaine avec des enregistrements MX, un DNS direct et inversé, ainsi que SPF/DKIM/DMARC.

---

Pour la configuration spécifique à Stalwart et orientée utilisateur (variables par groupe, correspondance des ports, sorties et guide d'exploration de chaque service depuis la Console et la CLI), consultez le guide de la plateforme : **[Stalwart_GKE](Stalwart_GKE.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Stalwart sur GKE Autopilot](Stalwart_GKE.md) — cette configuration déployée sur GKE.
