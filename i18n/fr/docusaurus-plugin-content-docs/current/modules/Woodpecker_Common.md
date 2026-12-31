---
title: "Woodpecker Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module Woodpecker CI — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Woodpecker_Common.md @ 2ea88681 sha256:5e1f46d10862 -->

# Woodpecker Common — Configuration partagée de l'application {#woodpecker-common--shared-application-configuration}

`Woodpecker_Common` est la **couche application partagée** pour Woodpecker CI. Elle n'est
pas déployée seule ; elle fournit plutôt la configuration spécifique à
Woodpecker sur laquelle s'appuie [Woodpecker_GKE](Woodpecker_GKE.md). Les
utilisateurs finaux ne configurent jamais directement cette couche — elle
ne possède aucune entrée d'interface utilisateur de déploiement — mais
comprendre ce qu'elle fournit explique les valeurs par défaut visibles dans
la documentation de la plateforme.

**Exclusivement GKE, de manière permanente.** Le backend d'exécution de
Woodpecker (`WOODPECKER_BACKEND=kubernetes`) exécute chaque étape de pipeline dans son propre Pod
Kubernetes créé dynamiquement, ce qui nécessite un accès réel à l'API
Kubernetes au sein du cluster — Cloud Run ne dispose d'aucune API Kubernetes
à appeler et d'aucun privilège pour le mode docker-in-docker. Il n'y a pas de
`Woodpecker_CloudRun` et il n'y en aura pas ; c'est le même type architectural de lacune que
les autres modules **Common + GKE only** de ce catalogue (Kopia, RocketChat,
Immich, Temporal, Prowlarr, VictoriaMetrics, Plausible, LobeChat, Supabase).
`Woodpecker_Common` suit la même forme que chaque module Common de ce catalogue utilise
purement par cohérence, et non parce qu'une deuxième variante de plateforme
existe ou est planifiée.

