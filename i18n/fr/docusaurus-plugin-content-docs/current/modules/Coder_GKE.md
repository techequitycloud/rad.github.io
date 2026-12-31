---
title: "Coder sur GKE Autopilot"
description: "Référence de configuration pour déployer Coder sur GKE Autopilot avec le module RAD — variables, architecture, mise en réseau et opérations."
---

<!-- translated-from: docs/modules/Coder_GKE.md @ 2ea88681 sha256:d66cd48326dc -->

# Coder sur GKE Autopilot {#coder-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Coder_GKE.png" alt="Coder sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Coder est une plateforme open-source auto-hébergée permettant de provisionner des environnements de développement à distance (« workspaces ») définis comme du code avec Terraform. Elle se présente sous la forme d'un unique binaire Go (`coder server`) qui dessert l'interface web/API du plan de contrôle et relaie les connexions WebSocket pour les IDE de navigateur et les sessions de terminal vers les workspaces en cours d'exécution. Ce module déploie le **plan de contrôle** Coder sur **GKE Autopilot** au-dessus du socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes. Le provisionnement de workspaces réels nécessite en outre un provisionneur configuré et une cible de calcul (par exemple, un cluster Kubernetes ou un modèle de VM cloud) configurés après le déploiement — ce module met uniquement en place le plan de contrôle.

Ce guide se concentre sur les services cloud utilisés par Coder et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, Ingress, mise à l'échelle automatique, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du module socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Coder sur RAD et comment cela se compare {#what-coder-costs-on-rad-and-how-that-compares}

**Coder sur le module GKE Autopilot de RAD coûte environ 136,37 $ par mois dans un projet Google Cloud qui vous appartient, plus des frais de module uniques de 175 crédits (17,50 $).** Coder est le plan de contrôle open-source permettant de provisionner des environnements de développement à distance définis par Terraform. Pour un coût minimal, le [guide Cloud Run](Coder_CloudRun.md) fait tourner le même Coder pour environ 167,44 $ par mois ; ne choisissez GKE ici que si Coder doit rester actif en continu, passer à l'échelle sur plusieurs pods ou s'exécuter aux côtés d'autres charges de travail Kubernetes.

Si Coder n'est nécessaire que de temps en temps — pour une démo, un essai, une charge de travail saisonnière ou d'étude —, un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, ramenant ainsi les 136,37 $ à quelques dollars par mois. Voir **Mettre en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud qui vous appartient | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une seule fois par déploiement | 175 crédits (17,50 $ au tarif de recharge) | 157,5 crédits (10 % de réduction) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civil UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **136,37 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Comptabilisé à l'heure en crédits ; RAD publie **135 crédits par jour**, soit environ 4 050 par mois (environ 405 $ au tarif de recharge ; estimé à partir des prix publics de Google et incluant les frais de cluster) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes de budget ; vous obtenez l'accès à la console, et un solde minimum acheté est conservé en réserve |

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, moins avec un abonnement. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas de deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (par défaut dans le module) | Par mois |
|---|---|
| Pod GKE Autopilot, 2 vCPU / 4 Gio | 79,35 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,00 $ |
| Cloud NAT et mise en réseau | 5,00 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre seul cluster, sinon ~73 $ |
| **Total** | **environ 136,37 $** |

### Comment cela se compare {#how-it-compares}

- Hébergez-le vous-même : un VPS exécutant le plan de contrôle Coder et PostgreSQL vous-même coûte moins cher en espèces. Dimensionné à environ 2 vCPU / 4 Gio, un VPS comparable (Hetzner ou DigitalOcean) coûte environ 24 à 48 $ par mois, ou une machine virtuelle GCP de classe `e2-standard-2` environ 49 $ — plus votre propre temps pour les sauvegardes, les correctifs de sécurité et les mises à niveau, que les services gérés Cloud SQL, Secret Manager et la surveillance de RAD prennent en charge pour vous.
- RAD ne prétend jamais être moins cher que l'infrastructure nue en termes financiers — ce n'est généralement pas le cas. La différence réside dans ce que RAD gère pour vous : les correctifs, les sauvegardes, les secrets et la surveillance, ainsi que la possibilité de mettre Coder en pause gratuitement au lieu de payer pour de la capacité inactive (voir ci-dessous).
- La majeure partie du coût d'exécution ci-dessus correspond à la base de données PostgreSQL gérée (et, le cas échéant, au serveur de fichiers partagé) — la partie qu'une comparaison avec un VPS nu oblige à exécuter et à sauvegarder manuellement.

