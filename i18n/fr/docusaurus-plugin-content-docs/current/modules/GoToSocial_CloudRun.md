---
title: "GoToSocial sur Google Cloud Run"
description: "Référence de configuration pour déployer GoToSocial sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/GoToSocial_CloudRun.md @ 2ea88681 sha256:dfb5b1f7a6d3 -->

# GoToSocial sur Google Cloud Run {#gotosocial-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/GoToSocial_CloudRun.png" alt="GoToSocial sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

GoToSocial est un serveur ActivityPub/Fediverse léger et auto-hébergé — une
petite alternative à Mastodon, écrite sous forme de binaire Go statique unique. Ce
module déploie GoToSocial sur **Cloud Run v2** au-dessus du
socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure
Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par GoToSocial et sur la
façon de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les
mécanismes communs à toutes les applications Cloud Run — identité de service, trafic
entrant et répartition de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —
référez-vous au [guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte GoToSocial sur RAD, et comment cela se compare {#what-gotosocial-costs-on-rad-and-how-that-compares}

**Faire tourner GoToSocial sur Cloud Run dans votre propre projet Google Cloud coûte environ 88,56 $/mois en frais Google Cloud**, en plus de frais de module RAD uniques de 110 crédits facturés une seule fois au moment du déploiement. Faire tourner une instance du Fediverse à utilisateur unique ou pour un petit groupe ne nécessite pas beaucoup de ressources de calcul — GoToSocial est un binaire Go statique —, mais une vraie base de données Postgres en arrière-plan est indispensable pour que la fédération fonctionne de manière fiable. Dans un projet géré par RAD, les frais de module tombent à 99 crédits (10 % de moins) et le coût de fonctionnement est mesuré à l'heure en crédits au lieu d'être facturé directement par Google — voir [Mettre en pause gratuitement](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous pour le seul avantage géré par RAD qu'un VPS hébergé par vos soins ne peut pas égaler —, ou consultez le [guide GKE](GoToSocial_GKE.md) si vous préférez l'exécuter sur Kubernetes.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module (unique) | 110 crédits | 99 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour créer, 5 mises à jour par mois (mois civil UTC) gratuites puis 2 crédits chacune, et rien à payer pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés pour le temps de build à la minute | Identique |
| Coût de fonctionnement Google Cloud | 88,56 $/mois, facturé par Google au tarif public | ~61 crédits/jour, mesurés au tarif public majoré de la marge de RAD |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

**Coût de fonctionnement par défaut dans votre propre projet**

| Ressource | US$/mois (tarif public Google, us-central1) |
|---|---|
| Cloud Run, 2x vCPU / 4 GiB (scaleToZero) | 31,53 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ |
| **Total** | **88,56 $** |

### Comment cela se compare {#how-it-compares}

- Une comparaison autogérée dimensionnée aux propres 2 vCPU / 4 Go de ce module : Hetzner CPX22 (2 vCPU / 4 Go) coûte environ 24 $/mois, un Droplet DigitalOcean 2 vCPU / 4 Go coûte également 24 $/mois, et un GCP Compute Engine e2-standard-2 (2 vCPU / 8 Go) coûte environ 49 $/mois.
- Il existe des hébergeurs commerciaux du Fediverse (masto.host et similaires), mais ils hébergent Mastodon, pas GoToSocial — il n'y a pas de SaaS officiel hébergé pour ce projet exact, donc une comparaison de prix avec l'un d'eux reviendrait à comparer des logiciels différents.
- L'écart est le même que partout ailleurs sur cette liste : un VPS est moins cher en termes financiers, mais c'est vous qui faites pivoter le mot de passe de la base de données, appliquez les mises à jour de sécurité et restaurez à partir d'une sauvegarde si le disque se remplit.

### Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

C'est l'avantage phare d'un projet géré par RAD, et cela ne coûte rien pendant la pause.
Supprimer un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le
projet purement et simplement — via la suppression logique récupérable de 30 jours propre à Google. Contrairement à la suppression d'un seul module,
cela ne supprime **pas** Cloud SQL, une machine virtuelle ou une ressource de calcul une par une : l'ensemble
du projet s'arrête simplement, et rien n'est facturé pendant qu'il est en attente, car la facturation est déjà
dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; on ne peut donc pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir pris des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redeployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, effectuée dans les 30 jours et uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du
projet et rattache son compte de facturation, puis vous demande d'exécuter Update sur chaque déploiement pour
confirmer que tout est revenu. Étant donné que rien n'a été individuellement détruit, cette mise à jour (Update) retrouve
les mêmes ressources déjà présentes — c'est une vérification, pas une reconstruction, et une mise à jour ne facture jamais les frais de module une seconde fois. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Ce dont cela a besoin : vous devez être propriétaire du projet (et non d'un projet dont RAD gère seulement la facturation), vous devez
le restaurer vous-même dans les 30 jours — après quoi Google le supprime définitivement —, et la restauration est admise comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours couvrir le plancher du palier (100 crédits pour le palier bac à sable utilisé par la plupart des études/démos conviennent). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.

Un vrai manque : les sauvegardes nocturnes sont écrites dans un seau (bucket) à l'intérieur du projet, et ce seau ne conserve les objets supprimés
que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module), ne comptez donc pas
dessus une fois que vous avez supprimé le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si
vous avez personnalisé GoToSocial et que vous souhaitez conserver ce travail, copiez une sauvegarde à l'extérieur (sur Google Drive ou dans un
bucket en dehors du projet) avant la suppression. Pour une installation par défaut sans élément irremplaçable,
cela n'a pas d'importance.