Pour l'infrastructure qui provisionne et exécute réellement Woodpecker,
consultez le guide de la plateforme [Woodpecker_GKE](Woodpecker_GKE.md) et les
guides de socle ([App_GKE](App_GKE.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par Woodpecker_Common | Où cela apparaît |
|---|---|---|
| Image conteneur | Build personnalisé : l'image serveur officielle plus le binaire agent greffé, plus un shell statique `busybox:musl`, plus un point d'entrée cloud ; compilé via Cloud Build avec l'argument de build `WOODPECKER_VERSION` spécifique à l'application | Sortie `container_image` du déploiement de la plateforme |
| Résolution de version | `application_version = "latest"` se résout en interne vers un `v3.21.0` épinglé — Woodpecker ne publie aucun tag `latest` en amont | Tag d'image réellement déployé |
| Base de données | Fixe `database_type = "POSTGRES_15"` | §3 dans le guide de la plateforme |
| Bootstrap de base de données | Le job `db-init` du premier déploiement — rôle, base de données, privilèges. Aucun job de migration séparé : Woodpecker migre automatiquement son propre schéma au démarrage du serveur | Sortie `initialization_jobs` |
| Agent co-localisé | Le binaire de l'agent s'exécute en tant que processus en arrière-plan dans le même conteneur/pod que le serveur | §Application Behaviour dans le guide de la plateforme |
| Placeholders pour forges | Fusionne les valeurs Gitea/Forgejo factices dans `environment_variables` afin que le serveur puisse démarrer | §Application Behaviour dans le guide de la plateforme |
| Secrets | Génère `WOODPECKER_AGENT_SECRET` dans **Secret Manager** — l'identifiant gRPC interne partagé serveur ↔ agent co-localisé | Injecté automatiquement ; récupérable via Secret Manager |
| Tests de santé | Sondes de démarrage/vivacité par défaut ciblant HTTP `GET /healthz` (non authentifié, `204 No Content` confirmé) | §Observability dans le guide de la plateforme |
| Stockage objet | **Aucun** — `storage_buckets = []`. Woodpecker CI n'a aucune dépendance au stockage objet | Aucun bucket géré par le module |

---

## 2. WOODPECKER_AGENT_SECRET — le seul secret généré {#2-woodpecker_agent_secret--the-one-generated-secret}

Woodpecker ne fournit aucun identifiant intégré de quelque nature que ce
soit que cette couche doit initialiser. La seule chose qu'elle génère est le
secret partagé qui authentifie la connexion gRPC interne entre le serveur et
l'agent co-localisés — confirmé par rapport à la configuration de référence
docker-compose amont, les deux processus lisent exactement ce nom de
variable :

| Secret | Variable d'environnement | Contenu | Rotation |
|---|---|---|---|
| `secret-<prefix>-<app>-agent-secret` | `WOODPECKER_AGENT_SECRET` | Mot de passe aléatoire de 40 caractères, sans caractères spéciaux | Une valeur stable est requise — une rotation indépendante casserait la connexion de l'agent co-localisé au serveur à chaque redémarrage de pod ultérieur |

```bash
gcloud secrets list --project "$PROJECT" --filter="name~agent-secret"
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Il n'y a aucun autre secret au niveau de l'application généré par cette
couche. Le matériel de session / JWT propre à Woodpecker est géré entièrement
par le serveur lui-même sur sa base de données Cloud SQL.

---

## 3. Image conteneur : serveur + agent co-localisés {#3-container-image-co-located-server--agent}

Woodpecker livre le serveur et l'agent sous forme de **deux images distinctes**
— la référence `docker-compose.yml` en amont exécute deux conteneurs. Cette couche
construit UNE seule image personnalisée en greffant le binaire de l'agent sur
l'image du serveur :

```
ARG WOODPECKER_VERSION=v3.21.0
FROM woodpeckerci/woodpecker-agent:${WOODPECKER_VERSION} AS agent
FROM busybox:musl AS busybox
FROM woodpeckerci/woodpecker-server:${WOODPECKER_VERSION}

COPY --from=agent /bin/woodpecker-agent /bin/woodpecker-agent
COPY --from=busybox /bin/busybox /busybox/busybox
COPY entrypoint.sh /cloud-entrypoint.sh
RUN ["/busybox/busybox", "--install", "-s", "/busybox"]   # as root
ENV PATH="/busybox:$PATH"

ENTRYPOINT ["/busybox/busybox", "sh", "/cloud-entrypoint.sh"]
CMD ["/bin/woodpecker-server"]
```

**Pourquoi une co-localisation plutôt qu'un sidecar `additional_services` séparé.** Le
mécanisme générique de `additional_services` de GKE (utilisé ailleurs dans ce catalogue
pour des conteneurs sidecar véritablement indépendants) déploie un sidecar en
tant que Déploiement propre sous le ServiceAccount par défaut de l'espace de
noms — et **non** sous le propre ServiceAccount Kubernetes de l'application
principale. Le backend d'exécution Kubernetes de l'agent doit s'exécuter sous
la MÊME identité que celle à laquelle le RBAC `Role`/`RoleBinding` cloisonné de
`Woodpecker_GKE` accorde réellement les permissions de création/suppression
de Pod/PVC/Service/Secret — cette identité est le KSA de l'application
principale elle-même, uniquement accessible en exécutant l'agent à l'intérieur
du pod du Déploiement principal.

**Pourquoi le `busybox:musl` greffé, spécifiquement.** Confirmé via `docker
export` des
images réelles du serveur et de l'agent : tout le rootfs est simplement constitué
du binaire unique plus `/etc/passwd,group,hosts` — véritablement distroless, sans aucun
shell. Un point d'entrée de type script shell nécessite un shell statique
greffé. Le tag `busybox:stable` par défaut est **lié dynamiquement** et échoue
avec l'erreur "no such file or directory" dans ce rootfs démuni de libc ;
`busybox:musl` est véritablement statique (le même modèle de correction déjà établi
pour Loki/Headscale ailleurs dans ce catalogue). Copier le binaire brut
`busybox` ne suffit pas en soi — sa répartition d'applets multi-appels
(`sh`, `awk`, ...) ne fonctionne que lorsqu'il est invoqué sous
l'un de ces noms d'applet, de sorte que le build exécute également `busybox --install -s /busybox`
(en tant que root, avant que l'image ne bascule vers son `USER woodpecker`
non-root) pour créer les liens symboliques que `entrypoint.sh` appelle réellement.

**Aucun tag `:latest` n'existe en amont, par conception.** Confirmé en direct
: `docker run
woodpeckerci/woodpecker-server:latest` affiche simplement un avis sur le schéma de tags et se termine
— une mesure délibérée anti-mise à niveau majeure accidentelle, et non un bug.
L'argument de build `WOODPECKER_VERSION` du Dockerfile n'est délibérément **pas** le
générique `APP_VERSION` que le socle injecte dans l'argument de build `build_args`
de chaque build personnalisé (lequel l'emporte lors de la fusion et forcerait le
tag vers un `latest` inexistant) — l'élément `local.resolved_version` de `Woodpecker_Common/main.tf`
mappe `application_version = "latest"` vers un `v3.21.0` épinglé avant qu'il n'atteigne
le build.

`entrypoint.sh` démarre l'agent en tant que processus en arrière-plan, puis lance
`exec` du serveur au premier plan afin qu'il reste le PID 1 pour la gestion
des signaux :

```sh
if [ "${1:-}" = "/bin/woodpecker-server" ] || [ "${1:-}" = "woodpecker-server" ]; then
  /bin/woodpecker-agent &
  AGENT_PID=$!
  trap 'kill "$AGENT_PID" 2>/dev/null || true' TERM INT
fi
exec "$@"
```

---

## 4. Bootstrap de base de données — un job, aucune migration séparée {#4-database-bootstrap--one-job-no-separate-migration}

Woodpecker nécessite PostgreSQL ; cette couche fixe `database_type =
"POSTGRES_15"`. Lors du premier
déploiement, un job unique (`db-init`, `postgres:15-alpine`, délai d'attente de 600 s,
3 essais) crée de manière idempotente le rôle et la base de données de
l'application, accorde les privilèges sur la base de données et le schéma
`public`, et pré-crée l'extension `uuid-ossp`.

**Aucun job de migration séparé ne s'exécute.** Confirmé en direct : le serveur
de Woodpecker migre automatiquement son propre schéma au démarrage —
"Initializing Schema" apparaît automatiquement dans les journaux (logs) la
première fois qu'il démarre sur une base de données vide. Cela diffère de
certaines autres applications de ce catalogue (par ex. Saleor/Payload) qui
nécessitent un job de migration dédié pour s'exécuter avant que le processus
serveur ne puisse démarrer avec succès.

---

## 5. Configuration de forge — requise ne serait-ce que pour démarrer {#5-forge-configuration--required-just-to-boot}

Le serveur de Woodpecker **exige impérativement qu'au moins une forge Git
soit configurée pour pouvoir démarrer**. Confirmé en direct : l'omission de
la configuration de forge produit une **sortie fatale** ("forge not configured")
et non une page vide dégradée — contrairement à d'autres applications de ce
catalogue (par ex. Outline) qui démarrent correctement sans aucun fournisseur
d'authentification configuré et affichent simplement une page de connexion vide.

`Woodpecker_Common` fusionne les valeurs Gitea/Forgejo factices dans `environment_variables` afin
que le module se déploie proprement sans configuration supplémentaire :

| Variable d'environnement | Source | Objectif |
|---|---|---|
| `WOODPECKER_GITEA` | `"true"` fixe | Active le pilote de forge Gitea/Forgejo |
| `WOODPECKER_GITEA_URL` | `var.forge_url` (par défaut `http://forgejo.example.internal`) | URL de base de l'instance Gitea/Forgejo |
| `WOODPECKER_GITEA_CLIENT` | `var.forge_client_id` (par défaut `placeholder-client-id`) | ID client de l'application OAuth |
| `WOODPECKER_GITEA_SECRET` | `var.forge_client_secret` (par défaut `placeholder-client-secret`) | Secret client de l'application OAuth |
| `WOODPECKER_ADMIN` | `var.admin_username` (par défaut `admin`) | Nom(s) d'utilisateur de forge disposant des droits d'administrateur Woodpecker à la première connexion |

Ce sont des **variables d'environnement en clair, et non adossées à Secret
Manager** — le même modèle de configuration différée déjà établi pour les
placeholders OIDC d'Outline de ce catalogue. Un opérateur doit pointer `forge_url`
vers une véritable instance Gitea/Forgejo (le propre module `Forgejo_GKE` de ce
catalogue fonctionne) et y enregistrer une véritable application OAuth après le
déploiement. Tant que cela n'est pas fait, le serveur s'exécute correctement
mais les déclencheurs de pipelines et la connexion par forge ne fonctionnent pas.

---

## 6. Backend d'exécution Kubernetes {#6-kubernetes-execution-backend}

```
WOODPECKER_BACKEND               = "kubernetes"
WOODPECKER_BACKEND_K8S_NAMESPACE = <the pod's own app-scoped namespace>
```

Le backend Kubernetes est la seule option viable dans un pod GKE — confirmé en
direct : le backend "auto-detect" par défaut de l'agent échoue systématiquement
sans définir explicitement de backend, puisqu'il n'y a pas de `docker.sock` et aucun
privilège pour le mode docker-in-docker. Les pods de pipeline s'exécutent dans
le **même espace de noms** que l'agent. L'élément `Woodpecker_Common` lui-même ne reçoit
que le `resource_prefix` délimité par locataire en tant qu'entrée ; l'élément `woodpecker.tf` de
`Woodpecker_GKE` remplace `WOODPECKER_BACKEND_K8S_NAMESPACE` par l'espace de noms réel délimité par
l'application du pod avant que la configuration n'atteigne le socle,
correspondant à l'espace de noms dans lequel le RBAC `Role` qu'il provisionne
accorde réellement les permissions. Les ressources RBAC `Role` et `RoleBinding`
elles-mêmes résident dans `Woodpecker_GKE`, et non ici — elles nécessitent leur propre
configuration `provider "kubernetes" {}` (`Woodpecker_GKE/provider-auth.tf`) qu'un module Common n'a aucun
moyen de fournir, puisque le fournisseur Kubernetes interne de `App_GKE`
est privé à ce module. Consultez [Woodpecker_GKE §3](Woodpecker_GKE.md#3-woodpecker-application-behaviour)
pour l'article complet sur le RBAC, y compris l'ensemble exact des règles (provenant
de la propre charte Helm officielle de Woodpecker, et non deviné) et la subtilité
de nommage entre locataire (tenant) et application qui détermine le sujet
`RoleBinding`.

---

## 7. Comportement des sondes de santé {#7-health-probe-behaviour}

Les sondes de démarrage et de vivacité émettent toutes deux une **requête HTTP GET
`/healthz`**, confirmée en direct pour retourner `204 No Content`, sans authentification :

- **Sonde de démarrage (startup probe)** — `initial_delay = 30s`, `timeout = 10s`, `period =
  10s`, `failure_threshold = 30`.
- **Sonde de vivacité (liveness probe)** — `initial_delay = 30s`, `timeout = 10s`, `period =
  30s`, `failure_threshold = 3`.

---

## 8. Ports {#8-ports}

- **`8000`** — HTTP. Le port d'écoute réel du serveur Woodpecker, confirmé via
  `docker inspect` de l'image étiquetée `v3` réelle. C'est ce que ciblent
  `container_port` et le Service Kubernetes.
- **`9000`** — gRPC. La connexion interne de l'agent au serveur co-localisé,
  authentifiée avec `WOODPECKER_AGENT_SECRET`. Jamais exposé via le Service Kubernetes — les
  deux processus partagent l'espace de noms réseau d'un même pod.

---

Pour la configuration spécifique à Woodpecker et destinée à l'utilisateur (variables
par groupe, sorties et méthode d'exploration de chaque service depuis la console et
la CLI), consultez le guide de la plateforme : **[Woodpecker_GKE](Woodpecker_GKE.md)**.
Il n'y a pas de `Woodpecker_CloudRun` — consultez la note en haut de ce guide pour comprendre
pourquoi le backend d'exécution Kubernetes rend cela définitivement impossible.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Woodpecker CI sur GKE Autopilot](Woodpecker_GKE.md) — cette configuration déployée sur GKE.