### Mettre en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Coder s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une seconde option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer l'ensemble du projet et le restaurer dans les 30 jours pour presque rien.** Cette option convient bien mieux à un Coder dont vous n'avez besoin qu'occasionnellement qu'à une exécution en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions d'utilisation de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration. Par conséquent, la restauration ne peut pas être considérée comme un moyen fiable de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas le projet immédiatement : il le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est facturé pendant cette attente. Contrairement à la suppression d'un seul module, cela ne détruit pas les ressources Cloud SQL ou GKE Autopilot une par une — l'ensemble du projet, et tout ce qu'il contient, s'arrête simplement.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et de rattacher son compte de facturation, puis vous demande d'exécuter un **Update** sur chaque déploiement pour confirmer que tout est revenu. Étant donné que rien n'a été détruit individuellement, cet Update retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification, pas d'un rebuild, et un Update ne facture jamais les frais de module une seconde fois. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ainsi, un mois d'utilisation occasionnelle peut coûter quelques dollars, et non les 405 $ par mois nécessaires pour le maintenir en fonctionnement.** Déployez Coder, utilisez-le, supprimez le projet. Restaurez-le la prochaine fois que vous en avez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que pour les frais de module une seule fois et pour les heures où il a réellement été actif.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet apporté par vos soins dont RAD gère uniquement la facturation), et vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement. La restauration est admise de la même manière que la création d'un nouveau projet : votre solde de crédits achetés doit toujours atteindre le seuil plancher du palier (100 crédits pour le palier sandbox utilisé par la plupart des études et démos). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Un véritable manque : le bucket de sauvegarde ne survit pas.** Les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous avez supprimé le projet — même si le projet lui-même est récupérable pendant 30 jours. Si vous avez personnalisé Coder et que vous souhaitez conserver ce travail, copiez une sauvegarde (sur Google Drive ou dans un bucket en dehors du projet) avant de supprimer. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payer uniquement pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

GKE Autopilot maintient au moins un pod en cours d'exécution, de sorte qu'il ne descend jamais à zéro de lui-même. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la période de 30 jours écoulée, la façon d'arrêter de payer est de supprimer le déploiement et de le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 175 crédits (17,50 $) dans votre propre projet. La suppression ne fait réaliser des économies que si Coder devait autrement rester inutilisé pendant environ 4 jours ou plus dans votre propre projet (4,55 $ par jour), ou environ 2 jours ou plus dans un projet géré par RAD (135 crédits par jour).
- **La majeure partie du coût d'exécution provient généralement de la base de données.** Elle ne s'arrête que lorsque rien d'autre dans le projet ne l'utilise. Par conséquent, supprimer Coder alors qu'une autre application partage le projet ne permet d'économiser que la partie de calcul propre à cette application.
- **Conservez d'abord vos données.** Les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, pensez donc à copier la dernière sauvegarde avant la suppression si vous souhaitez la conserver.
- **Notez vos paramètres.** RAD ne recrée pas un déploiement supprimé pour vous ; vous saisissez à nouveau les paramètres lors du déploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur lance une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour la sienne. Tout est supprimé à la fin de la session et les crédits non utilisés sont restitués au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement ses comptes avec le client. Si le solde du portefeuille faibli, la facturation est mise en pause et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment leXAF, le XOF, le NGN, le GHS, le ZAR et le KES, par carte, virement bancaire ou mobile money.