### Ne payer que pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois les 30 jours écoulés sur un projet géré par RAD, il n'y a pas de pause gratuite —
la suppression supprime définitivement les ressources, et ramener GoToSocial signifie tout redéployer
depuis le début. Cela coûte 110 crédits (les frais de module ; les builds sont inclus).

La suppression ne fait faire des économies que si GoToSocial devait autrement rester inutilisé assez longtemps pour compenser ce
coût de redéploiement par rapport à son propre coût de fonctionnement — pour GoToSocial, c'est environ 4 jours ou
plus. La majeure partie de ce coût de fonctionnement provient généralement de la base de données (et, lorsque ce module en utilise une, de la machine virtuelle du serveur de fichiers partagé ou du cluster GKE) — ceux-ci ne s'arrêtent que lorsque plus rien d'autre dans le projet ne les utilise, donc supprimer cette application alors qu'une autre partage le projet ne permet d'économiser que sa propre part de calcul.

Conservez d'abord les données : les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui,
copiez donc la dernière sauvegarde avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

Sessions de lab, pour la formation : un formateur anime une session pour une classe. Chaque participant obtient
l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans le cadre d'un quota défini par
le formateur. Alternativement, le formateur crée un environnement partagé pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour lui-même.
Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.

Environnements gérés, pour les sociétés de conseil : un partenaire exécute l'application pour un client à partir d'un
portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le solde du portefeuille faibli,
la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le
partenaire cède le projet et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR,
par carte, virement bancaire ou paiement mobile.

**Sources (8 octobre 2026) :** Prix publics de l'API Google Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les frais propres de RAD et les estimations de crédits quotidiens ; [documentation de Google sur la suppression et la restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les affirmations concernant la pause et la restauration.

## 1. Vue d'ensemble {#1-overview}

GoToSocial s'exécute en tant que conteneur binaire Go unique sur Cloud Run v2, déployé
directement à partir de l'image officielle `docker.io/superseriousbusiness/gotosocial`
— aucun build personnalisé. Le déploiement relie un ensemble ciblé de services
Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Binaire Go sur le port 8080, 2 vCPU / 4 Go par défaut ; mise à l'échelle automatique sans serveur (serverless) ; **`max_instance_count` fixé rigidement à 1** |
| Base de données | Cloud SQL pour PostgreSQL 15 | Requis — fixé à `POSTGRES_15` ; MySQL non pris en charge. Base de données créée avec le tri (collation) obligatoire `LC_COLLATE='C' LC_CTYPE='C'` |
| Stockage d'objets | Cloud Storage | Un bucket `storage` + un compte de service HMAC dédié, consommé inconditionnellement via le client natif compatible S3 de GoToSocial — aucun montage GCS FUSE |
| Secrets | Secret Manager | Paire de clés d'accès/secrètes HMAC S3 générées automatiquement `SUPERUSER_PASSWORD` ; mot de passe de base de données |
| Trafic entrant | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé via Cloud Armor |

**Valeurs par défaut judicieuses utiles à connaître d'emblée :**

- **PostgreSQL 15 avec le tri `C` est obligatoire.** `database_type =
  "POSTGRES_15"` est la valeur par défaut, et le mécanisme `validation.tf` de `GoToSocial_CloudRun`
  rejette tout `database_type` non-Postgres au moment de l'évaluation (plan time). Le job `db-init`
  crée en outre la base de données avec `LC_COLLATE='C' LC_CTYPE='C'` —
  GoToSocial refuse de démarrer avec tout autre tri (collation).
