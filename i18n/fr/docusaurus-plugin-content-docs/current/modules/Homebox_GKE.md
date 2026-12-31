---
title: "Homebox sur GKE Autopilot"
description: "Référence de configuration pour déployer Homebox sur GKE Autopilot avec le module RAD — variables, architecture, mise en réseau et exploitation."
---

<!-- translated-from: docs/modules/Homebox_GKE.md @ 2ea88681 sha256:7013edafb347 -->

# Homebox sur GKE Autopilot {#homebox-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Homebox_GKE.png" alt="Homebox on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Homebox est un système open source auto-hébergé d'inventaire et d'organisation pour la maison, doté d'un backend d'API REST en Go (de type Echo, Ent ORM) et d'un frontend Vue 3/Nuxt servi de manière intégrée depuis le même binaire — suivez vos objets, ajoutez des photos et organisez par emplacement. Ce module déploie Homebox sur **GKE Autopilot** au-dessus du socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Homebox ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du module socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Homebox sur RAD et comment cela se compare {#what-homebox-costs-on-rad-and-how-that-compares}

**Exécuter Homebox sur un réplica GKE Autopilot dans votre propre projet Google Cloud coûte environ 91,31 $/mois en frais Google Cloud**, en plus d'une redevance de module RAD unique de 40 crédits facturée une seule fois au moment du déploiement. Homebox est une petite application d'inventaire domestique s'appuyant sur une base de données Postgres modeste — il n'existe pas de solution SaaS commerciale hébergée pour ce projet open source exact auquel la comparer. Dans un projet géré par RAD, la redevance de module baisse à 36 crédits (10 % de moins) et le coût d'exécution est facturé à l'heure en crédits au lieu d'être facturé directement par Google — voir [Mettre en pause gratuitement : supprimer un projet géré par RAD et le restaurer en cas de besoin](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous pour l'avantage unique d'un projet géré par RAD qu'un VPS auto-hébergé ne peut égaler —, ou consultez le [guide Cloud Run](Homebox_CloudRun.md) pour découvrir l'option la plus économique.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Propre projet | Projet géré par RAD |
|---|---|---|
| Redevance de module (unique) | 40 crédits | 36 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (calendrier UTC) gratuites puis 2 crédits chacune, aucun frais en cas de suppression ou d'échec de build (jusqu'à 10 échecs de build par jour en UTC). Les sessions de lab et les projets clients constituent l'exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût d'exécution Google Cloud | 91,31 $/mois, facturé par Google au tarif public | ~115 crédits/jour, facturés au tarif public majoré de la marge de RAD |

Votre premier déploiement réussi sur RAD est exonéré de la redevance de module, quel que soit son montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, la redevance d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | USD/mois (tarif public Google, us-central1) |
|---|---|
| Pod GKE Autopilot, 1 vCPU / 0,5 GiB | 34,29 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, SSD de 10 Go | 51,02 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (extensions, sauvegardes) | 1,00 $ |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre unique cluster, sinon ~73 $ |
| **Total** | **91,31 $** |

*Les frais de gestion du cluster GKE sont exclus du total ci-dessus car ils sont partagés entre toutes les applications GKE du projet — 0 $ s'il s'agit de la seule, sinon environ 73 $/mois répartis entre le nombre d'applications que vous exécutez.*

### Comment cela se compare {#how-it-compares}

- Une comparaison auto-gérée : un serveur Hetzner CPX22 (2 vCPU / 4 Go) coûte environ 24 $/mois, un Droplet DigitalOcean de 2 vCPU / 4 Go coûte également 24 $/mois, et un GCP Compute Engine e2-standard-2 (2 vCPU / 8 Go) coûte environ 49 $/mois — ce qui dépasse les besoins de cette application de 1 vCPU / 0,5 GiB à elle seule, mais constitue la plus petite référence largement citée ; une catégorie de vCPU partagés moins chère l'exécuterait également confortablement.
- La plus grande partie du coût d'exécution ci-dessus correspond à l'instance Postgres dédiée, qu'un serveur auto-géré devrait également exécuter (et sauvegarder) par ses propres moyens.
- Le compromis habituel s'applique : moins cher en termes financiers sur un VPS, sauvegardes gérées et correctifs sur RAD.