**Sources (8 octobre 2026) :** Prix publics Google Cloud provenant de l'API Cloud Billing Catalog ; tarifs propres de RAD et estimations des crédits journaliers provenant de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de récupération de 30 jours et ce qu'elle indique sur les objets Cloud Storage sans suppression logique (soft delete). Les prix changent ; consultez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Le plan de contrôle de Coder est sans état — tout l'état, y compris ses clés de signature générées automatiquement, réside dans PostgreSQL —, de sorte que le déploiement assemble un ensemble restreint et ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Binaire Go sur le port 3000, 2 vCPU / 4 Gio par défaut, un réplica (`max_instance_count = 1`) |
| Base de données | Cloud SQL pour PostgreSQL 15 | Requis — MySQL est rejeté au moment du plan |
| Stockage d'objets | Cloud Storage | Un bucket `storage` provisionné automatiquement par `Coder_Common` |
| Secrets | Secret Manager | Mot de passe de la base de données et mot de passe généré du premier propriétaire |
| Ingress | Cloud Load Balancing | Ingress Kubernetes avec une IP statique globale réservée ; domaine personnalisé optionnel |
| Build de conteneur | Cloud Build + Artifact Registry | Enveloppe l'image amont `ghcr.io/coder/coder` avec un point d'entrée cloud |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est requis.** `database_type` utilise par défaut `POSTGRES_15` ; une validation au moment du plan dans `validation.tf` rejette tout ce qui n'est pas `POSTGRES_13`/`14`/`15`/`NONE` — MySQL n'est pas pris en charge.
- **`container_image_source = "custom"` est requis et non optionnel.** L'image amont `ghcr.io/coder/coder` ne peut pas analyser seule la configuration de la base de données du socle ; Cloud Build l'enveloppe avec un point d'entrée cloud qui assemble `CODER_PG_CONNECTION_URL` et `CODER_ACCESS_URL` au démarrage du conteneur.
- **Cloud SQL est atteint via le sidecar Auth Proxy sur la boucle locale (loopback).** GKE injecte `DB_HOST = 127.0.0.1` ; le point d'entrée construit un DSN `postgres://` avec `sslmode=disable` (le proxy termine déjà le TLS pour la connexion) et encode le mot de passe dans l'URL.
- **Pas de NFS, pas de Redis et aucune clé à gérer.** Tout l'état de Coder — workspaces, modèles, utilisateurs, sessions, file d'attente de builds et clés de signature générées automatiquement — réside dans PostgreSQL. `enable_nfs` et `enable_redis` ont tous deux `false` par défaut et ne sont pas nécessaires pour un fonctionnement normal.
- **Pas de job de migration séparé.** Coder exécute ses propres migrations de schéma au démarrage ; le seul job d'initialisation est `db-init`, qui crée la base de données vide et le rôle.
- **Un réplica par défaut.** `min_instance_count = 1`, `max_instance_count = 1`. Le mode multi-réplica de Coder est sa fonctionnalité de haute disponibilité, qui nécessite une licence premium : sans elle, les réplicas supplémentaires desservent l'API et l'interface utilisateur mais ne rejoignent jamais le maillage de relais de Coder, de sorte que le terminal du workspace et les sessions SSH dépendraient du réplica choisi par l'équilibreur de charge (load balancer).
- **`session_affinity = ClientIP`** permet de maintenir le trafic intensif en WebSockets du terminal/de l'IDE d'un navigateur épinglé au même pod pendant toute la durée de la session.
- **Un Ingress et une IP statique sont provisionnés dès le départ** (`enable_custom_domain = true`, `reserve_static_ip = true`).

---

## 2. Services Google Cloud & comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail du plan de contrôle Coder {#a-gke-autopilot--the-coder-control-plane-workload}

