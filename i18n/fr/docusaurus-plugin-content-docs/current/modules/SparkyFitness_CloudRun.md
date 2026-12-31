---
title: "SparkyFitness sur Google Cloud Run"
description: "Référence de configuration pour déployer SparkyFitness sur Google Cloud Run avec le module RAD — variables, architecture, mise en réseau et opérations."
---

<!-- translated-from: docs/modules/SparkyFitness_CloudRun.md @ 2ea88681 sha256:144e99b453e9 -->

# SparkyFitness sur Google Cloud Run {#sparkyfitness-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/SparkyFitness_CloudRun.png" alt="SparkyFitness on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

SparkyFitness est un outil auto-hébergé, assisté par l'IA, de suivi familial de l'alimentation, du fitness, de l'eau et de la santé, conçu comme un backend Node.js/Express (`codewithcj/sparkyfitness_server`) avec un frontend React séparé servi par nginx (`codewithcj/sparkyfitness`). Ce module déploie SparkyFitness sur **Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par SparkyFitness et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toute application Cloud Run — identité de service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide du module socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte SparkyFitness sur RAD et comment cela se compare {#what-sparkyfitness-costs-on-rad-and-how-that-compares}

**Exécuter SparkyFitness dans votre propre projet GCP coûte environ 82,03 $/mois en frais Google Cloud ; les frais de module RAD s'élèvent à un montant unique de 75 crédits (ou 67,5 crédits dans un projet géré par RAD), couvrant la configuration et le support — et non la facture cloud courante, que Google vous facture directement sur votre propre projet ou que RAD facture au prorata horaire en crédits dans un projet géré.**
Ou consultez le guide GKE pour l'autre cible de déploiement ; dans les deux cas, si vous déployez dans un projet géré par RAD, vous pouvez tout mettre en pause gratuitement lorsque vous ne l'utilisez pas — voir [Mettre en pause gratuitement](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | 75 crédits, une seule fois | 67,5 crédits, une seule fois (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build à la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, rien à la suppression ou pour un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients constituent une exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût de fonctionnement Google Cloud | ~82,03 $/mois, facturé sur votre propre compte de facturation au tarif public de Google | ~67 crédits/jour, comptabilisés heure par heure par RAD au tarif public majoré d'une marge |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit leur montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais pour une session de lab ou un projet client).

**Coût de fonctionnement par défaut dans votre propre projet**

| Ressource | US$/mois (tarif public Google, us-central1) |
|---|---|
| Cloud Run, 1x vCPU / 1 Go (scaleToZero) | 11,58 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ |
| Cloud NAT et mise en réseau | 5,00 $ |
| Cloud Storage (add-ons, sauvegardes) | 1,00 $ |
| **Total** | **82,03 $** |

### Comment cela se compare {#how-it-compares}

- L'empreinte propre de SparkyFitness ici (1x vCPU / 1 Go) est inférieure à cette classe de référence, de sorte qu'un niveau de VPS encore moins cher ferait tout aussi bien l'affaire, mais dimensionné à la plus petite classe couramment citée pour la comparaison : un Hetzner CPX22 (2 vCPU/4 Go) coûte environ **24 $/mois**, un Droplet DigitalOcean 2 vCPU/4 Go coûte également **24 $/mois**, et une instance GCP Compute Engine e2-standard-2 (2 vCPU/8 Go) coûte environ **49 $/mois** — auxquels s'ajoute le temps de l'administrateur pour les sauvegardes, les correctifs de sécurité et les mises à niveau, que Cloud SQL géré par RAD, Secret Manager et la surveillance prennent en charge pour vous —, mais le prix de RAD ne vise jamais à battre un VPS, seulement à remplacer le temps d'administration dont un VPS a toujours besoin.
- SparkyFitness est utilisé par une poignée de personnes quelques fois par jour, ce n'est pas un service soumis à une charge continue, de sorte que le coût de fonctionnement ci-dessous est ce qui pèse réellement sur la facture — et non les frais de module.

### Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

**C'est l'argument massue d'un projet géré par RAD.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet — bénéficiant de la suppression différée (soft delete) récupérable de 30 jours propre à Google. Contrairement à la suppression d'un seul module, cela ne supprime pas Cloud SQL, une VM ou une ressource de calcul une par une : tout le projet s'arrête simplement, et plus rien n'est facturé pendant son attente, puisque la facturation est déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; par conséquent, la restauration ne peut pas être considérée comme une méthode fiable pour récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si la restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, dans un délai de 30 jours et réalisable uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous invite à exécuter un apply sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucune ressource n'a été individuellement détruite, cet apply retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification et non d'une reconstruction, et un apply ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Ce que cela implique : vous devez être propriétaire du projet (et non un projet dont RAD gère uniquement la facturation), vous devez le restaurer vous-même dans les 30 jours — après quoi Google le supprime définitivement —, et la restauration est traitée comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours respecter le plancher du palier (100 crédits pour le palier bac à sable utilisé par la plupart des sessions d'étude/démo conviennent). Google indique que la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.

**Une véritable lacune :** les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression différée Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous avez supprimé le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé l'application et souhaitez conserver ce travail, copiez une sauvegarde à l'extérieur (sur Google Drive ou dans un bucket hors du projet) avant de supprimer. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payer uniquement pendant son utilisation, autrement : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet (ou une fois la fenêtre de restauration de 30 jours dépassée), l'alternative consiste à supprimer purement et simplement SparkyFitness et à le redéployer ultérieurement. Un redéploiement facture à nouveau les frais de module (les builds sont inclus) — 75 crédits.

La suppression ne fait faire des économies que si SparkyFitness devait par ailleurs rester inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son propre coût de fonctionnement journalier — par rapport au total dans votre propre projet ci-dessus, cela représente environ 3 jours ou plus. La majeure partie du coût de fonctionnement provient généralement de la base de données et de la VM NFS/cache ; elles ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, de sorte que la suppression de cette application alors qu'une autre partage le projet n'économise que la partie de calcul propre à cette application.

**Conservez d'abord les données :** les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde à l'extérieur avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour lui-même. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour le conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille s'épuise, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de frais imprévus. À la fin, le partenaire cède le projet et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 monnaies, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou mobile money.

**Sources (8 octobre 2026) :** prix publics de l'API Google Cloud Billing Catalog ; radmodules.dev/pricing pour les tarifs propres à RAD et les estimations de crédits journaliers ; https://cloud.google.com/resource-manager/docs/delete-restore-projects pour les mécanismes de mise en pause et de restauration.

## 1. Vue d'ensemble {#1-overview}

SparkyFitness s'exécute sous la forme de **deux conteneurs dans un seul service Cloud Run multi-conteneur** — une contrainte technique réelle, et non un choix stylistique. La configuration nginx de l'image frontend en amont code en dur une cible de proxy inverse `http://` simple (`proxy_pass http://${SPARKY_FITNESS_SERVER_HOST}:${SPARKY_FITNESS_SERVER_PORT}`), qui ne peut pas atteindre l'URL publique HTTPS uniquement d'un service Cloud Run *séparé*. Par conséquent :

- Le **frontend** (nginx, port 80) est le **conteneur principal (recevant le trafic entrant)** — il reçoit tout le trafic public des navigateurs et transmet en proxy inverse les requêtes `/api`, `/uploads`, `/mcp` et `/health-data`.
- Le **backend** (Node.js, port 3010) s'exécute en tant que **sidecar `additional_containers` au sein du pod**, accessible par le frontend uniquement sur `http://127.0.0.1:3010` — en HTTP simple sur interface de bouclage (loopback), exactement ce qu'attend la configuration nginx du fournisseur.

| Capacité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | Cloud Run v2 (révision multi-conteneur) | Frontend (trafic entrant, ~0,5 vCPU/512 Mo) + backend (sidecar dans le pod, 1 vCPU/1 Go par défaut) |
| Base de données | Cloud SQL pour PostgreSQL 15 | Obligatoire — aucun autre moteur n'est pris en charge |
| Secrets | Secret Manager | `SPARKY_FITNESS_API_ENCRYPTION_KEY`, `BETTER_AUTH_SECRET`, `SPARKY_FITNESS_APP_DB_PASSWORD` générés automatiquement ; mot de passe de base de données |
| Trafic entrant | URL Cloud Run | URL `run.app` par défaut sur le conteneur frontend ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Aucun autre moteur n'est pris en charge.
- **Deux rôles de base de données, dont un géré par Terraform.** `db_user` (par défaut `sparky`) est le rôle administrateur/migration créé par le job `db-init` ; `app_db_user` (par défaut : le nom de l'utilisateur de base de données avec `_app`) est un rôle aux privilèges limités que **le backend crée et maintient lui-même** à chaque démarrage, en utilisant les identifiants de `db_user` — il n'y a pas de ressource Terraform pour celui-ci.
- **Pas de job de migration séparé.** Contrairement à de nombreuses applications de ce catalogue, le backend de SparkyFitness exécute ses propres migrations de base de données à chaque démarrage de conteneur.
- **L'image frontend est pré-construite** — `container_image_source = "prebuilt"`, de sorte que le socle ne construit rien. Le **sidecar backend est construit par ce module lui-même** (`null_resource.build_backend_sidecar` soumet un build Cloud Build de `SparkyFitness_Common/scripts/Dockerfile` et pousse `sparkyfitness-backend:<content-hash>` vers le dépôt Artifact Registry découvert), car les sidecars Cloud Run ne disposent d'aucune pipeline de build fournie par le socle.
- **Mise à l'échelle à zéro par défaut** (`cpu_always_allocated = false`, `min_instance_count = 0`). SparkyFitness exécute des jobs planifiés à l'intérieur du conteneur ; avec les valeurs par défaut, ils se mettent en pause entre les requêtes et s'exécutent en retard, voire pas du tout. Pour un travail ponctuel, définissez `cpu_always_allocated = true` et `min_instance_count = 1` ; cela implique un conteneur toujours en cours d'exécution.
- **Les sondes de santé sont réelles, et non devinées.** `GET /api/health` sur le port 3010 est confirmée via la directive `HEALTHCHECK` du Dockerfile du backend.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définies. Les noms des services et des ressources sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service SparkyFitness {#a-cloud-run--the-sparkyfitness-service}

Un seul service Cloud Run v2 exécute les deux conteneurs dans une seule révision. Le conteneur frontend est celui qui reçoit le trafic entrant et apparaît dans `status.url` ; le backend n'est visible que via la spécification des conteneurs de la révision.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les logs et les métriques. Développez la révision pour voir les deux conteneurs (`sparkyfitness` / frontend et `backend`).
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions describe <revision-name> --project "$PROJECT" --region "$REGION" \
    --format='value(spec.containers[].name)'
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

SparkyFitness stocke toutes les données applicatives dans une instance gérée Cloud SQL pour PostgreSQL 15. Le sidecar backend reçoit les détails de connexion via les variables d'environnement `SPARKY_FITNESS_DB_HOST`/`_PORT`/`_NAME`/`_USER`/`_PASSWORD` (renommées à partir des noms standard `DB_*` du socle).

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Consultez [App_CloudRun](App_CloudRun.md) pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Secret Manager {#c-secret-manager}

Trois secrets cryptographiques sont générés automatiquement :

- **`SPARKY_FITNESS_API_ENCRYPTION_KEY`** — hexadécimal de 64 caractères, chiffre les identifiants de sources de données externes stockés.
- **`BETTER_AUTH_SECRET`** — signe les sessions et chiffre les données 2FA/TOTP.
- **`SPARKY_FITNESS_APP_DB_PASSWORD`** — mot de passe du rôle aux privilèges limités auto-réparateur `app_db_user`.

```bash
gcloud secrets list --project "$PROJECT" --filter="name~sparkyfitness"
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

### D. Réseau et ingress {#d-networking--ingress}

Le conteneur frontend est accessible par défaut via l'URL `run.app` du service. Un équilibreur de charge HTTPS externe avec un domaine personnalisé, Cloud CDN et Cloud Armor peut être superposé.

```bash
gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
```

### E. Cloud Logging et Monitoring {#e-cloud-logging--monitoring}

```bash
gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
```

Les logs du sidecar backend apparaissent dans le même flux Cloud Logging, étiquetés avec son nom de conteneur — filtrez sur `resource.labels.container_name="backend"` pour les isoler.

---

## 3. Comportement de l'application SparkyFitness {#3-sparkyfitness-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un unique job d'initialisation `db-init` (utilisant `postgres:15-alpine`) crée le rôle **administrateur** (`db_user`) et la base de données (`db_name`). Il ne crée pas `app_db_user` — le backend s'en charge lui-même.
- **Les migrations s'exécutent à chaque démarrage.** Le backend applique ses propres migrations de schéma au démarrage en utilisant les identifiants administrateur `db_user` — il n'y a pas de job de migration séparé à surveiller.
- **Chaque site possède son propre rôle de base de données aux privilèges limités.** Laissez `app_db_user` vide : le rôle porte le nom de l'utilisateur de base de données du site. Les rôles appartiennent à l'ensemble du serveur de base de données ; avec la valeur par défaut précédente `sparky_app`, un second site sur le même serveur ne démarrait jamais. Un site qui utilise déjà `sparky_app` conserve cette valeur. Le backend crée le rôle et ses droits à chaque démarrage.
- **L'administrateur est créé avant que le site ne soit public.** Sur un site ne comportant aucun compte, le script de démarrage crée `admin_email` (`admin@example.com` si vide) en tant qu'administrateur, avec le mot de passe généré issu du secret Secret Manager se terminant par `-admin-password`. Modifiez-le après la première connexion. Si les comptes ne peuvent pas être lus, rien n'est modifié et le site ne démarre pas.
- **Les inscriptions sont fermées sur un nouveau site.** Un site existant conserve son paramètre : définissez `registration = "closed"` là-bas, et vérifiez ses comptes pour détecter d'éventuels intrus. Pour permettre aux utilisateurs de s'inscrire, définissez `registration = "open"`. `disable_signup = true` les ferme toujours.
- **Chemin de santé.** `GET /api/health` sur le port 3010 (backend) — confirmé via la directive `HEALTHCHECK` propre au Dockerfile amont, et non deviné.
- **Secrets immuables.** `BETTER_AUTH_SECRET` ne doit jamais changer après que les utilisateurs ont activé la 2FA (cela les bloque) ; `SPARKY_FITNESS_API_ENCRYPTION_KEY` ne doit jamais changer après la connexion de sources de données externes (cela invalide les identifiants chiffrés).
- **TLS Cloud SQL.** La variable `SPARKY_FITNESS_DB_HOST` du sidecar backend se résout toujours vers l'adresse IP privée brute de Cloud SQL sur Cloud Run (le mécanisme `additional_containers`/`inherit_app_env` de ce socle utilise toujours l'adresse IP brute, indépendamment de `enable_cloudsql_volume`), et Cloud SQL rejette cette connexion non chiffrée. Les pools `pg` en amont ne définissent aucune option `ssl` et l'application ne dispose d'aucun basculeur en variable d'environnement, de sorte que l'image backend est une version personnalisée légère qui patche les trois constructeurs `pg.Pool` pour activer SSL pour tout hôte autre que l'adresse de bouclage (voir [SparkyFitness_Common](SparkyFitness_Common.md) §4).
- **Inspecter l'exécution des jobs :**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <service-name>-db-init --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour SparkyFitness sont listés ; toutes les autres entrées sont héritées de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `sparkyfitness` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Version (release) de SparkyFitness à exécuter, sous forme de tag exact de son image. `latest` désigne la version testée `v1.14.1`, de sorte qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et appliquez. Le même tag est utilisé pour l'image frontend et l'image backend ; les tags commencent par `v`. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `cpu_limit` / `memory_limit` | `1000m` / `1Gi` | Limites de ressources pour le **sidecar backend**. |
| `min_instance_count` / `max_instance_count` | `0` / `2` | Limites de mise à l'échelle des instances. |
| `container_port` | `3010` | Port d'écoute du backend à l'intérieur de son sidecar. |
| `cpu_always_allocated` | `false` | Facturation basée sur les requêtes. Les jobs planifiés se mettent en pause entre les requêtes et s'exécutent en retard, voire pas du tout ; définissez `true`, avec `min_instance_count = 1`, pour les exécuter à l'heure. |
| `enable_cloudsql_volume` | `true` | Voir la note sur le TLS Cloud SQL au §3 — le sidecar backend obtient toujours l'adresse IP privée brute quel que soit ce drapeau sur Cloud Run. |

### Group 5 — SparkyFitness Application Config {#group-5--sparkyfitness-application-config}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `app_db_user` | `""` | Rôle de base de données limité du site. Vide : porte le nom de son utilisateur de base de données ; un site existant conserve `sparky_app`. |
| `registration` | `auto` | `auto` : fermé sur un nouveau site, inchangé sur un site existant ; `closed` ; `open`. |
| `disable_signup` | `false` | `true` ferme l'inscription quoi que dise `registration`. |
| `admin_email` | `""` | Premier administrateur d'un nouveau site. Sur un site existant : le compte qui devient administrateur à chaque démarrage. |
| `public_api_docs` | `false` | Exposer publiquement la documentation Swagger. |
| `allow_private_network_cors` | `false` | À n'activer que sur un réseau privé. |
| `log_level` | `ERROR` | Verbosité des logs du backend. |
| `timezone` | `Etc/UTC` | Fuseau horaire (TZ) du backend. |

### Groupe 7 — SMTP (facultatif) {#group-7--smtp-optional}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `smtp_enabled` | `false` | Activer les e-mails de réinitialisation de mot de passe/notification. |
| `smtp_host` / `smtp_port` / `smtp_user` / `smtp_from` / `smtp_secure` | voir `variables.tf` | Définissez tous les champs ensemble lors de l'activation du SMTP ; fournissez le mot de passe via `secret_environment_variables` (`SPARKY_FITNESS_EMAIL_PASS`). |

### Groupe 13 — Base de données {#group-13--database}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixe — aucun autre moteur pris en charge. |
| `db_name` | `sparkyfitness_db` | Nom de la base de données. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Là où l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `sparky` | Rôle administrateur/migration — le backend exécute ses propres migrations avec ce rôle. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Là où l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |

### Groupe 15 — Jobs et tâches planifiées {#group-15--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour utiliser le job intégré `db-init` (rôle administrateur + base de données uniquement). |

### Groupe 16 — Observabilité et santé {#group-16--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` / `liveness_probe` | HTTP `/api/health`, port 3010 | Cible le **backend** ; le conteneur principal frontend obtient sa propre sonde TCP simple (codée en dur dans le fichier de câblage, non configurable par l'utilisateur). |

### Groupe 17 — Redis (non utilisé nativement) {#group-17--redis-not-used-natively}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | SparkyFitness n'utilise pas Redis ; laissé disponible en tant que capacité générique du socle. |

**Clés après une restauration.** Une partie de ce que cette application conserve est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` le nomme) — `SPARKY_FITNESS_API_ENCRYPTION_KEY` : les identifiants des services connectés que SparkyFitness stocke (fournisseurs de données d'IA et alimentaires, comptes d'appareils). Elle ne figure pas dans une sauvegarde. Chaque sauvegarde consigne une empreinte de celle-ci, et une restauration dans un site doté d'une autre clé s'arrête avant de modifier quoi que ce soit et indique la marche à suivre. Conservez la valeur là où vous conservez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { SPARKY_FITNESS_API_ENCRYPTION_KEY = "..." }`. Une clé n'est générée que lors de la création du secret du site ; sur un site existant, le paramètre ne modifie rien. Détails : le guide App_CloudRun, "Clés après une restauration".

---

## 5. Sorties {#5-outputs}

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `app_url` | URL de l'application (conteneur frontend / trafic entrant) — ouvrez ceci dans un navigateur. |
| `backend_url` | Adresse de boucle locale (loopback) interne du sidecar backend (`http://127.0.0.1:3010`). |
| `database_instance_name` / `database_name` / `database_user` | Identifiants Cloud SQL. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe administrateur de la base de données. |
| `storage_buckets` | Buckets Cloud Storage créés (aucun par défaut). |
| `container_image` | Image frontend déployée. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (connectez-vous avec admin_email, ou admin@example.com lorsqu'il est vide). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `enable_nfs` | laisser à `true` | Critique | Les photos et les sauvegardes effectuées à l'intérieur de l'application se trouvent sur le disque partagé. Avec `false`, elles sont conservées à l'intérieur du conteneur et perdues à chaque redémarrage. |
| `BETTER_AUTH_SECRET` (généré automatiquement) | Ne jamais faire pivoter après que les utilisateurs ont activé la 2FA | Critique | Le faire pivoter bloque tous les utilisateurs ayant activé la 2FA. |
| `SPARKY_FITNESS_API_ENCRYPTION_KEY` (généré automatiquement) | Ne jamais faire pivoter après la première connexion | Critique | Le faire pivoter invalide tous les identifiants de sources de données externes stockés. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Là où l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `application_version` | `latest` (`v1.14.1`) ou le tag exact de l'amont | Élevé | Version de SparkyFitness à exécuter, sous forme de tag exact de son image. `latest` désigne la version testée `v1.14.1`, de sorte qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et appliquez. Le même tag est utilisé pour l'image frontend et l'image backend ; les tags commencent par `v`. |
| `admin_email` (site existant) | À définir uniquement après la création de ce compte | Moyen | Un intrus qui enregistrerait cette adresse en premier deviendrait administrateur. |
| `enable_cloudsql_volume` | laisser à `true` | Élevé | Le sidecar backend Cloud Run reçoit toujours l'adresse IP privée brute de Cloud SQL (et non le socket) indépendamment de ce drapeau ; l'image backend patchée pour SSL est ce qui permet à cette connexion de fonctionner. |
| `registration` | `closed` sur un site existant | Élevé | Sur un site existant, il reste ouvert jusqu'à ce que vous le fermiez : toute personne disposant de l'URL peut créer un compte. |
| `smtp_enabled` | Définir TOUS les champs smtp_* ensemble | Moyen | Un bloc SMTP partiellement configuré peut rendre les e-mails de réinitialisation de mot de passe non fonctionnels. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité de service, mise à l'échelle et concurrence, trafic entrant et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — voir **[App_CloudRun](App_CloudRun.md)**. La configuration applicative spécifique à SparkyFitness partagée avec la variante GKE est décrite dans **[SparkyFitness_Common](SparkyFitness_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : SparkyFitness sur Cloud Run](../labs/SparkyFitness_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [SparkyFitness sur GKE Autopilot](SparkyFitness_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [SparkyFitness Common — Configuration applicative partagée](SparkyFitness_Common.md) — la configuration partagée par les deux cibles de déploiement.