### Mettre en pause gratuitement : supprimer un projet géré par RAD et le restaurer en cas de besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

C'est l'avantage phare d'un projet géré par RAD, et cela ne coûte rien pendant la mise en pause. Supprimer un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet — en utilisant la suppression douce (soft delete) récupérable de 30 jours propre à Google. Contrairement à la suppression d'un seul module, cela ne supprime **pas** Cloud SQL, une éventuelle machine virtuelle ou les ressources de calcul une par une : l'ensemble du projet s'arrête tout simplement, et rien n'est facturé pendant cette période d'attente puisque la facturation est déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après leur restauration. Par conséquent, la restauration ne peut pas être considérée comme une méthode fiable pour récupérer un projet supprimé. Avant de procéder à la suppression, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si la restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, réalisable dans un délai de 30 jours et uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et de rattacher son compte de facturation, puis vous invite à exécuter Update sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucun élément n'a été individuellement détruit, cet Update constate que les ressources sont déjà présentes — il s'agit d'une vérification et non d'une reconstruction, et un Update ne refacture jamais la redevance de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Conditions requises : vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez effectuer la restauration vous-même dans un délai de 30 jours — passé ce délai, Google supprime définitivement le projet — et la restauration est assimilée à la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours atteindre le seuil minimum du palier (100 crédits pour le palier sandbox utilisé pour la plupart des études et démos). Google indique que la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.

Une lacune réelle : les sauvegardes nocturnes sont écrites dans un bucket situé à l'intérieur du projet, et ce bucket conserve les objets supprimés pendant seulement 7 jours (suppression douce de Cloud Storage, telle que configurée par le module). Par conséquent, ne comptez pas dessus une fois que vous avez supprimé le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Homebox et que vous souhaitez conserver ce travail, copiez une sauvegarde vers l'extérieur (sur Google Drive ou dans un bucket hors du projet) avant de procéder à la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Ne payer que pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois les 30 jours écoulés sur un projet géré par RAD, il n'existe pas de mise en pause gratuite — la suppression élimine définitivement les ressources, et ramener Homebox nécessite de tout redéployer à partir de zéro. Cela coûte 40 crédits (la redevance de module ; les builds sont inclus).

La suppression ne permet de faire des économies que si Homebox devait autrement rester inutilisé assez longtemps pour amortir ce coût de redéployement par rapport à son propre coût d'exécution — pour Homebox, cela représente environ 2 jours ou plus. La majeure partie de ce coût d'exécution correspond généralement à la base de données (et, lorsque ce module en utilise un, au serveur de fichiers partagé ou au cluster GKE) — ceux-ci ne s'arrêtent que lorsque plus rien d'autre dans le projet ne les utilise. Par conséquent, supprimer cette application alors qu'une autre partage le projet ne permet d'économiser que sa propre part de ressources de calcul.

Conservez d'abord vos données : les sauvegardes nocturnes vont dans un bucket situé à l'intérieur du déploiement et sont supprimées avec lui. Veillez donc à copier la dernière sauvegarde vers l'extérieur avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

Sessions de lab, pour la formation : un formateur anime une session pour une classe. Chaque participant dispose de l'application dans son propre projet Google Cloud pendant une durée de 15 minutes à 24 heures, dans la limite d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance l'ensemble des places, soit chaque participant paie pour sa propre utilisation. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.

Environnements gérés, pour les cabinets de conseil : un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il alimente, et règle la facture directement avec le client. Si le solde du portefeuille s'épuise, la facturation s'interrompt et les données sont conservées, de sorte que personne ne reçoit de facturation inattendue. À la fin, le partenaire transfère le projet et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou paiement mobile.

**Sources (8 octobre 2026) :** Prix publics de l'API Google Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les tarifs propres de RAD et les estimations de crédits journaliers ; [documentation Google sur la suppression et la restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les affirmations concernant la pause et la restauration.