Les pods Coder s'exécutent sur Autopilot, facturés pour le processeur et la mémoire réellement demandés par les pods. Le plan de contrôle étant sans état, la charge de travail s'exécute sous la forme d'un `Deployment` standard avec une stratégie `RollingUpdate` (aucune contrainte de type `Recreate` adossée à NFS). L'exécution de plusieurs réplicas nécessite le mode haute disponibilité sous licence de Coder (voir ci-dessus).

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Coder pour les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche l'IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl get hpa -n "$NAMESPACE"
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle HPA et le type de charge de travail (Deployment vs StatefulSet) sont gérés.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Coder stocke tout — workspaces, modèles, utilisateurs, journaux d'audit, sessions et ses propres clés de signature — dans une instance Cloud SQL pour PostgreSQL 15 gérée. Les pods y accèdent via le sidecar **Cloud SQL Auth Proxy** sur `127.0.0.1:5432` ; aucune IP publique n'est exposée. Lors du premier déploiement, le job `db-init` crée la base de données et le rôle de l'application ; le moteur de migration propre à Coder crée ensuite le schéma au démarrage du serveur.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret Secret Manager contenant le mot de passe se trouvent tous dans les [Sorties](#5-outputs). Consultez [App_GKE](App_GKE.md) pour le modèle de connexion, les sauvegardes automatisées et la rotation des mots de passe.

### C. Cloud Storage {#c-cloud-storage}

Un bucket **Cloud Storage** dédié (suffixe `storage`) est provisionné automatiquement par `Coder_Common` et le compte de service de la charge de travail se voit accorder l'accès. Il n'est actuellement pas monté par défaut dans le conteneur Coder — Coder ne nécessite pas de système de fichiers partagé, puisque l'état réside dans PostgreSQL.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~storage"
  ```

Consultez [App_GKE](App_GKE.md) pour les options CMEK et les montages GCS Fuse (`gcs_volumes`) si vous devez en attacher un pour un flux de travail personnalisé.

### D. Secret Manager {#d-secret-manager}

Secret Manager contient deux identifiants : le mot de passe généré du premier propriétaire (sortie `admin_password_secret`) et le mot de passe de la base de données géré par le socle. Coder génère lui-même ses clés de signature et les conserve dans la base de données PostgreSQL `coder`. Sur GKE, les secrets sont projetés dans les pods via le pilote CSI Secret Store.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~coder"
  gcloud secrets versions access latest --secret=<db-password-secret-name> --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour l'intégration et la rotation du pilote CSI Secret Store.

### E. Réseau & Ingress {#e-networking--ingress}

Par défaut, la charge de travail est exposée via un Ingress Kubernetes adossé à une IP statique globale (`reserve_static_ip = true` afin que l'adresse survive aux redéploiements). Un domaine personnalisé avec un certificat géré par Google peut être activé via `application_domains`. Étant donné que Coder relaie des connexions WebSocket de longue durée pour le terminal web et le trafic des applications de workspaces, conservez `session_affinity = ClientIP` pour que les requêtes d'un client aboutissent sur le même pod pendant toute la durée de la session.

- **Console :** Network services (Services réseau) → Load balancing (Équilibrage de charge) ; VPC network (Réseau VPC) → IP addresses (Adresses IP).
- **CLI :**
  ```bash
  kubectl get svc,gateway -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails des adresses IP statiques.

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

La sortie standard et la sortie d'erreur standard (stdout/stderr) des pods affluent vers Cloud Logging ; les métriques GKE et Cloud SQL affluent vers Cloud Monitoring. Des tests de disponibilité (uptime checks) et des politiques d'alerte optionnels sont disponibles (`uptime_check_config` est désactivé par défaut).