- **Image précompilée, non personnalisée.** `container_image_source = "prebuilt"`
  déploie `docker.io/superseriousbusiness/gotosocial` directement. Le dépôt
  amont (upstream) de GoToSocial a migré vers Codeberg, mais le registre de conteneurs
  sur lequel il publie reste Docker Hub. Aucun wrapper de point d'entrée n'est nécessaire —
  la configuration s'effectue entièrement via des variables d'environnement discrètes `GTS_*`
  que le binaire lit nativement.
- **Aucun job de migration.** GoToSocial crée et met à niveau son propre schéma
  automatiquement à chaque démarrage ; `db-init` prépare uniquement
  la base de données en collation C et le rôle.
- **`max_instance_count` est fixé rigidement à 1.** Le cache en mémoire
  de GoToSocial n'a aucune synchronisation inter-instances ; l'amont ne prend pas en charge
  plusieurs instances sur la même base de données/stockage. `min_instance_count = 0`
  (mise à l'échelle à zéro) est sûr — la contrainte d'instance unique concerne
  la concurrence, pas la conservation de l'état (warmth) entre les redémarrages.
- **Cloud SQL est joint via TCP chiffré sur l'IP privée, et non via un socket Unix.**
  Le mécanisme `db_host_env_var_name` de `App_CloudRun` remplace toujours l'adresse IP privée brute de Cloud SQL (et non le chemin de socket `DB_HOST`
  que Cloud Run résout par ailleurs), de sorte que `GTS_DB_TLS_MODE` est remplacé par `"enable"`
  (chiffrer sans vérifier) plutôt que par le choix correct pour GKE `"disable"` — voir
  la section 3 et le tableau des pièges.
- **Aucun montage GCS FUSE.** Le stockage des médias, avatars et pièces jointes utilise le client
  natif compatible S3 de GoToSocial pointant vers le point de terminaison XML d'interopérabilité S3 de GCS via
  un compte de service HMAC dédié — et non un montage de système de fichiers.
- **Les sondes de santé sont TCP, et non HTTP.** Les points de terminaison `/readyz`/`/livez` de GoToSocial
  rejettent toute requête ne comportant pas d'en-tête `User-Agent` avec une
  réponse anti-robot `418` — ni la sonde HTTP de Cloud Run ni un
  `curl` brut n'en envoient. La sonde de vivacité (liveness) est entièrement désactivée sur Cloud Run (son API rejette catégoriquement une sonde de vivacité sur socket TCP) ; seule la sonde de démarrage (startup) contrôle le trafic.
- **Aucun compte administrateur n'existe tant que vous ne déclenchez pas manuellement `admin-create`.**
  GoToSocial n'a pas de flux d'inscription Web pour le premier compte. Voir la section 3 et le tableau des pièges.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms des services