## 1. Vue d'ensemble {#1-overview}

Homebox s'exécute sous la forme d'un unique binaire Go (API + frontend intégré) — un seul pod, sans aucun sidecar hormis le proxy Cloud SQL Auth. Le déploiement associe un ensemble réduit et ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Pod Go/Echo, 1 vCPU / 512 MiB par défaut |
| Base de données | Cloud SQL pour PostgreSQL 15 | Homebox lit des variables d'environnement discrètes `HBOX_DATABASE_*`, et non une DSN construite |
| Stockage objet | Cloud Storage | Un bucket `data` est créé pour les photos/pièces jointes d'articles et monté automatiquement sur `/data` |
| Cache & file d'attente | aucun | Homebox n'a aucune dépendance envers Redis ou une file d'attente |
| Secrets | Secret Manager | Mot de passe de base de données plus `HBOX_AUTH_API_KEY_PEPPER` (un secret réel consommé par l'application) |
| Ingress | Cloud Load Balancing | LoadBalancer externe, domaine personnalisé facultatif + certificat géré |

**Valeurs par défaut judicieuses à connaître dès le départ :**

- **PostgreSQL est le moteur standardisé.** `Homebox_Common` fixe `database_type = "POSTGRES_15"` et définit explicitement `HBOX_DATABASE_DRIVER=postgres`.
- **Aucun build de conteneur personnalisé.** L'image préconstruite officielle (`ghcr.io/sysadminsmedia/homebox`) est utilisée directement.
- **Le premier compte est créé avant que le site ne soit public.** Sur un site sans aucun compte, le script de démarrage crée le compte `admin_email` (par défaut `admin@example.com`) avec le mot de passe généré issu du secret Secret Manager se terminant par `-admin-password`. Les comptes existants ne sont jamais modifiés ; s'ils ne peuvent pas être lus, le serveur web ne démarre pas. L'inscription est fermée sur un nouveau site ; un site existant conserve son paramètre. L'entrée `registration` détermine ce comportement : `auto`, `open` ou `closed`. Les utilisateurs peuvent toujours s'inscrire via un lien d'invitation.
- **`workload_type = "Deployment"`, et non `StatefulSet`.** Homebox ne conserve aucun état local au-delà de ce qui se trouve déjà dans Cloud SQL — aucun PVC ni montage NFS requis.
- **Les photos d'articles sont persistées par défaut.** `Homebox_Common` déclare une entrée `gcs_volumes` qui monte le bucket GCS `data` sur `/data`, de sorte que les photos et pièces jointes d'articles importées survivent à un redémarrage de pod. Si vous activez plutôt le PVC de type bloc (`stateful_pvc_enabled = true`, monté sur `/data`), le montage GCS FUSE est automatiquement supprimé afin que les deux ne se rentrent jamais en collision.
- **Ce que contient la sauvegarde.** Par défaut, le job nocturne (`SERVICE-db-export`) sauvegarde la base de données et copie le bucket `data` dans `files/` du bucket de sauvegardes. Avec le PVC de type bloc, le site dispose d'une base de données SQL et d'un disque qui lui est propre : une planification unique, le CronJob `SERVICE-files-export`, sauvegarde d'abord la base de données, puis archive un instantané du disque sous le même nom (`backups/backup-TIME.tar.gz` et `disk-backups/backup-TIME.tar.gz`), et `SERVICE-db-export` reste suspendu. Une restauration nécessite les deux archives. Un disque de classe `standard` ne peut pas prendre d'instantané : sa base de données est sauvegardée, mais pas le disque, et l'exécution se solde par un échec en l'indiquant explicitement. Voir [App_GKE](App_GKE.md), Groupe 17. Validé sur Vaultwarden ; non exécuté sur Homebox.

---

## 2. Services Google Cloud & Comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définies.

### A. GKE Autopilot — la charge de travail Homebox {#a-gke-autopilot--the-homebox-workload}

- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  ```

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Les pods accèdent à la base de données de manière privée via le sidecar **cloud-sql-proxy** sur `127.0.0.1`.

- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

### C. Cloud Storage {#c-cloud-storage}

- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~homebox"
  ```

### D. Secret Manager {#d-secret-manager}

- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~homebox"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

### E. Réseau & ingress {#e-networking--ingress}

- **CLI :**
  ```bash
  kubectl get svc -n "$NAMESPACE" -o wide
  ```

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

- **CLI :**
  ```bash
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100 -f
  ```

---

## 3. Comportement de l'application Homebox {#3-homebox-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation exécute `create-db-and-user.sh`, créant de manière idempotente le rôle et la base de données de l'application.
- **Migrations de schémas au démarrage.** L'ORM Ent de Homebox applique automatiquement ses propres migrations internes à chaque démarrage de pod.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent `/api/v1/status` — le véritable point de terminaison d'état non authentifié de Homebox.
- **Inspecter l'exécution du job :**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<job-name>
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement de la même manière que sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Homebox sont répertoriés ; toutes les autres entrées sont héritées de [App_GKE](App_GKE.md) avec leur comportement standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `homebox` | Nom de base pour les ressources. |
| `application_version` | `latest` | Homebox publie une véritable balise `latest`. |
| `registration` | `auto` | Qui peut créer un compte. `auto` : fermé sur un nouveau site, inchangé sur un site existant. `closed` : personne ne s'inscrit. `open` : toute personne connaissant l'adresse. |
| `admin_email` | `admin@example.com` | Adresse du premier compte. Utilisé une seule fois ; définissez la vôtre. |

### Groupe 4 — Exécution & Passage à l'échelle (Runtime & Scaling) {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `container_image_source` | `custom` | `custom` ajoute le script de démarrage qui crée le premier compte d'un nouveau site. `prebuilt` exécute l'image officielle sans ce script : n'importe qui peut alors s'inscrire. |
| `container_port` | `7745` | Port par défaut natif de Homebox. |
| `min_instance_count` / `max_instance_count` | `0` / `1` | Limites de mise à l'échelle du HPA. |

### Groupe 11 — Stockage & Système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `storage_buckets` | un bucket `data` | Créé et monté automatiquement sur `/data`. |
| `stateful_pvc_enabled` | `null` (automatique, désactivé) | Facultatif. Définir `true` (avec `workload_type = "StatefulSet"`) monte un PVC de type bloc sur `/data` et supprime le montage GCS FUSE à cet endroit ; le montage de bucket par défaut persiste déjà les photos. Le disque fait alors partie de la sauvegarde si sa classe permet de prendre un instantané (pas `standard`). |

### Groupe 12 (16) — Backend de base de données {#group-12-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixé par `Homebox_Common`. |
| `db_host_env_var_name` | `HBOX_DATABASE_HOST` | Fait correspondre le paramètre de la plateforme `DB_HOST` au nom attendu par Homebox. |
| `db_user_env_var_name` | `HBOX_DATABASE_USERNAME` | Fait correspondre `DB_USER`. |
| `db_password_env_var_name` | `HBOX_DATABASE_PASSWORD` | Fait correspondre `DB_PASSWORD`. |
| `db_name_env_var_name` | `HBOX_DATABASE_DATABASE` | Fait correspondre `DB_NAME`. |
| `db_port_env_var_name` | `HBOX_DATABASE_PORT` | Fait correspondre `DB_PORT`. |

### Groupe 14 — Observabilité & Santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe_config` / `health_check_config` | HTTP `/api/v1/status` | Les sondes ciblent le véritable point de terminaison d'état de Homebox. |

---

### Groupe 17 — Sauvegarde & Restauration {#group-17--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site dans lequel vous restaurez : les clés du site qui a effectué la sauvegarde. Voir ci-dessous. |

**Clés après une restauration.** Une partie de ce que conserve cette application dépend d'une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` la nomme) — `HBOX_AUTH_API_KEY_PEPPER` : une valeur de vérification de chaque clé d'API, de sorte que les clés créées avant cessent de fonctionner sous une autre clé. Elle ne figure pas dans une sauvegarde. Chaque sauvegarde la mentionne dans son journal. Une restauration ne s'arrête pas à cause d'elle : avec une autre clé, tout le reste est présent, seule cette partie manque. Conservez la valeur là où vous gardez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { HBOX_AUTH_API_KEY_PEPPER = "..." }`. Une clé n'est attribuée que lors de la création du secret du site ; sur un site existant, le paramètre ne change rien. Détails : le guide App_GKE, section « Clés après une restauration ».

## 5. Sorties {#5-outputs}

| Sortie | Description |
|---|---|
| `service_name` / `service_url` / `service_external_ip` | Identité et adresse du Service Kubernetes. |
| `database_instance_name` / `database_name` / `database_user` / `database_host` / `database_port` | Détails de connexion Cloud SQL. |
| `storage_buckets` | Le bucket `data` pour les photos et pièces jointes d'articles. |
| `kubernetes_ready` | Indique si la charge de travail a atteint l'état Ready. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe administrateur généré (connectez-vous avec admin_email, par défaut admin@example.com). |

---

## 6. Pièges de configuration & Valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `application_database_name` / `application_database_user` | Dééfini une fois | Critique | Immuable après le premier déploiement ; renommer recrée la base de données / l'utilisateur et détruit toutes les données. |
| `container_image_source` | `prebuilt` (par défaut) | Élevé | `"custom"` déclenche un Cloud Build inutile sans aucun Dockerfile dans ce module. |
| `registration` | `closed` | Élevé | Un site provenant d'une version de module plus ancienne maintient l'inscription ouverte tant que vous ne définissez pas ce paramètre. Vérifiez d'abord ses comptes pour y traquer des inconnus ; le premier compte dispose généralement du plus grand nombre de droits. |
| `gcs_volumes` pour les photos d'articles | Laisser vide (utiliser le montage `/data` propre au module) | **Élevé** | `Homebox_Common` monte déjà le bucket `data` sur `/data`. Vos propres `gcs_volumes` y sont ajoutés. Seule une entrée portant le même nom le remplace ; si cette entrée ne couvre pas `/data`, les nouveaux fichiers vont vers le stockage temporaire et sont perdus au redémarrage suivant. |
| Variables `db_*_env_var_name` | Conserver les valeurs par défaut spécifiques à Homebox | Critique | Les modifier ou les effacer rompt la connexion Postgres de Homebox — l'application lit `HBOX_DATABASE_*`, et non `DB_*`. |
| `HBOX_DATABASE_SSL_MODE` | `disable` (déjà défini par ce module) | Critique | Sur GKE, `DB_HOST` se résout en `127.0.0.1` (le sidecar cloud-sql-proxy), qui termine lui-même le TLS et sert du texte en clair sur l'adresse de bouclage (loopback). Le client Postgres de Homebox définit par défaut `HBOX_DATABASE_SSL_MODE` à `require` et **provoque une panique au démarrage** (`tls error: server refused TLS connection`) à moins qu'on lui indique que la connexion locale n'est pas chiffrée. `Homebox_GKE` définit ce paramètre via `module_env_vars` — ne l'effacez pas. Inutile sur Cloud Run, qui se connecte via un socket Unix (aucune négociation TLS ne s'y applique, quel que soit ce paramètre). |

---

Pour le comportement du socle mentionné tout au long de ce document — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration applicative spécifique à Homebox partagée avec la variante Cloud Run est décrite dans **[Homebox_Common](Homebox_Common.md)**.

## Guides associés {#related-guides}

- [Lab pratique : Homebox sur GKE Autopilot](../labs/Homebox_GKE.md) — déployez l'application étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Homebox sur Google Cloud Run](Homebox_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Homebox Common — Configuration applicative partagée](Homebox_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Grocy sur GKE Autopilot](Grocy_GKE.md), [Mealie sur GKE Autopilot](Mealie_GKE.md), [Wallos sur GKE Autopilot](Wallos_GKE.md), [LubeLogger sur GKE Autopilot](LubeLogger_GKE.md) dans la solution **Gestion de la maison et de la vie quotidienne** (Home & Life Management).