- **Console :** Logging → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards / Alerting (Tableaux de bord / Alertes).
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Coder {#3-coder-application-behaviour}

- **Configuration de la base de données au premier déploiement, pas de job de migration séparé.** Le job `db-init` exécute `db-init.sh` en utilisant `postgres:15-alpine`. Il attend le sidecar Cloud SQL Auth Proxy, crée de manière idempotente le rôle et la base de données `coder`, accorde les privilèges et réassigne le propriétaire du schéma `public`, puis signale au sidecar du proxy de s'arrêter (`--quitquitquit`) afin que le pod du Job se termine. Coder exécute ensuite ses propres migrations de schéma au démarrage du serveur — il n'y a pas de job de migration dédié, contrairement aux applications dotées d'une étape `db-migrate` séparée.
- **L'administrateur existe avant que le site ne soit accessible.** Sur un nouveau site, le conteneur démarre d'abord Coder sur `127.0.0.1` uniquement, crée le compte propriétaire `admin_email` avec un mot de passe généré, puis le démarre pour tout le monde. La sortie `admin_password_secret` nomme le secret contenant ce mot de passe. Si un compte existe déjà, rien n'est modifié. La vérification s'exécute à chaque démarrage et le rend un peu plus long ; sans réponse claire de Coder, le conteneur redémarre au lieu d'ouvrir un site non revendiqué.
- **Assemblage du DSN au démarrage du conteneur, non intégré (baked) dans l'image.** `entrypoint.sh` (dans `Coder_Common/scripts/`) construit `CODER_PG_CONNECTION_URL` à partir des valeurs injectées par le socle `DB_*`, car le pilote Go de Coder attend une URL `postgres://` et ne peut pas analyser la forme de mot-clé libpq. Sur GKE, `DB_HOST=127.0.0.1` (le sidecar Auth Proxy) se résout en `sslmode=disable` ; le mot de passe est encodé en pourcentage selon la RFC-3986 afin que les caractères spéciaux ne rompent pas l'URL. `CODER_ACCESS_URL` utilise par défaut `GKE_SERVICE_URL` injecté par le socle.
- **Le trafic intensif en WebSockets nécessite un routage persistant (sticky).** Le terminal web, le proxy des applications de workspaces et la commande `coder ssh`/port-forward de la CLI empruntent tous des connexions WebSocket de longue durée à travers le plan de contrôle. Conservez `session_affinity = ClientIP` (la valeur par défaut) pour que la connexion d'un client persiste sur un seul pod ; `max_instance_count` reste à 1 à moins que vous ne possédiez une licence Coder avec haute disponibilité.
- **Chemins des sondes de santé.** Les sondes de démarrage (startup) et de vivacité (liveness) ciblent toutes deux **HTTP `GET /health`** avec un délai initial de 60 secondes ; la sonde de démarrage autorise jusqu'à 30 échecs avec une période de 15 secondes pour absorber la migration de schéma au premier démarrage de Coder. La sonde de disponibilité fournie par Common (utilisée par la configuration de disponibilité/readiness `additional_services` du socle) cible `GET /healthz` séparément.
- **La télémétrie est désactivée par défaut** (`CODER_TELEMETRY_ENABLE = "false"`), tout comme `CODER_VERBOSE = "false"`.
- **Plan de contrôle uniquement — les workspaces nécessitent un provisionneur + une cible.** Ce module déploie `coder server` ; l'exécution de workspaces réels nécessite en outre de configurer un provisionneur et une cible de calcul (par exemple un autre cluster/espace de noms Kubernetes, ou des modèles de VM cloud) via le système de modèles de Coder après la première connexion.
- **Vérifier le déploiement :**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<db-init-job-name>
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep CODER_
  curl -s https://<service-url>/healthz
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement de la même manière qu'elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Coder sont listés ; toutes les autres entrées sont héritées de [App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standards.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `coder` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Tag de version de Coder ; `latest` correspond à un tag épinglé (`v2.24.1`) via l'ARG de build spécifique à l'application `CODER_VERSION` afin qu'il ne se résolve jamais sur un `ghcr.io/coder/coder:latest` inexistant. |
| `admin_email` | `admin@example.com` | E-mail de connexion du premier administrateur, créé avant qu'un nouveau site ne soit public. Aucun effet sur un site qui possède déjà des utilisateurs. |

### Groupe 4 — Exécution & mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `container_image_source` | `custom` | Requis — l'image amont ne peut pas être déployée pré-construite ; Cloud Build l'enveloppe avec le point d'entrée assemblant le DSN. |
| `container_port` | `3000` | Port d'écoute `CODER_HTTP_ADDRESS` de Coder. |
| `container_resources` | `cpu_limit=2000m`, `memory_limit=4Gi` | 2 vCPU / 4 Gio par défaut pour le plan de contrôle. |
| `min_instance_count` / `max_instance_count` | `1` / `1` | Limites des réplicas. Plus d'un réplica nécessite le mode haute disponibilité sous licence de Coder. |
| `enable_cloudsql_volume` | `true` | Sidecar Auth Proxy (boucle locale) — requis sur GKE ; une règle de validation au moment du plan le rejette lorsque `database_type = "NONE"`. |
| `enable_image_mirroring` | `true` | Toujours actif pour Coder — l'image de base provenant de GHCR est mise en miroir dans Artifact Registry. |

### Groupe 6 — Backend GKE & Cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | IP externe pour l'interface utilisateur/l'API Coder. |
| `workload_type` | `null` → `Deployment` | Déploiement (sans état, `RollingUpdate` standard). |
| `session_affinity` | `ClientIP` | Routage persistant (sticky) pour que la session WebSocket d'un client atteigne le même pod. |

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | Non requis — tout l'état réside dans PostgreSQL. Si activé, `nfs_mount_path` doit être un vrai répertoire, jamais un sous-chemin de `/opt/coder` (le binaire `coder`, qui est un fichier). |
| `nfs_mount_path` | `/home/coder/data` | Utilisé uniquement lorsque `enable_nfs = true`. |

### Groupe 15 — Redis {#group-15--redis}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Non requis — les sessions et la file d'attente de builds résident dans PostgreSQL, contrairement aux applications qui nécessitent un cache/une file d'attente externe. |
| `redis_host` | `""` | Uniquement pertinent si `enable_redis = true` ; une règle de validation au moment du plan exige soit `redis_host`, soit `enable_nfs = true`. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Coder nécessite PostgreSQL 13+ ; MySQL est rejeté au moment du plan (`validation.tf`). |
| `application_database_name` | `coder` | Nom de la base de données. Immuable après le premier déploiement — le renommage recrée la base de données et isole (orphelin) tout l'état de Coder. |
| `application_database_user` | `coder` | Utilisateur de la base de données de l'application ; mot de passe généré automatiquement dans Secret Manager. |

### Groupe 19 — Domaine personnalisé, IP statique & Réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Un Ingress Kubernetes est provisiondé par défaut. |
| `reserve_static_ip` | `true` | IP externe stable d'un redéploiement à l'autre. |
| `application_domains` | `[]` | Noms d'hôtes personnalisés + certificat géré. |

Toutes les autres entrées suivent le comportement standard de [App_GKE](App_GKE.md). Remarque : `elasticsearch_url`, `elasticsearch_username` et `elasticsearch_password_secret` sont déclarés dans `variables.tf` pour assurer la parité du catalogue mais ne sont **pas transmis** à l'appel du socle dans `main.tf` — Coder ne dispose d'aucune intégration Elasticsearch dans ce module, par conséquent les configurer n'a aucun effet.

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du Service Kubernetes. |
| `namespace` | Espace de noms dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Mappe des ClusterIPs pour les services spécifiques à un stage. |
| `service_external_ip` | IP externe du LoadBalancer (lorsqu'une IP statique est réservée). |
| `service_url` | URL pour accéder à Coder. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données de l'application / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du premier administrateur (`admin_email`). |
| `database_host` / `database_port` | Point de terminaison (endpoint) de la base de données (127.0.0.1 via l'Auth Proxy) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut de la surveillance et canaux. |
| `initialization_jobs` / `db_import_job` | Noms des jobs de configuration (`db-init`) et (optionnel) d'importation. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `cicd_configuration` | Statut de la CI/CD et détails (dépôt, déclencheur [trigger], registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et statut CMEK. |

---

## 6. Pièges de configuration & Valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration par l'intermédiaire du moteur du socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment du plan — un nombre d'instances hors limites, IAP activé sans identifiants OAuth, `quota_memory_*` fourni sous forme d'entiers bruts. Coder_GKE superpose en outre ses propres règles de validation dans `validation.tf` (`database_type` réservé à PostgreSQL, condition préalable sur l'hôte Redis / NFS, conflit entre le volume Cloud SQL et `database_type = "NONE"`). Une configuration non valide provoque l'échec du **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `database_type` | `POSTGRES_15` (ou 13/14) | Critique | Tout moteur autre que PostgreSQL est rejeté au moment du plan ; en contourner la garde-fou perturbe toutes les requêtes émises par Coder. |
| `application_database_name` / `application_database_user` | Défini une fois | Critique | Immuable après le premier déploiement ; le renommage recrée la base de données/l'utilisateur et détruit tous les workspaces, modèles, utilisateurs et clés de signature générées automatiquement. |
| `container_image_source` | `custom` | Critique | Le passage à `prebuilt` pointe GKE sur l'image brute `ghcr.io/coder/coder`, qui ne peut pas assembler `CODER_PG_CONNECTION_URL` à partir des variables de base de données du socle et ne parvient pas à démarrer. |
| `enable_cloudsql_volume` | `true` | Critique | Requis pour la connectivité à la base de données sur GKE ; une règle de validation au moment du plan le bloque également lorsque `database_type = "NONE"` pour éviter d'avoir un sidecar proxy sans rien auquel se connecter. |
| `nfs_mount_path` (si `enable_nfs=true`) | Un vrai répertoire, ex. `/home/coder/data` | Critique | Monter par-dessus `/opt/coder` — le binaire `coder` lui-même — masque l'exécutable et le conteneur ne parvient pas à démarrer. |
| `session_affinity` | `ClientIP` | Élevé | Sans affinité de routage (stickiness), une session active de terminal/IDE WebSocket peut être routée vers un autre pod en milieu de session et s'interrompre. |
| `enable_redis` | `false` | Moyen | Inutile — l'activer sans définir `redis_host` ou `enable_nfs=true` échoue à la validation au moment du plan ; même correctement configuré, cela ajoute une dépendance non utilisée puisque Coder conserve tout son état dans PostgreSQL. |
| `max_instance_count` | `1` | Élevé | Un Coder multi-réplica relève de la haute disponibilité, une fonctionnalité sous licence premium ; des réplicas supplémentaires sans licence ne rejoignent jamais le maillage de relais, de sorte que les connexions aux workspaces sont rompues selon le réplica qui les dessert. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Les entiers bruts sont traités comme des octets et bloquent toute planification de pods dans l'espace de noms. |
| `reserve_static_ip` | `true` | Moyen | Sans cela, l'IP externe peut changer d'un redéploiement à l'autre, ce qui perturbe le DNS, `CODER_ACCESS_URL` et toute redirection OAuth/OIDC enregistrée. |
| `backup_retention_days` | `7` (augmenter pour la prod) | Moyen | Trop court pour la conservation réglementaire de l'historique des workspaces/modèles. |
| `elasticsearch_url` / `elasticsearch_username` / `elasticsearch_password_secret` | Laisser non défini | Faible | Inerte dans ce module (non transmis à l'appel du socle) — les configurer n'a aucun effet et n'active pas l'intégration de la recherche. |

---

Pour le comportement du socle référencé tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, Ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration de l'application spécifique à Coder partagée avec la variante Cloud Run est décrite dans **[Coder_Common](Coder_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Coder sur GKE Autopilot](../labs/Coder_GKE.md) — déployez-le pas à pas, avec les écrans de la console et les commandes à chaque étape.
- [Coder sur Google Cloud Run](Coder_CloudRun.md) — la même application sur Cloud Run, pour lorsque vous avez besoin de l'autre cible de déploiement.
- [Coder Common — Configuration d'application partagée](Coder_Common.md) — la configuration partagée par les deux cibles de déploiement.
