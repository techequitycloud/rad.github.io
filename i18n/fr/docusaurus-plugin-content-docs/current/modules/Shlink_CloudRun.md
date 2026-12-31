---
title: "Shlink sur Google Cloud Run"
description: "Référence de configuration pour déployer Shlink sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Shlink_CloudRun.md @ 2ea88681 sha256:e51d6c777a74 -->

# Shlink sur Google Cloud Run {#shlink-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Shlink_CloudRun.png" alt="Shlink sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Shlink est un réducteur d'URL open source auto-hébergé doté d'analyses de visites détaillées, de la génération de codes QR et d'une API REST complète. Ce module déploie Shlink sur **Cloud Run v2** par-dessus le socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Shlink et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité du service, trafic entrant (ingress) et répartition de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide du module socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Shlink sur RAD et comment cela se compare {#what-shlink-costs-on-rad-and-how-that-compares}

**Exécuter Shlink dans votre propre projet GCP coûte environ 67,80 $/mois en frais Google Cloud ; les frais de module de RAD consistent en un paiement unique de 75 crédits (ou 67,5 crédits dans un projet géré par RAD), couvrant la configuration et le support — et non la facture cloud courante, que Google vous facture directement dans votre propre projet ou que RAD facture au prorata horaire en crédits dans un projet géré par RAD.**
Ou consultez le guide GKE pour l'autre cible de déploiement ; dans tous les cas, si vous déployez dans un projet géré par RAD, vous pouvez tout mettre en pause gratuitement lorsque vous ne l'utilisez pas — voir la section [Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | 75 crédits, une seule fois | 67,5 crédits, une seule fois (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build à la création, 5 mises à jour par mois (mois civil UTC) gratuites puis 2 crédits chacune, rien en cas de suppression ou de build échoué (jusqu'à 10 builds échoués par jour, heure UTC). Les sessions de lab et les projets clients font exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût d'exécution Google Cloud | ~67,80 $/mois, facturé sur votre propre compte de facturation au tarif public de Google | ~61 crédits/jour, comptabilisés par heure par RAD au tarif public majoré d'une marge |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit leur montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première qui réussit ; jamais pour une session de lab ou un projet client).

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | US$/mois (tarif public Google, us-central1) |
|---|---|
| Cloud Run, 1x vCPU / 0,5 Go (scaleToZero) | 10,78 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, SSD de 10 Go | 51,02 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ |
| **Total** | **67,80 $** |

### Comment cela se compare {#how-it-compares}

- L'empreinte propre de Shlink ici (1x vCPU / 0,5 Go) est inférieure à cette classe de référence, de sorte qu'un palier de VPS encore moins cher ferait tout aussi bien l'affaire, mais dimensionné à la plus petite classe communément citée pour la comparaison : un Hetzner CPX22 (2 vCPU/4 Go) coûte environ **24 $/mois**, un droplet DigitalOcean 2 vCPU/4 Go coûte également **24 $/mois**, et un e2-standard-2 de GCP Compute Engine (2 vCPU/8 Go) coûte environ **49 $/mois** — auxquels s'ajoute le temps passé par l'administrateur pour les sauvegardes, les correctifs de sécurité et les mises à niveau, que le Cloud SQL géré, Secret Manager et la surveillance de RAD prennent en charge pour vous —, mais le prix de RAD ne vise jamais à concurrencer un VPS, seulement à remplacer le temps d'administration dont un VPS a toujours besoin.
- Un réducteur d'URL répond continuellement à de simples redirections, mais à bas coût — la base de données constitue le principal coût fixe ici, et non le service de réduction lui-même.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

**C'est le point fort d'un projet géré par RAD.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet — en activant la suppression différée (soft delete) récupérable de 30 jours propre à Google. Contrairement à la suppression d'un seul module, cela ne détruit pas Cloud SQL, une machine virtuelle ou la ressource de calcul une par une : tout le projet s'arrête simplement, et plus rien n'est facturé pendant son immobilisation puisque la facturation est déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après leur restauration ; on ne peut donc pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application, et de les avoir stockées en dehors du projet. En cas d'échec de la restauration ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, réalisable dans un délai de 30 jours et uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous invite à exécuter Update (Mise à jour) sur chaque déploiement pour confirmer que tout est revenu en place. Comme rien n'a été détruit individuellement, cette mise à jour (Update) retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification et non d'une reconstruction, et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Ce que cela implique : vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement — et la restauration est admise comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours atteindre le minimum du palier (les 100 crédits du palier bac à sable [sandbox], utilisé pour la plupart des études et démonstrations, conviennent). Google indique que la plupart des services fonctionnent de nouveau pleinement dans les 36 heures suivant une restauration.

**Une véritable lacune :** les sauvegardes nocturnes sont écrites dans un seau (bucket) à l'intérieur du projet, et ce seau ne conserve les objets supprimés que pendant 7 jours (suppression différée de Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé l'application et souhaitez conserver ce travail, copiez une sauvegarde en dehors du projet (sur Google Drive ou dans un bucket externe) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.

### Payez uniquement pendant que vous l'utilisez, autrement : supprimez et redéployez {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet (ou une fois la période de restauration de 30 jours dépassée), l'alternative consiste à supprimer purement et simplement Shlink et à le redéployer plus tard. Un redéployement facture à nouveau les frais de module (les builds sont inclus) — soit 75 crédits.

La suppression ne fait faire des économies que si Shlink devait autrement rester inutilisé assez longtemps pour compenser ce coût de redéployement par rapport à son propre coût d'exécution journalier — par rapport au total du projet personnel mentionné plus haut, cela représente environ 4 jours ou plus. La majeure partie du coût d'exécution provient généralement de la base de données ; elle ne s'arrête que lorsque rien d'autre dans le projet ne l'utilise, de sorte que la suppression de cette application alors qu'une autre partage le projet n'économise que la partie calcul propre à cette application.

**Conservez les données en premier :** les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui. Par conséquent, copiez la dernière sauvegarde avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés (Managed Environments) {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pour une durée de 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque emplacement, soit chaque participant paie pour le sien.
  Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les cabinets de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille s'épuise, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de frais imprévus. À la fin, le partenaire cède le projet et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 devises, dont le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou mobile money.

**Sources (8 octobre 2026) :** Prix publics de l'API Google Cloud Billing Catalog ; radmodules.dev/pricing pour les tarifs de RAD et les estimations de crédits journaliers ; https://cloud.google.com/resource-manager/docs/delete-restore-projects pour les mécanismes de mise en pause et de restauration.

## 1. Vue d'ensemble {#1-overview}

Shlink s'exécute sous la forme d'un conteneur PHP (RoadRunner) sur Cloud Run v2. Le déploiement assemble un ensemble volontairement restreint de services Google Cloud — Shlink conservant **l'intégralité** de son état dans PostgreSQL, il n'y a donc aucun partage NFS ou bucket de stockage d'objets à gérer :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | Cloud Run v2 | 1 vCPU / 512 Mio par défaut, mise à l'échelle à zéro (scale-to-zero) (`min_instance_count = 0`) |
| Base de données | Cloud SQL pour PostgreSQL 15 | Obligatoire — stocke les URL courtes, les visites, les étiquettes (tags) et les clés API |
| Connectivité BDD | Cloud SQL Auth Proxy (socket Unix) | `enable_cloudsql_volume = true` ; socket compatible libpq, pas d'IP publique |
| Secrets | Secret Manager | Mot de passe de base de données + `INITIAL_API_KEY` généré automatiquement |
| Cache / verrous | Redis (optionnel) | Désactivé par défaut ; utile uniquement pour le cache/verrouillage multi-instance |
| Ingress | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut, équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est le moteur pris en charge** (`database_type = "POSTGRES_15"`, `DB_DRIVER = "postgres"`). Shlink se connecte via le socket Unix Cloud SQL Auth Proxy — libpq accepte le répertoire des sockets comme hôte, aucune configuration TCP/SSL n'est donc nécessaire.
- **`DB_USER` / `DB_NAME` sont injectées par le socle** avec des noms délimités par locataire (tenant-scoped) et ne sont *pas* définies volontairement par le module — le job `db-init` crée ce même utilisateur et cette même base de données, de sorte que tout s'aligne automatiquement.
- **`INITIAL_API_KEY` est généré automatiquement** (32 caractères), stocké dans Secret Manager et injecté en tant que variable d'environnement secrète. Shlink le lit au premier démarrage pour amorcer (bootstrap) sa première clé API REST — vous ne créez jamais de clé à la main.
- **Les migrations s'exécutent automatiquement au démarrage du conteneur.** L'image officielle gère l'installation et les mises à niveau du schéma ; aucune étape de migration distincte n'existe.
- **Mise à l'échelle à zéro (scale-to-zero) par défaut.** Shlink est une application sans état (stateless) de type requête/réponse (redirections + API REST) ; elle ne coûte rien lorsqu'elle est inactive. Le compromis est un démarrage à froid d'environ 5 à 15 s lors de la première requête après une période d'inactivité.
- **Les sondes de santé ciblent `/rest/health`** — un point de terminaison public et non authentifié qui renvoie HTTP 200 avec `{"status":"pass"}`. Shlink n'a **pas de page d'accueil web** ; `/` renvoie 404 par conception.
- **L'hôte des URL courtes se définit de lui-même.** Le conteneur détermine `DEFAULT_DOMAIN` et `IS_HTTPS_ENABLED` à partir de l'adresse du site à chaque démarrage, de sorte que les URL courtes portent le bon hôte sans nécessiter de paramètre. Définissez `DEFAULT_DOMAIN` dans `environment_variables` uniquement pour épingler votre propre domaine ; cette valeur l'emporte.
- Le **mot de passe de la base de données** est généré automatiquement et stocké dans Secret Manager, injecté sous la forme de `DB_PASSWORD`.

---

## 2. Services Google Cloud et méthodes d'exploration {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définies. Les noms des services et des ressources sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — Le service Shlink {#a-cloud-run--the-shlink-service}

Shlink s'exécute en tant que service Cloud Run v2 qui met à l'échelle automatiquement selon la charge des requêtes entre les nombres d'instances minimal (0) et maximal (3). Chaque déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour des déploiements progressifs sécurisés.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Shlink stocke tout — URL courtes, enregistrements de visites, étiquettes, domaines et clés API — dans une instance gérée Cloud SQL pour PostgreSQL 15. Le service se connecte de manière privée via le **Cloud SQL Auth Proxy** sur un socket Unix (pas d'IP publique). Lors du premier déploiement, un job `db-init` crée la base de données et l'utilisateur de l'application.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Consultez [App_CloudRun](App_CloudRun.md) pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Secret Manager {#c-secret-manager}

Deux secrets sont gérés automatiquement : le **mot de passe de la base de données** (créé par le socle, injecté sous la forme de `DB_PASSWORD`) et la **clé API initiale** (créée par `Shlink_Common`, injectée sous la forme de `INITIAL_API_KEY`). Le texte en clair n'apparaît jamais dans la configuration.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~shlink"
  gcloud secrets versions access latest \
    --secret="$(gcloud secrets list --project "$PROJECT" \
      --filter='name~shlink AND name~initial-api-key' --format='value(name)' --limit=1)" \
    --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### D. Redis (optionnel) {#d-redis-optional}

Shlink peut utiliser Redis pour la mise en cache et les verrous distribués — ce qui n'est utile que lors de l'exécution simultanée de plusieurs instances. Il est **désactivé par défaut** (`enable_redis = false`) ; un déploiement à un seul chiffre `max_instance_count` fonctionne très bien sans lui.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  ```

### E. Réseau et ingress {#e-networking--ingress}

Le service est accessible par défaut via son URL `run.app`. Un équilibreur de charge HTTPS externe avec un domaine personnalisé (ce qui correspond naturellement à un domaine court personnalisé tel que `s.example.com`), Cloud CDN et Cloud Armor peuvent être superposés ; les paramètres d'ingress et le contrôle de l'égress VPC gèrent la connectivité.

- **Console :** Cloud Run (URL du service) ; Network services (Services réseau) → Load balancing (Répartition de charge).
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md).

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les journaux des conteneurs transitent vers Cloud Logging ; les métriques de Cloud Run et Cloud SQL transitent vers Cloud Monitoring. Un test de disponibilité (uptime check) ciblant `/rest/health` est provisionné par défaut, avec une alerte en cas d'échec de la vérification acheminée vers `support_users`.

- **Console :** Logging → Logs Explorer ; Monitoring → Uptime checks / Alerting.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Shlink {#3-shlink-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job `db-init` (image `postgres:15-alpine`) se connecte à Cloud SQL via le socket de l'Auth Proxy et crée de manière idempotente l'utilisateur et la base de données de l'application, accorde les privilèges (notamment `GRANT <user> TO postgres` afin que la propriété puisse être définie) et signale au conteneur secondaire (sidecar) du proxy de s'arrêter pour que le job se termine. Le job s'exécute à chaque apply et peut être relancé en toute sécurité.
- **Migrations au démarrage.** L'image officielle de Shlink exécute automatiquement ses migrations de base de données à chaque démarrage du conteneur — le premier démarrage installe le schéma, et les mises à niveau appliquent les modifications du schéma sans étape manuelle. La sonde de disponibilité (readiness) autorise jusqu'à ~300 s (`failure_threshold = 30` × 10 s) pour les migrations du premier démarrage.
- **Axé sur l'API — pas de page d'accueil.** Shlink est un serveur sans interface graphique (headless) : `/` renvoie **404 par conception**. Tout est piloté via l'API REST (`/rest/v3/...`) en utilisant l'en-tête `X-Api-Key`, ou via une interface utilisateur [shlink-web-client](https://app.shlink.io/) hébergée séparément et pointant vers ce serveur.
- **Accès à la première exécution.** Récupérez la clé API de démarrage (bootstrap) depuis Secret Manager (voir §2C) et utilisez-la immédiatement :
  ```bash
  API_KEY=$(gcloud secrets versions access latest --secret=<initial-api-key-secret> --project "$PROJECT")
  curl -s -X POST "<service-url>/rest/v3/short-urls" \
    -H "X-Api-Key: $API_KEY" -H "Content-Type: application/json" \
    -d '{"longUrl": "https://cloud.google.com/run"}'
  ```
- **`DEFAULT_DOMAIN` pour votre propre domaine.** Laissé vide, les URL courtes portent l'hôte `run.app`. Derrière un équilibreur de charge ou un domaine personnalisé, définissez-le dans `environment_variables` et mettez à jour.
- **La géolocalisation est facultative.** La géolocalisation des visites nécessite une licence MaxMind GeoLite2 : définissez `GEOLITE_LICENSE_KEY` dans `environment_variables`. Sans elle, les visites sont tout de même enregistrées, mais sans géolocalisation.
- **Contraintes de mise à l'échelle.** Les instances sont sans état (tout l'état réside dans PostgreSQL), l'augmentation de la capacité (scale-out) est donc sûre. Si vous augmentez `max_instance_count` bien au-delà de la valeur par défaut de 3 et comptez sur les compteurs/verrous mis en cache par Shlink, activez Redis (`enable_redis = true`).
- **Vérification de l'état de santé :**
  ```bash
  curl -s "<service-url>/rest/health"
  # {"status":"pass","version":"...","links":{...}}
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Shlink sont répertoriés ; toutes les autres entrées sont héritées de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | Adresses e-mail ayant accès au projet et recevant les alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `shlink` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | `Shlink` | Nom convivial affiché dans la console. |
| `application_version` | `stable` | Tag de version de l'image Shlink (par ex. `4.4.0`) ; à incrémenter pour déclencher un nouveau build. |
| `admin_username` | `shlink` | **Non utilisé par Shlink** (l'authentification s'effectue par clés API, et non par comptes administrateur). Conservé pour la parité des interfaces. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner l'infrastructure uniquement. |
| `cpu_limit` | `1000m` | CPU par instance — 1 vCPU gère confortablement les redirections et les appels d'API. |
| `memory_limit` | `512Mi` | Mémoire par instance (minimum gen2). |
| `min_instance_count` | `0` | **Mise à l'échelle à zéro (Scale-to-zero).** Ne coûte rien au repos ; la première requête après une inactivité entraîne un démarrage à froid d'environ 5 à 15 s. Définissez `1` pour les liens sensibles à la latence. |
| `max_instance_count` | `3` | Nombre maximal d'instances. Activez Redis avant d'augmenter significativement cette valeur. |
| `container_port` | `8080` | Port HTTP natif de Shlink. |
| `enable_cloudsql_volume` | `true` | Socket Unix Cloud SQL Auth Proxy — la connexion compatible libpq attendue par Shlink. |
| `enable_image_mirroring` | `true` | Met en miroir l'image dans Artifact Registry pour éviter les limites de taux de Docker Hub. |
| `execution_environment` | `gen2` | Cloud Run gen2 (recommandé). |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Variables d'environnement en texte clair. Options Shlink notables : `DEFAULT_DOMAIN` (uniquement pour votre propre domaine court), `GEOLITE_LICENSE_KEY` (clé MaxMind pour la géolocalisation des visites). `DB_DRIVER=postgres` et `DB_PORT=5432` sont injectées automatiquement. |
| `secret_environment_variables` | `{}` | Références Secret Manager supplémentaires. `DB_PASSWORD` et `INITIAL_API_KEY` sont configurées automatiquement. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 6 — Contrôle des accès et de l'ingress {#group-6--access--ingress-control}

Entrées standard IAP / ingress / egress VPC (`enable_iap`, `ingress_settings`, `vpc_egress_setting`). Notez que les points de terminaison de redirection d'un réducteur doivent rester accessibles publiquement — l'IAP devant Shlink bloque également chaque lien court. Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupes 7 à 10 — Sauvegarde, CI/CD, SQL personnalisé, domaine et CDN {#groups-710--backup-cicd-custom-sql-domain--cdn}

Comportement standard d'App_CloudRun (`backup_schedule`, `enable_cicd_trigger`, `enable_binary_authorization`, `enable_custom_sql_scripts`, `application_domains`, `enable_cdn`, `enable_cloud_armor`, entrées de rétention d'image). `application_domains` est l'endroit où un domaine court personnalisé est rattaché. Toutes les entrées suivent le comportement standard d'App_CloudRun.

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | Shlink stocke toutes les données dans PostgreSQL — aucun système de fichiers partagé n'est nécessaire. |
| `create_cloud_storage` / `gcs_volumes` | off / `[]` | Aucun bucket n'est provisionné ; Shlink n'en a pas besoin. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 12 — Back-end de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Moteur Cloud SQL pris en charge par Shlink ici — ne pas modifier. |
| `db_name` | `shlink` | Nom de base de données de base (préfixé par le locataire par le socle). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `shlink` | Utilisateur d'application de base (préfixé par le locataire). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `db_password_env_var_name` | `DB_PASSWORD` | Prédéfini — Shlink lit `DB_PASSWORD` directement. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour utiliser le job `db-init` intégré (`postgres:15-alpine`). |
| `cron_jobs` | `[]` | Tâches récurrentes déclenchées par Cloud Scheduler. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/rest/health`, délai initial de 30 s, `failure_threshold = 30` | Permet jusqu'à ~300 s pour les migrations du premier démarrage. |
| `liveness_probe` | HTTP `/rest/health`, délai de 30 s, période de 30 s | `/rest/health` n'est pas authentifié, la vivacité (liveness) reste donc activée. |
| `uptime_check_config` | désactivé, chemin `/rest/health` | Test de disponibilité Cloud Monitoring + alerte d'échec. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 21 — Cache Redis {#group-21--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Cache/verrouillage optionnel pour les configurations multi-instances ; inutile à l'échelle par défaut. |
| `redis_host` / `redis_port` / `redis_auth` | `""` / `6379` / `""` | Détails du point de terminaison Redis lorsqu'il est activé. |

### Groupe 22 — Contrôles de service VPC et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

Comportement standard d'App_CloudRun (`enable_vpc_sc`, `vpc_cidr_ranges`, `vpc_sc_dry_run`, `organization_id`, `enable_audit_logging`).

---

## 5. Sorties {#5-outputs}

Renvoyées lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `api_url` | URL `run.app` par défaut du service. |
| `health_check_url` | `<api_url>/rest/health` — effectuez une requête curl pour confirmer que le déploiement est actif (Shlink n'a pas de page d'accueil ; `/` renvoie une erreur 404). |
| `service_location` | Région dans laquelle s'exécute le service. |
| `stage_services` | URL de service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données de l'application / utilisateur (délimité par locataire). |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison / port de la base de données. |
| `storage_buckets` | Buckets Cloud Storage créés (vides — Shlink n'en a pas besoin). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de la surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs de configuration (`db-init`). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut du VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Statut de la journalisation d'audit et de CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `database_type` | `POSTGRES_15` | Critique | Shlink est configuré pour PostgreSQL ici (`DB_DRIVER=postgres`) ; un autre moteur empêche le démarrage. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `environment_variables` `DB_USER` / `DB_NAME` | Ne jamais définir manuellement | Critique | Remplace les noms délimités par locataire du socle → `password authentication failed for user "shlink"`. Laissez-les non définis. |
| `container_port` | `8080` | Critique | Port natif de Shlink ; une incohésion fait échouer toutes les sondes de santé. |
| `enable_cloudsql_volume` | `true` | Critique | Shlink attend le socket Unix Auth Proxy ; sa désactivation rompt le chemin de connexion à la BDD. |
| Sonde / uptime `path` | `/rest/health` | Élevé | `/` renvoie **404 par conception** — sonder ce point détruit les révisions saines. |
| `startup_probe` failure_threshold | `30` | Élevé | Le réduire peut tuer le conteneur avant la fin des migrations du premier démarrage. |
| `DEFAULT_DOMAIN` | Vide, ou votre propre domaine | Élevé | La valeur vide est correcte sur l'adresse `run.app`. Derrière un domaine personnalisé, les URL courtes portent l'hôte `run.app` tant qu'il n'est pas défini. |
| `enable_iap` | `false` pour les liens publics | Élevé | L'IAP devant Shlink protège chaque redirection de lien court derrière une connexion Google. |
| `max_instance_count` sans Redis | `3` | Moyen | De nombreuses instances sans Redis perdent le cache/verrouillage partagé ; activez `enable_redis` avant une mise à l'échelle importante. |
| `min_instance_count` | `0` (par défaut) ou `1` | Moyen | `0` est presque gratuit mais ajoute un démarrage à froid d'environ 5 à 15 s à la première redirection après une inactivité. |
| `GEOLITE_LICENSE_KEY` | À définir si les analyses comptent | Faible | Sans cela, les visites sont enregistrées mais non géolocalisées. |
| `enable_nfs` / `create_cloud_storage` | `false` / off | Faible | Coût gaspillé — Shlink conserve tout son état dans PostgreSQL. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité du service, mise à l'échelle et concurrence, ingress et répartition de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir d'images — consultez **[App_CloudRun](App_CloudRun.md)**. La configuration d'application spécifique à Shlink partagée avec la variante GKE est décrite dans **[Shlink_Common](Shlink_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Shlink sur Cloud Run](../labs/Shlink_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Shlink sur GKE Autopilot](Shlink_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Shlink Common — Configuration d'application partagée](Shlink_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Mautic sur Google Cloud Run](Mautic_CloudRun.md), [Listmonk sur Google Cloud Run](Listmonk_CloudRun.md), [Matomo sur Google Cloud Run](Matomo_CloudRun.md), [Mixpost sur Google Cloud Run](Mixpost_CloudRun.md) dans la solution **Marketing Automation Suite**.
