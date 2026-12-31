---
title: "Open WebUI Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Open WebUI — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/OpenWebUI_Common.md @ 2ea88681 sha256:62796237e9d4 -->

# Open WebUI Common — Configuration d'application partagée {#open-webui-common--shared-application-configuration}

`OpenWebUI_Common` est la **couche application partagée** pour Open WebUI. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à Open WebUI sur laquelle s'appuient à la fois [OpenWebUI_GKE](OpenWebUI_GKE.md) et [OpenWebUI_CloudRun](OpenWebUI_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où cela importe. Les utilisateurs finaux ne configurent jamais directement cette couche — elle n'a pas ses propres entrées d'UI de déploiement — mais comprendre ce qu'elle fournit explique les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Open WebUI, consultez les guides de plateforme ([OpenWebUI_GKE](OpenWebUI_GKE.md), [OpenWebUI_CloudRun](OpenWebUI_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par OpenWebUI_Common | Où cela apparaît |
|---|---|---|
| Clé de session | Génère `WEBUI_SECRET_KEY` et la stocke dans **Secret Manager** | Injectée comme variable d'environnement secrète dans les deux variantes de plateforme |
| Premier mot de passe administrateur | Génère le premier mot de passe de `admin@example.com` et le stocke dans **Secret Manager** | Injecté en tant que `ADMIN_PASSWORD` ; sortie `admin_password_secret_id` |
| Image de conteneur | Éingle `ghcr.io/open-webui/open-webui` et l'enveloppe avec un entrypoint personnalisé | Sortie `container_image` du déploiement de plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme seul moteur pris en charge | § Database dans les guides de plateforme |
| Bootstrap de base de données | Définit le job `db-init` de premier déploiement qui crée la base de données et l'utilisateur | Sortie `initialization_jobs` |
| Stockage objet | Déclare le bucket de données **Cloud Storage** (`openwebui-data`) | Sortie `storage_buckets` |
| Paramètres principaux | Définit l'environnement Open WebUI de base : URL de backend IA, politique d'inscription des utilisateurs, commutateur d'authentification, refus de télémétrie | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit le comportement par défaut de la sonde de démarrage (startup) et de vivacité ciblant `/health` | § Observabilité dans les guides de plateforme |

---

## 2. Secrets dans Secret Manager {#2-secrets-in-secret-manager}

**Premier mot de passe administrateur.** Sur un nouvel Open WebUI, le premier compte devient l'administrateur. `OpenWebUI_Common` génère un mot de passe et le transmet au conteneur sous la forme de `ADMIN_PASSWORD` ; `entrypoint.sh` le transmet à Open WebUI en tant que `WEBUI_ADMIN_PASSWORD`, avec `WEBUI_ADMIN_EMAIL = admin@example.com`. Open WebUI crée ensuite le compte avant de répondre aux visiteurs et ferme l'inscription publique. Il ignore ces paramètres dès qu'il y a un utilisateur, de sorte que les comptes existants ne sont jamais modifiés. La sortie `admin_password_secret_id` nomme le secret ; les guides de plateforme le retournent sous la forme de `admin_password_secret`.

**Clé de session.**

La `WEBUI_SECRET_KEY` est générée automatiquement et stockée en tant que secret Secret Manager — elle n'est jamais définie en texte clair. Open WebUI l'utilise pour signer toutes les sessions utilisateur.

```bash
# List and read the secret (the name includes the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~secret-key"
gcloud secrets versions access latest --secret=<secret-key-secret> --project "$PROJECT"
```

**Important :** cette clé est immuable après la connexion du premier utilisateur. La modifier déconnecte immédiatement chaque utilisateur actif et invalide tous les jetons "Se souvenir de moi". Ne la faites pas pivoter sans coordonner une fenêtre de maintenance.

Le mot de passe de la base de données est généré et géré séparément par le socle ; son nom de secret est indiqué dans les sorties de déploiement de la plateforme (`database_password_secret`). Consultez [App_Common](App_Common.md) pour le modèle de secret partagé et de Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Open WebUI nécessite **PostgreSQL 15** ; le moteur est fixe et aucun autre type de base de données n'est pris en charge. Lors du premier déploiement, un job `db-init` unique exécute `postgres:15-alpine`, se connecte à Cloud SQL via le proxy d'authentification (Auth Proxy) et de manière idempotente :

1. crée la base de données Open WebUI (si elle est absente),
2. crée l'utilisateur de l'application avec le mot de passe généré,
3. accorde à l'utilisateur tous les privilèges sur cette base de données.

Le job peut être relancé en toute sécurité. Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
  --project "$PROJECT"
```

L'instance, la base de données et les noms d'utilisateurs se trouvent dans les sorties de déploiement de la plateforme.

---

## 4. Paramètres principaux de l'application {#4-core-application-settings}

`OpenWebUI_Common` établit l'environnement Open WebUI de base afin que l'application démarre correctement au premier lancement :

- **URL de backend IA** — `OLLAMA_BASE_URL` et `OPENAI_API_BASE_URL` sont définies à partir des variables du module appelant. Toutes deux sont vides par défaut (désactivées). Au moins une doit être définie pour que l'application dispose d'un backend IA fonctionnel.
- **Politique d'inscription des utilisateurs** — `DEFAULT_USER_ROLE`, `ENABLE_SIGNUP` et `WEBUI_AUTH` contrôlent qui peut s'inscrire et comment les nouveaux comptes sont activés (configurables dans le groupe 5 des modules de plateforme). Sur un nouveau site, l'inscription publique est fermée lorsque le premier administrateur est créé ; le propriétaire peut l'ouvrir dans le panneau d'administration.
- **Refus de télémétrie** — `SCARF_NO_ANALYTICS=true`, `DO_NOT_TRACK=true` et `ANONYMIZED_TELEMETRY=false` sont codés en dur, reflétant les valeurs par défaut de l'image officielle.
- **Répertoire de données** — `DATA_DIR=/app/backend/data` indique à Open WebUI où écrire ses fichiers de données de backend à l'intérieur du conteneur.
- **`WEBUI_URL`** — défini sur l'URL de service prédite afin qu'Open WebUI génère des liens absolus corrects et des URI de redirection OAuth.

---

## 5. Assemblage de `DATABASE_URL` et entrypoint personnalisé {#5-database_url-assembly-and-the-custom-entrypoint}

L'image officielle d'Open WebUI attend une variable d'environnement `DATABASE_URL`. Plutôt que de stocker le mot de passe de la base de données en texte clair, un wrapper `entrypoint.sh` personnalisé assemble `DATABASE_URL` au démarrage du conteneur à partir des variables d'environnement injectées par la plateforme `DB_HOST`, `DB_USER`, `DB_PASSWORD` et `DB_NAME`. Le mot de passe est encodé en URL dans le processus afin que les caractères spéciaux ne perturbent pas l'analyse de l'URL.

- Lorsque le proxy d'authentification Cloud SQL est activé, `DB_HOST` pointe vers le répertoire des sockets Unix (`/cloudsql`). L'entrypoint détecte cela et construit la forme de paramètre de requête `host=` appropriée pour psycopg2.
- Lors d'une connexion en TCP (PostgreSQL externe), `DB_HOST` est l'IP ou le nom d'hôte et une URL `postgresql://user:password@host/dbname` standard est assemblée.

Si `DATABASE_URL` est déjà défini, le wrapper le laisse tel quel et ignore complètement l'étape d'assemblage.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut ciblent l'point de terminaison natif `/health` d'Open WebUI en utilisant HTTP GET. L'point de terminaison renvoie HTTP 200 une fois que le processus de l'application et sa connexion à la base de données sont prêts.

- La sonde de démarrage (startup) autorise un délai initial de 30 secondes et jusqu'à 30 échecs (300 secondes au total) pour s'adapter aux migrations de base de données du premier démarrage — celles-ci peuvent prendre 30 à 60 secondes sur une instance PostgreSQL fraîche.
- La sonde de vivacité démarre après un délai initial de 60 secondes et autorise 3 échecs avant que le pod ne soit redémarré.
- GKE et Cloud Run utilisent tous deux des sondes HTTP sur `/health`. Contrairement à certaines applications PHP/Apache qui émettent des redirections HTTP→HTTPS, Open WebUI sert `/health` sur du HTTP simple sans redirection, de sorte que les sondes HTTP fonctionnent correctement sur les deux plateformes.

---

## 7. Stockage objet {#7-object-storage}

Un bucket **Cloud Storage** dédié (`openwebui-data`) est déclaré ici et provisionné par le socle, qui accorde également l'accès au compte de service de la charge de travail. Le répertoire de données de backend d'Open WebUI (`DATA_DIR`) pointe vers ce bucket lorsqu'un montage GCS Fuse est configuré. Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

Pour la configuration spécifique à Open WebUI et orientée utilisateur (variables par groupe, sorties et méthodes pour explorer chaque service depuis la console et la CLI), consultez les guides de plateforme : **[OpenWebUI_GKE](OpenWebUI_GKE.md)** et **[OpenWebUI_CloudRun](OpenWebUI_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Open WebUI sur Google Cloud Run](OpenWebUI_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Open WebUI sur GKE Autopilot](OpenWebUI_GKE.md) — cette configuration déployée sur GKE.