et des ressources sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service GoToSocial {#a-cloud-run--the-gotosocial-service}

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux
  et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement
d'exécution et la répartition du trafic.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

GoToSocial stocke toutes les données de l'application (comptes, statuts, abonnements, métadonnées de médias)
dans une instance Cloud SQL pour PostgreSQL 15 gérée, créée avec le
tri obligatoire `C` par le job `db-init`. Le service se connecte via
TCP chiffré à l'IP privée de l'instance (voir la section 3 pour comprendre pourquoi, contrairement à la plupart
des applications Cloud Run de ce catalogue, il ne s'agit *pas* d'une connexion par socket Unix).

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT" --filter="name~gotosocial"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les
[Sorties](#5-outputs). Consultez [App_CloudRun](App_CloudRun.md) pour le modèle
de connexion, les sauvegardes et la rotation des mots de passe.

### C. Cloud Storage — médias, avatars, pièces jointes {#c-cloud-storage--media-avatars-attachments}

Un bucket **Cloud Storage** dédié (suffixe `storage`) et un compte de service
détenant une **clé HMAC** sont provisionnés automatiquement, accordant au CS de stockage
l'accès `roles/storage.objectAdmin` sur le bucket. Contrairement au stockage S3 optionnel
observé ailleurs dans ce catalogue, GoToSocial écrit dans ce bucket inconditionnellement
dès le premier démarrage — `GTS_STORAGE_BACKEND=s3` n'est pas facultatif.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~gotosocial"
  gcloud storage ls gs://<storage-bucket>/
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les options GCS Fuse (non utilisées ici) et CMEK.

### D. Secret Manager {#d-secret-manager}

Le conteneur principal de GoToSocial lit `SUPERUSER_PASSWORD` (uniquement via le
job `admin-create`, et non par le serveur en cours d'exécution), `GTS_STORAGE_S3_ACCESS_KEY` et
`GTS_STORAGE_S3_SECRET_KEY` en tant que variables d'environnement basées sur des secrets. Le
mot de passe de la base de données est géré séparément par le socle.

- **Console :** Sécurité (Security) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~gotosocial"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation, et
[GoToSocial_Common](GoToSocial_Common.md) §2 pour comprendre pourquoi ces secrets transitent
par `secret_ids`/`module_secret_env_vars`, et non par le champ (obsolète) `secret_environment_variables`
de l'objet de configuration spécifique à l'application.

### E. Réseau et trafic entrant {#e-networking--ingress}

Le service est accessible via son URL `run.app` par défaut (`ingress_settings
= "all"`, requis pour la fédération ActivityPub publique). Un équilibreur
de charge HTTPS externe avec un domaine personnalisé, Cloud CDN et Cloud Armor peut être superposé.

- **Console :** Cloud Run (URL du service) ; Services réseau (Network services) → Équilibrage de charge (Load balancing).
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md).

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les journaux des conteneurs affluent vers Cloud Logging ; les métriques de Cloud Run et Cloud SQL affluent vers
Cloud Monitoring, avec des tests de disponibilité (uptime checks) et des politiques d'alerte optionnels.

- **Console :** Journaux (Logging) → Explorateur de journaux (Logs Explorer) ; Surveillance (Monitoring) → Tableaux de bord (Dashboards) / Alertes (Alerting).
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application GoToSocial {#3-gotosocial-application-behaviour}

- **Configuration de la base de données lors du premier déploiement.** Le job `db-init` exécute
  `scripts/db-init.sh` en utilisant `postgres:15-alpine`. Il attend que Cloud SQL
  accepte les connexions, puis crée de manière idempotente le rôle d'application et la
  base de données avec `LC_COLLATE='C' LC_CTYPE='C'` (GoToSocial refuse de démarrer
  dans le cas contraire), accorde les privilèges et se termine. Peut être relancé en toute sécurité
  (`execute_on_apply = true`, `max_retries = 3`).
- **Aucun job de migration séparé.** GoToSocial migre son propre schéma
  automatiquement à chaque démarrage du serveur.
- **Le compte administrateur nécessite un déclenchement manuel — c'est le piège numéro un**
  auxquels sont confrontés les opérateurs de ce module. GoToSocial n'a pas de flux d'inscription basé sur le Web et aucun point de terminaison REST pour le tout premier compte — tout se fait uniquement via la ligne de commande (CLI) (`gotosocial admin account create` / `admin account promote`).
  Confirmé en conditions réelles : la CLI génère une panique avec `NewSignup: instance application not
  yet created, run the server at least once before creating users` à moins que le
  processus du serveur principal n'ait déjà démarré avec succès au moins une fois. Les jobs d'initialisation de Cloud Run s'exécutent toujours *avant* même que la première révision du service n'existe, de sorte que `admin-create` est créé avec `execute_on_apply = false`
  par conception — il ne peut pas réussir lors du job initial `apply`. Une fois que le service
  est confirmé sain (voir la tâche 2 du lab), déclenchez-le manuellement :
  ```bash
  gcloud run jobs execute <service-name>-admin-create --region "$REGION" --project "$PROJECT" --wait
  ```
  Si quelqu'un a tenté de se connecter avant l'exécution du job, le serveur se souvient qu'« un tel utilisateur n'existe pas » et refuse même
  le bon mot de passe jusqu'à son redémarrage. Une nouvelle révision le redémarre :
  ```bash
  gcloud run services update <service-name> --region "$REGION" --project "$PROJECT" --update-env-vars=RESTARTED="$(date +%s)"
  ```
  La mise à jour suivante du déploiement supprime à nouveau cette variable.
  Récupérez le mot de passe généré :
  ```bash
  SECRET=$(gcloud secrets list --project "$PROJECT" --filter="name~superuser-password" --format="value(name)")
  gcloud secrets versions access latest --secret="$SECRET" --project "$PROJECT"
  ```
- **`GTS_DB_TLS_MODE` est `"enable"` sur Cloud Run, et non `"disable"` ou
  `"require"` — une réelle asymétrie au niveau du Socle.** L'implémentation `db_host_env_var_name`
  de `App_CloudRun` remplace toujours l'**adresse IP privée** brute de Cloud SQL
  (`local.db_internal_ip`), et non le chemin de socket `DB_HOST`
  que Cloud Run résout par ailleurs — malgré le nom/la description de la variable
  impliquant « host ». (L'équivalent de `App_GKE` est plus malin : il privilégie l'adresse de bouclage `127.0.0.1` du conteneur d'accompagnement (sidecar) cloud-sql-proxy, de sorte que GKE conserve correctement
  `"disable"`.) Une connexion TCP par IP privée brute vers Cloud SQL nécessite
  un chiffrement, de sorte que le simple `"disable"` échoue (« no encryption »). `"require"` n'est
  *pas* non plus la solution — il a été confirmé en conditions réelles qu'il exige une vérification complète du certificat (la documentation propre de GoToSocial : `"require"` = « un certificat valide
  doit être présenté »), ce qui échoue face au certificat de Cloud SQL (« x509: cannot
  validate certificate ... doesn't contain any IP SANs »). `"enable"` est
  correct — la documentation de GoToSocial confirme que cela signifie « TLS sera tenté, mais le
  certificat de base de données ne sera pas vérifié » (la sémantique classique libpq
  de `sslmode=require`-plutôt-que-`verify-full`). `gotosocial.tf` définit cette
  surcharge via `module_env_vars`.
- **Chemin de santé — TCP uniquement, et pourquoi `curl` nécessite un `User-Agent`.** GoToSocial
  sert de véritables points de terminaison `/readyz` non authentifiés (base de données `SELECT`, 500 en cas d'échec) et
  `/livez` (200 simple), mais tous deux rejettent toute requête sans en-tête
  `User-Agent` avec une réponse `418 I'm a teapot` — confirmé en conditions réelles :
  `{"error": "I'm a teapot: no user-agent sent with request"}`. Ni la sonde HTTP de Cloud
  Run ni un `curl` brut n'en envoient, de sorte que **chaque** commande
  de vérification manuelle sur cette application nécessite un indicateur explicite `-A`/`--user-agent` :
  ```bash
  curl -A "gotosocial-check/1.0" -s "$SERVICE_URL/readyz"
  ```
  La sonde de démarrage (startup) est en TCP sur le port 8080 ; la sonde de vivacité (liveness) est désactivée
  totalement (l'API de Cloud Run rejette catégoriquement une sonde de vivacité sur socket TCP).
- **Propagation IAM du stockage.** GoToSocial génère une panique au démarrage s'il ne peut pas joindre
  son backend de stockage S3. L'attribution `roles/storage.objectAdmin` du CS de stockage
  est câblée sur la propre sortie `storage_buckets` du Socle (et non sur une sortie
  globalement propre au module `depends_on`, ce qui créerait un interblocage) — mais un premier déploiement
  frais peut tout de même voir le tout premier démarrage du conteneur en concurrence avec le délai de propagation de ~1 à 2 minutes de l'attribution IAM. C'est un nouvel essai ponctuel attendu et normal, et non un bug.
- **Inspecter les jobs d'initialisation et la configuration en cours d'exécution :**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <db-init-job-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions describe <revision-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement
(en correspondance avec l'étiquette `{{UIMeta group=N}}` de chaque variable dans `variables.tf`). Seuls
les paramètres spécifiques ou notables pour GoToSocial sont répertoriés ; chaque autre entrée
est héritée de [App_CloudRun](App_CloudRun.md) avec son comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. Utilisez une valeur distincte (ex. : `cr`) de toute variante GKE co-déployée (ex. : `gke`) — un locataire (tenant) CR+GKE identique entrerait en collision sur le nom du service, les secrets et les buckets. |
| `support_users` | `[]` | Adresses e-mail disposant d'un accès au projet et recevant les alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes (labels) appliquées à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `gotosocial` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | `GoToSocial` | Nom lisible par l'homme affiché dans la console. |
| `description` | `GoToSocial — a lightweight, self-hosted ActivityPub/Fediverse server` | Description du service. |
| `application_version` | `latest` | Tag de l'image Docker Hub. |
| `host` | `""` | `GTS_HOST` — le domaine public. Vide : le site utilise l'adresse que le déploiement obtient par lui-même, et la connexion fonctionne. Le nom est intégré dans chaque compte et chaque publication, alors définissez votre vrai domaine **avant** la production ; il ne pourra pas être modifié ultérieurement. Un site toujours sur l'ancienne valeur par défaut `gotosocial.local`, où personne ne pouvait se connecter, prend sa propre adresse lors de la mise à jour suivante. |
| `account_domain` | `""` | `GTS_ACCOUNT_DOMAIN` — domaine de poignée (handle) de vanité optionnel, distinct de `host`. Par défaut à `host` lorsqu'il est vide. Même risque d'immuabilité. |

### Groupe 4 — Exécution et mise à l'échelle (Runtime & Scaling) {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner l'infrastructure uniquement. |
| `container_image_source` | `prebuilt` | Déploie directement l'image Docker Hub officielle. `custom` est pris en charge mais inutile — GoToSocial n'a pas besoin de wrapper. |
| `container_image` | `""` | Surcharge l'URI de l'image ; laissez vide pour utiliser l'image GoToSocial par défaut. |
| `cpu_limit` | `2000m` | 2 vCPU par instance. |
| `memory_limit` | `4Gi` | Mémoire par instance. |
| `min_instance_count` | `0` | `0` active la mise à l'échelle à zéro (scale-to-zero) — sans danger pour GoToSocial (contrainte de concurrence, pas de conservation d'état). |
| `max_instance_count` | `1` | **Plafond architectural strict** — le cache en mémoire de GoToSocial n'a aucune synchronisation inter-instances. Ne pas augmenter. |
| `container_port` | `8080` | Valeur par défaut native `GTS_PORT` de GoToSocial. |
| `cpu_always_allocated` | `false` | Facturation basée sur les requêtes — le noyau requête/réponse de GoToSocial n'a aucun processus de travailleur en arrière-plan nécessitant du processeur entre les requêtes. |
| `execution_environment` | `gen2` | Gen2 requis pour les montages GCS Fuse/NFS (inutilisés par la configuration par défaut de GoToSocial, mais cohérent avec le catalogue). |
| `timeout_seconds` | `300` | Durée maximale des requêtes (0 à 3600 secondes). |
| `enable_cloudsql_volume` | `true` | Injecte le montage du socket Cloud SQL Auth Proxy, bien que GoToSocial se connecte via TCP à l'IP privée dans tous les cas (voir la section 3) — le montage n'est pas utilisé par le chemin de base de données de cette application mais reste inoffensif s'il est activé. |
| `enable_image_mirroring` | `true` | Met en miroir l'image Docker Hub dans Artifact Registry (évite les limites de taux de téléchargement de Docker Hub). |

### Groupe 5 — Accès, réseau {#group-5--access-networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Requis — la fédération et l'accès client nécessitent tous deux une accessibilité publique. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Achemine uniquement le trafic RFC 1918 via le VPC. |
| `enable_iap` | `false` | Exige une connexion Google. **Bloque la fédération** — approprié uniquement pour une instance entièrement privée. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder via IAP. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Variables d'environnement en texte clair fusionnées dans les valeurs par défaut de `GoToSocial_Common`. |
| `secret_environment_variables` | `{}` | Références de secrets destinées aux opérateurs — distinctes et à ne pas confondre avec le mécanisme `secret_ids` que `GoToSocial_Common` utilise lui-même (voir [GoToSocial_Common](GoToSocial_Common.md) §2). |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence des notifications de rotation de Secret Manager. |

### Groupe 7 — Sauvegarde et restauration (Backup & Restore) {#group-7--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; à augmenter pour la production. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | options de restauration | Restaurer à partir d'une sauvegarde lors du déploiement. |

### Groupe 8 — CI/CD et Binary Authorization {#group-8--cicd--binary-authorization}

Intégration standard Cloud Build / Cloud Deploy d'App_CloudRun — consultez
[App_CloudRun](App_CloudRun.md).

### Groupe 9 — Scripts SQL personnalisés {#group-9--custom-sql-scripts}

Exécution standard de scripts SQL personnalisés d'App_CloudRun — consultez
[App_CloudRun](App_CloudRun.md).

### Groupe 10 — Équilibreur de charge, CDN et rétention d'images {#group-10--load-balancer-cdn--image-retention}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provisionne un LB HTTPS global + WAF Cloud Armor. |
| `application_domains` | `[]` | Noms de domaine personnalisés — doivent correspondre à `host`. |
| `enable_cdn` | `false` | Active Cloud CDN sur le backend du LB HTTPS — utile pour la diffusion de médias. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(défini)_ | Politique de nettoyage d'Artifact Registry. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Crée des buckets GCS — `gotosocial.tf` fournit le véritable bucket `storage` via la sortie de `GoToSocial_Common`, remplaçant la valeur par défaut générique `data` de cette variable. |
| `enable_nfs` | `false` | Provisionne Filestore. **Non utilisé par GoToSocial** — le stockage des médias s'effectue via le client S3 natif, et non via un montage. |
| `gcs_volumes` | `[]` | montages de volumes GCS Fuse. Non utilisé par défaut. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | **Validé par le plan** — `validation.tf` rejette tout ce qui n'est pas PostgreSQL 13/14/15 ou `NONE`. |
| `db_name` | `gotosocial` | La base de données réellement créée (avec la collation `C`) et injectée en tant que `GTS_DB_DATABASE`. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `gotosocial` | Le rôle réellement créé et injecté en tant que `GTS_DB_USER` ; mot de passe généré automatiquement dans Secret Manager. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16 à 64). |
| `db_host_env_var_name` / `db_port_env_var_name` / `db_user_env_var_name` / `db_name_env_var_name` / `db_password_env_var_name` | `GTS_DB_ADDRESS` / `GTS_DB_PORT` / `GTS_DB_USER` / `GTS_DB_DATABASE` / `GTS_DB_PASSWORD` | **Définis par `main.tf`, et non laissés à leurs valeurs par défaut de variables génériques vides** — c'est le mécanisme qui permet au binaire GoToSocial de lire ses propres noms `GTS_DB_*` tout en récupérant les valeurs de la génération standard `DB_*` du Socle. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laissez vide pour utiliser la paire intégrée `db-init` + `admin-create` fournie par `GoToSocial_Common`. |
| `cron_jobs` | `[]` | Aucune tâche récurrente planifiée par la plateforme n'est définie pour GoToSocial. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | TCP, `/readyz` (chemin d'information uniquement), `initial_delay_seconds=15`, `failure_threshold=10` | Le seul type de sonde qui fonctionne avec les points de terminaison de santé de GoToSocial protégés par l'en-tête User-Agent. |
| `liveness_probe` | `enabled = false` | Désactivé — l'API de Cloud Run rejette catégoriquement les sondes de vivacité TCP ; seule la sonde de démarrage contrôle le trafic. |
| `startup_probe_config` / `health_check_config` | HTTP `/`, divers | Sondes structurées alternatives ; remplacées par `startup_probe`/`liveness_probe` ci-dessus pour ce module. |
| `uptime_check_config` | `{ enabled=false, path="/" }` | Test de disponibilité (uptime check) Cloud Monitoring ; désactivé par défaut (nécessiterait également un vérificateur envoyant `User-Agent` pour réussir sur `/readyz`/`/livez` — un simple test `/` est le choix par défaut le plus sûr ici). |

### Groupe 21 — Redis {#group-21--redis}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | GoToSocial n'a aucune dépendance envers Redis — son cache est en mémoire. Laissez `false`. |

### Groupe 22 — VPC Service Controls et journaux d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés (Cloud Audit Logs). |

---

## 5. Sorties {#5-outputs}

Renvoyées en cas de déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région où s'exécute le service. |
| `load_balancer_ip` / `load_balancer_url` | IP / URL du répartiteur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données / utilisateur de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (l'IP privée Cloud SQL sur Cloud Run) / port. |
| `storage_buckets` | Buckets Cloud Storage créés (le bucket de médias `storage`). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs d'installation (`db-init`, `admin-create`). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et statut CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (connectez-vous avec admin@example.com ; le compte est admin). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation au plan héritée.** Ce module transmet sa configuration au moteur de socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* lors du plan. `GoToSocial_CloudRun` ajoute lui-même des contrôles `validation.tf` pour `min_instance_count > max_instance_count`, Redis activé sans hôte, et `database_type` hors de PostgreSQL. Par conséquent, contrairement à certains modules de ce catalogue, l'erreur MySQL **est** détectée ici au moment du plan, et non pas seulement à l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `host` (`GTS_HOST`) | Définissez votre domaine réel avant le premier déploiement | Critique | Intégré dans l'URI de chaque acteur/objet ActivityPub lors de sa création ; le modifier après l'existence de vrais comptes/posts rompt la fédération pour tout ce qui a été créé sous l'ancienne valeur. |
| `max_instance_count` | `1` (ne pas augmenter) | Critique | Le cache en mémoire de GoToSocial ne dispose d'aucune synchronisation inter-instances ; l'amont ne prend pas en charge plusieurs instances sur la même base de données / stockage — augmenter cette valeur entraîne une incohérence des données et du cache, et pas seulement un surcoût. |
| `GTS_DB_TLS_MODE` | `enable` (défini automatiquement par `gotosocial.tf`, ne pas remplacer par `disable`/`require`) | Critique | `disable` échoue purement et simplement sur le chemin TCP à IP privée de Cloud SQL sur Cloud Run (pas de chiffrement) ; `require` échoue à la vérification du certificat par rapport au certificat Cloud SQL (pas de SAN IP) — seul `enable` (chiffrer sans vérifier) fonctionne ici. |
| `database_type` | `POSTGRES_15` | Critique | Validé au moment du plan par les propres `validation.tf` de `GoToSocial_CloudRun` — MySQL/SQL Server sont rejetés avant l'apply, contrairement à d'autres modules de ce catalogue. |
| Câblage IAM du stockage (`google_storage_bucket_iam_member`) | Laisser tel quel (référence `module.app_cloudrun.storage_buckets["storage"]`) | Critique | GoToSocial panique au démarrage sans accès S3. Une alternative `depends_on = [module.app_cloudrun]` entraînerait un interblocage du déploiement avec sa propre dépendance IAM préalable. |
| Sondes de santé (`startup_probe`/`liveness_probe`) | Laisser `type = "TCP"` | Élevé | Les `/readyz`/`/livez` de GoToSocial rejettent toute requête sans en-tête `User-Agent` (`418`) ; basculer vers `type = "HTTP"` fait échouer la sonde indéfiniment quel que soit le chemin, car la sonde Cloud Run n'envoie jamais cet en-tête. |
| Job `admin-create` | Déclencher manuellement après le déploiement | Élevé | GoToSocial ne dispose d'aucun flux d'inscription web pour le premier compte, et le job ne peut pas s'exécuter au moment de l'apply sur Cloud Run (les jobs d'initialisation précèdent toujours la première révision) — ignorer cette étape laisse l'instance sans aucun identifiant administrateur utilisable. |
| `curl` / tests de santé manuels | Transmettre toujours `-A "<agent>"` | Moyen | Les requêtes `curl` nues (et la plupart des clients/moniteurs HTTP par défaut) obtiennent `418 I'm a teapot` de la barrière anti-aspirateur User-Agent de GoToSocial, même sur les points de terminaison « non authentifiés » — ce qui peut facilement être interprété à tort comme une panne. |
| `enable_redis` | `false` (par défaut) | Faible | GoToSocial n'a aucune dépendance Redis ; laisser cette option `true` n'a aucun effet fonctionnel mais ajoute une configuration de dépendance NFS inutile. |
| `db_host_env_var_name` / `db_port_env_var_name` / `db_user_env_var_name` / `db_name_env_var_name` / `db_password_env_var_name` | Laisser tel quel (alias `GTS_DB_*` définis dans `main.tf`) | Critique | C'est ce qui permet au binaire de GoToSocial de lire les informations de connexion à la base de données du socle — les remplacer rompt complètement la connexion à la base de données. |
| `enable_iap` | `false` pour une instance publique | Moyen | IAP bloque le trafic de fédération ActivityPub non authentifié — uniquement approprié pour une instance entièrement privée ou de test. |
| Propagation IAM du stockage au premier déploiement | Prévoir une éventuelle nouvelle tentative unique | Faible | Le tout premier démarrage de conteneur d'un déploiement frais peut entrer en concurrence avec la propagation de l'attribution IAM du compte de service de stockage (~1 à 2 minutes) ; l'application récupère lors de la révision/tentative suivante sans qu'aucun changement de configuration ne soit nécessaire. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité du service, mise à l'échelle et concurrence, trafic entrant et répartition de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_CloudRun](App_CloudRun.md)**. La configuration d'application spécifique à GoToSocial partagée avec la variante GKE (secrets, les jobs `db-init`/`admin-create` et le compte de service de stockage) est définie dans **[GoToSocial_Common](GoToSocial_Common.md)** (code source du module : `modules/GoToSocial_Common`).

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : GoToSocial sur Cloud Run](../labs/GoToSocial_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [GoToSocial sur GKE Autopilot](GoToSocial_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [GoToSocial Common — Configuration d'application partagée](GoToSocial_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Ghost sur Google Cloud Run](Ghost_CloudRun.md), [Castopod sur Google Cloud Run](Castopod_CloudRun.md), [PeerTube sur Google Cloud Run](PeerTube_CloudRun.md), [WriteFreely sur Google Cloud Run](WriteFreely_CloudRun.md) dans la solution **Créateur et publication de médias**.
