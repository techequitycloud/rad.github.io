---
title: "Netdata on Google Cloud Run"
description: "Documentation de configuration pour le déploiement de Netdata sur Google Cloud Run avec le module RAD : variables, architecture, mise en réseau et exploitation."
---

<!-- translated-from: docs/modules/Netdata_CloudRun.md @ 2ea88681 sha256:16e1a8827705 -->

# Netdata on Google Cloud Run {#netdata-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Netdata_CloudRun.png" alt="Netdata on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Netdata est un agent de surveillance d'infrastructure et d'applications en temps réel open source qui collecte des milliers de métriques par seconde et fournit des tableaux de bord avec une granularité à la seconde ainsi qu'une API REST. Ce module déploie Netdata sur **Cloud Run v2** par-dessus le socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Netdata ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité de service, trafic entrant (ingress) et répartition de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du module socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## What Netdata costs on RAD, and how that compares {#what-netdata-costs-on-rad-and-how-that-compares}

**Netdata on RAD's Cloud Run module costs about US$19 a month, with the module fee charged once in RAD credits.** Need Netdata to stay up continuously, scale across pods, or run beside other Kubernetes workloads — or see the [GKE guide](Netdata_GKE.md) for that option. If you only need it occasionally — a demo, a seasonal project, something you're evaluating — a RAD-managed project can be deleted and restored within 30 days at no extra charge instead of paying for it to sit idle. See **Pause it for free**, below. Figures are as at 8 October 2026; sources are listed at the end of this section.

### What you pay on RAD {#what-you-pay-on-rad}

RAD déploie **Netdata**, qui est open source, il n'y a donc pas de frais de licence par utilisateur. Vous payez pour trois éléments :

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD |
|---|---|---|
| Frais de module, une seule fois par déploiement | 40 crédits (4 $ US au tarif de la recharge) | 36 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civils UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou en cas d'échec d'un build (jusqu'à 10 builds échoués par jour UTC). Les sessions de lab et les projets clients font exception : ils continuent d'être facturés à la minute pour le temps de build | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **19 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Facturé à l'heure en crédits ; RAD publie **17 crédits par jour**, soit environ 510 par mois (environ 51 $ US au tarif de la recharge) |
| Propriété | Vous êtes propriétaire du projet et de sa facturation ; RAD le déploie et le met à jour | RAD est propriétaire du projet, avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console et un solde minimum de crédits achetés est maintenu en réserve |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit leur montant : une seule fois par compte, pour un module que vous déployez et payez vous-même (dans le cadre d'une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ US lors d'une recharge ponctuelle, et moins sur une formule mensuelle. Dans un projet géré par RAD, le réseau et le stockage sont partagés par toutes les applications du projet, si bien qu'une seconde application n'entraîne pas l'ajout d'un deuxième ensemble de ces ressources.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, tarifs publics Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1 vCPU / 1 Go (chaud) | 13,14 $ US |
| Cloud NAT et mise en réseau | 5 $ US |
| Cloud Storage (add-ons, sauvegardes) | 1 $ US |
| **Total** | **environ 19 $ US** |

### How it compares {#how-it-compares}

| Option | Prix | Qui l'exécute |
|---|---|---|
| Netdata Cloud, formule Business | 4,50 $/nœud/mois, facturation annuelle | Netdata. Métriques, logs et rétention illimités ; RBAC, SSO et journaux d'audit |
| Netdata Cloud, formule Community | Gratuit | Netdata. Limité à 5 nœuds connectés et 1 tableau de bord personnalisé par room |
| **RAD, Cloud Run, votre propre projet** | **Environ 19 $ US**, plus 4 $ US une seule fois par déploiement | L'automatisation de RAD, dans votre projet |
| **RAD, Cloud Run, projet géré par RAD** | **Environ 270 crédits (22 à 27 $ US)** | RAD |
| RAD, GKE Autopilot | Voir le [guide GKE](Netdata_GKE.md) | RAD |

Le niveau Cloud de Netdata facture par nœud connecté, ce qui convient à un parc de serveurs ; ce module déploie une instance unique de Netdata qui s'auto-surveille (ainsi que les éléments qu'elle cible), de sorte que la comparaison oppose un seul nœud au tarif Business de Netdata (4,50 $/nœud/mois). **Un nœud auto-hébergé est de toute façon exempt de la licence propre à Netdata** (l'agent est open source) ; ce que les frais de RAD permettent d'acquérir, c'est le déploiement, la mise à jour et le niveau de service opérationnel de type Cloud SQL qu'il faudrait autrement acheter séparément sur votre propre serveur avec la formule Business.

### Pause it for free: delete a RAD-managed project, restore it when you need it {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Netdata s'exécute dans **un projet géré par RAD**, vous disposez d'une seconde option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer l'entiereté du projet et le restaurer dans un délai de 30 jours pour un coût proche de zéro.** Cette approche convient nettement mieux à un usage occasionnel de Netdata (une démo, une évaluation, un projet saisonnier) que de le laisser tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront exploitables après sa restauration ; on ne peut donc pas compter sur la restauration comme méthode de récupération d'un projet supprimé. Avant de procéder à une suppression, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si la restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD commence par dissocier sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas le projet immédiatement : il le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est généré pendant cette période d'attente. Contrairement à la suppression d'un module unique, cela ne détruit pas les ressources de calcul une par une — c'est le projet tout entier, ainsi que tout ce qu'il contient, qui s'arrête simplement.
- **La restauration est une vérification, non un rebuild.** Dans un délai de 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous invite à lancer une **Update** (mise à jour) sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucune ressource n'a été individuellement détruite, cette mise à jour constate que les mêmes ressources sont déjà présentes — il s'agit d'une vérification et non d'un rebuild, et une mise à jour ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ainsi, un mois d'utilisation occasionnelle peut coûter quelques dollars, et non les 51 $ US mensuels nécessités par son maintien en service.** Déployez Netdata, utilisez-le pendant un certain temps, puis supprimez le projet. Restaurez-le la prochaine fois que vous en avez besoin, confirmez avec Update, et supprimez-le de nouveau lorsque vous avez terminé. Vous ne payez que les frais de module initiaux ainsi que le temps où Netdata a réellement été en ligne.
- **Prérequis.** Vous devez être propriétaire du projet (et non d'un projet "Bring Your Own" où RAD gère uniquement la facturation), et vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement. La restauration est soumise aux mêmes conditions que la création d'un nouveau projet : votre solde de crédits achetés doit toujours atteindre le seuil minimum du palier (les 100 crédits du palier sandbox utilisé pour la plupart des études et démos conviennent). Google indique que la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.
- **Une réelle lacune : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un bucket situé à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression différée Cloud Storage, telle que configurée par le module) ; ne comptez donc pas sur elles une fois le projet supprimé, même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Netdata et que vous souhaitez conserver ce travail, copiez une sauvegarde en dehors du projet (vers Google Drive ou un bucket externe) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.

### Pay only while you use it, the other way: delete and redeploy {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

L'option ci-dessus s'applique uniquement à un projet géré par RAD ; **dans votre propre projet, ou une fois la période de 30 jours écoulée, la méthode pour cesser de payer consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.**

- **Coût d'un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 40 crédits (4,00 $ US) dans votre propre projet, ou 36 crédits dans un projet géré par RAD. La suppression permet de faire des économies dès lors que Netdata resterait inutilisé pendant environ 7 jours ou plus dans votre propre projet (environ 0,64 $ US par jour), ou environ 3 jours ou plus dans un projet géré par RAD (17 crédits par jour).
- **La majeure partie du coût de fonctionnement provient généralement de la base de données et des éventuelles machines virtuelles de fichiers/cache partagées.** Celles-ci ne s'arrêtent que lorsque plus rien d'autre dans le projet ne les utilise ; par conséquent, supprimer Netdata alors qu'une autre application partage le projet ne permet d'économiser que la part de calcul propre à cette application.
- **Conservez vos données au préalable.** Les sauvegardes nocturnes vont dans un bucket situé à l'intérieur du déploiement et sont supprimées avec lui ; veillez donc à copier la dernière sauvegarde avant la suppression si vous souhaitez la conserver.

### Lab sessions and Managed Environments {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient Netdata dans son propre projet Google Cloud pendant une durée allant de 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application ainsi que ses données. Soit le formateur finance chaque emplacement, soit chaque participant paie pour sa propre utilisation. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute Netdata pour un client à partir d'un portefeuille cloisonné qu'il alimente, et règle les comptes directement avec le client. Si le portefeuille s'épuise, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de facture inattendue. À la fin, le partenaire transmet le projet et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou mobile money.

**Sources (8 octobre 2026) :** Tarifs publics Google Cloud issus de l'API Cloud Billing Catalog ; [Delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de récupération de 30 jours et les informations concernant les objets Cloud Storage sans suppression différée ; frais de RAD et estimations des crédits journaliers sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Tarifs de Netdata Cloud](https://www.netdata.cloud/pricing/). Les tarifs sont susceptibles d'évoluer ; vérifiez chaque source avant de vous fier à un chiffre.

---

## 1. Overview {#1-overview}

Netdata s'exécute sous la forme d'un conteneur unique sur Cloud Run v2, à l'écoute sur le port **19999**. Le déploiement assemble un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | Cloud Run v2 | Conteneur unique, 1 vCPU / 1 Go par défaut ; écoute sur le port 19999 |
| Base de données | _Aucune_ | Netdata n'a pas de base de données SQL — les métriques sont stockées sur disque sous `/var/lib/netdata` |
| Stockage objet | Cloud Storage | Un bucket de données, monté en tant que volume **GCS FUSE** à l'emplacement `/var/lib/netdata` |
| Cache & file d'attente | _Aucun_ | Netdata n'utilise pas de Redis (`enable_redis` est forcé à `false`) |
| Secrets | Secret Manager | `NETDATA_ADMIN_PASSWORD` de 32 caractères, généré par défaut (`enable_admin_password = true`) |
| Trafic entrant (ingress) | URL Cloud Run / Cloud Load Balancing | **`all` par défaut** — public ; une règle de validation au moment du plan requiert `enable_admin_password = true` pour l'accompagner |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Pas de base de données.** Netdata est un agent autonome ; il n'y a pas d'instance Cloud SQL, pas de job `db-init` ni de migration de schéma. `database_type = NONE`.
- **Le tableau de bord demande une connexion.** Avec `enable_admin_password = true` (valeur par défaut), le module génère un mot de passe, le conserve dans Secret Manager, et un petit proxy intégré à l'image du module le demande : nom d'utilisateur `admin`, pour tous les chemins à l'exception de `/api/v1/info`, dont les sondes de santé ont besoin. Netdata lui-même n'a pas de système de connexion, donc avec `false`, quiconque accède à l'adresse voit l'ensemble des métriques.
- **Le trafic entrant est configuré par défaut sur `all` (public).** Une règle de validation au moment du plan rejette `ingress_settings = "all"` avec `enable_admin_password = false`, sauf si `enable_iap = true`. Définissez `internal` pour un accès restreint au VPC.
- **Instance unique par défaut.** `min_instance_count = 1`, `max_instance_count = 1`. Chaque instance Netdata gère sa propre base de données de métriques locale, ce qui lui évite de passer à l'échelle horizontalement dans un stockage partagé — conservez une seule instance.
- **Les métriques persistent dans un bucket GCS FUSE.** `/var/lib/netdata` s'appuie sur un bucket Cloud Storage (`enable_gcs_storage_volume = true`) afin que la base de données de métriques survive aux redémarrages et aux événements de mise à l'échelle. Cela nécessite l'environnement d'exécution **gen2**.
- **Pas de Redis.** `enable_redis` est explicitement désactivé ; Netdata n'a pas besoin de cache ou de file d'attente.
- **Le chemin de santé est `/api/v1/info`.** Les sondes de démarrage et de vivacité interrogent ce point de terminaison, qui renvoie un corps JSON `200` une fois l'agent initialisé.
- **L'image utilise une version épinglée via `NETDATA_VERSION`.** `application_version = "latest"` se résout en `v2.13.1` au moment du build plutôt qu'en un wrapper `latest` inexistant.

---

## 2. Google Cloud Services & How to Explore Them {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms des services et des ressources sont indiqués dans la section [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — the Netdata service {#a-cloud-run--the-netdata-service}

Netdata s'exécute en tant que service Cloud Run v2 à l'écoute sur le port 19999. Chaque déploiement crée une révision immuable ; comme Netdata conserve ses métriques sur une unique base de données locale ou hébergée sur GCS, il est normalement exécuté en tant qu'instance unique plutôt qu'avec une mise à l'échelle automatique (autoscaling).

- **Console :** Cloud Run → sélectionnez le service pour accéder aux révisions, au trafic, aux logs et aux métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION" \
    --filter="metadata.name~netdata"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  # Confirm the injected listener port / admin password env:
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud Storage — metrics persistence {#b-cloud-storage--metrics-persistence}

Un bucket **Cloud Storage** dédié est provisionné et monté en tant que volume **GCS FUSE** à l'emplacement `/var/lib/netdata`, où Netdata conserve sa base de données de métriques, son journal des alarmes et son état de santé. Cela permet de préserver l'historique de surveillance malgré les redémarrages de révisions et les redéploiements. GCS FUSE nécessite l'environnement d'exécution gen2.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~netdata"
  gcloud storage ls gs://<data-bucket>/          # bucket name is in the Outputs
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les options GCS FUSE et CMEK.

### C. Secret Manager {#c-secret-manager}

Par défaut (`enable_admin_password = true`), un secret unique de 32 caractères (`secret-<prefix>-netdata-admin-password`) est généré et injecté en tant que `NETDATA_ADMIN_PASSWORD` : le mot de passe de l'utilisateur `admin` sur le tableau de bord. Aucun autre secret d'application n'est créé (il n'y a pas de mot de passe de base de données puisqu'il n'y a pas de base de données).

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~netdata-admin-password"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les détails relatifs à l'injection et à la rotation.

### D. Networking & ingress {#d-networking--ingress}

Par défaut, le service utilise `ingress_settings = "all"` (public) associé à `enable_admin_password = true` — la règle de validation du module exige l'indicateur de mot de passe (ou `enable_iap = true`) chaque fois que le trafic entrant est `all`, et les deux sont configurés ainsi par défaut. Les visiteurs se connectent alors en tant que `admin` avec ce mot de passe. Pour un déploiement inaccessible de l'extérieur, définissez `ingress_settings = "internal"` (VPC uniquement). La sortie `netdata_url` indique l'URL du service (port 19999).

- **Console :** Cloud Run (URL du service) ; Network services → Load balancing.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md).

### E. Cloud Logging & Monitoring {#e-cloud-logging--monitoring}

Les logs des conteneurs sont acheminés vers Cloud Logging ; les métriques de Cloud Run vont vers Cloud Monitoring, avec un test de disponibilité (uptime check) optionnel (ciblant `/api/v1/info`) et des politiques d'alerte.

- **Console :** Logging → Logs Explorer ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Netdata Application Behaviour {#3-netdata-application-behaviour}

> **La dernière minute peut manquer après un crash.** La base de données en direct, avec son historique de métriques, réside dans un bucket Cloud Storage, et ce bucket reçoit les modifications un peu plus tard que le moment où l'application les écrit. Mesuré sur PocketBase : une copie du bucket affichait un décalage de 53 secondes, et 7 enregistrements sur 115 manquaient après une restauration à partir de celui-ci. Cela n'a pas été mesuré sur cette application, qui stocke ses données de la même manière. Il en va de même pour chaque sauvegarde nocturne, qui effectue une copie du bucket. Pour des travaux impossibles à répéter, utilisez [Netdata_GKE](Netdata_GKE.md), qui conserve par défaut la base de données sur son propre disque.

- **Pas d'amorçage de base de données.** Il n'y a pas de job `db-init` ni de migration de schéma. L'agent écrit sa base de données de métriques circulaire (RRD) directement dans `/var/lib/netdata` (le volume GCS FUSE) lors de son premier démarrage.
- **Persistance des métriques.** L'historique de surveillance ne survit aux redémarrages que parce que `/var/lib/netdata` s'appuie sur le bucket Cloud Storage. Si vous désactivez `enable_gcs_storage_volume` (ou si le bucket est vide), chaque nouvelle révision démarre avec une base de données de métriques vide.
- **Connexion.** Le navigateur demande un nom d'utilisateur et un mot de passe : `admin` et la valeur du secret (voir [Secret Manager](#c-secret-manager)). L'API REST les requiert également, par exemple `curl -u admin` ; seul `/api/v1/info` répond sans authentification.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent **`/api/v1/info`**, qui renvoie un corps JSON `200` une fois l'agent initialisé. Vérifiez-le :
  ```bash
  # from within the VPC (or after port-forwarding / LB):
  curl -s "$NETDATA_URL/api/v1/info" | head
  ```
- **Fonctionnement sur instance unique.** Étant donné que chaque instance possède sa propre base de données de métriques locale, conservez `min_instance_count = max_instance_count = 1`. Une mise à l'échelle horizontale (scaling out) génère des agents indépendants et non fédérés, et non un tableau de bord partagé.
- **Netdata Cloud (optionnel).** Pour centraliser plusieurs agents, associez cette instance à Netdata Cloud après le déploiement (via un jeton d'association / des variables d'environnement de rooms) — il s'agit d'une action manuelle d'exploitation, non provisionnée par le module.

---

## 4. Configuration Variables {#4-configuration-variables}

Les variables sont regroupées exactement de la même manière que sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Netdata sont répertoriés ; tous les autres paramètres sont hérités de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Group 3 — Application Identity {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `netdata` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Tag de l'image Netdata ; `latest` se résout en `v2.13.1` au moment du build. Épinglez un tag spécifique en production. |
| `enable_admin_password` | `true` | Demander une connexion sur le tableau de bord : utilisateur `admin`, mot de passe de 32 caractères généré dans Secret Manager. **Doit être défini à `true` lorsque `ingress_settings = "all"`** (association par défaut), sauf si `enable_iap = true`. |

Tous les autres paramètres suivent le comportement standard d'App_CloudRun.

### Group 4 — Runtime & Scaling {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définir `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `1000m` | CPU par instance. |
| `memory_limit` | `1Gi` | Mémoire par instance ; à augmenter en cas de surveillance de nombreuses collectes. |
| `min_instance_count` | `1` | Conserver à 1 — Netdata maintient une base de données de métriques locale par instance. |
| `cpu_always_allocated` | `false` | Conserver le CPU entre les requêtes (facturation basée sur l'instance). Nécessaire pour les tâches effectuées par l'application sans requête entrante : planificateurs, workers de files d'attente, jobs planifiés. Valeur par défaut `false` : CPU uniquement pendant le traitement d'une requête, ce qui coûte moins cher. |
| `max_instance_count` | `1` | Conserver à 1 ; une mise à l'échelle produit des agents indépendants et non fédérés. |
| `container_port` | `19999` | Port sur lequel Netdata écoute (tableau de bord + API REST). |
| `enable_cloudsql_volume` | `false` | Pas de Cloud SQL — Netdata n'a pas de base de données. |

Tous les autres paramètres suivent le comportement standard d'App_CloudRun.

### Group 5 — Access & Ingress Control {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Public par défaut, associé à `enable_admin_password = true` (une règle au moment du plan exige cette association, sauf si `enable_iap = true`). Définir `internal` pour un accès restreint au VPC. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Router uniquement le trafic RFC 1918 via le VPC. |
| `enable_iap` | `false` | Authentification Google en amont d'un équilibreur de charge externe — la méthode recommandée pour exposer Netdata publiquement. |

Tous les autres paramètres suivent le comportement standard d'App_CloudRun.

### Group 10 — Storage & Filesystem {#group-10--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Créer le bucket de données GCS (le montage FUSE `/var/lib/netdata`). |
| `storage_buckets` | `[]` | Buckets supplémentaires au-delà du bucket de données provisionné automatiquement. |
| `gcs_volumes` | `[]` | Montages GCS Fuse supplémentaires (nécessite gen2). Le montage `/var/lib/netdata` est ajouté automatiquement. |
| `enable_nfs` | `false` | Désactivé par défaut ; Netdata ne nécessite pas NFS. |

Tous les autres paramètres suivent le comportement standard d'App_CloudRun.

### Group 12 — Database Backend {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Fixé à `NONE` par Netdata_Common — Netdata n'a pas de base de données SQL. Non référencé. |

Tous les autres paramètres suivent le comportement standard d'App_CloudRun.

### Group 14 — Observability & Health {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/api/v1/info`, délai de 15 s, 10 essais | Sonde de démarrage ; `/api/v1/info` renvoie un code 200 JSON lorsque l'agent est prêt. |
| `liveness_probe` | HTTP `/api/v1/info`, délai de 30 s | Sonde de vivacité. |
| `uptime_check_config` | désactivé, chemin `/api/v1/info` | Test de disponibilité Cloud Monitoring optionnel (ne s'exécute que lorsque le point de terminaison est publiquement accessible). |

Tous les autres paramètres suivent le comportement standard d'App_CloudRun.

---

## 5. Outputs {#5-outputs}

Valeurs renvoyées lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `netdata_url` | URL du service pour le tableau de bord et l'API Netdata (port 19999) — accessible publiquement par défaut (`ingress_settings = "all"`) ; restreint au VPC si `ingress_settings = "internal"`. |
| `service_location` | Région d'exécution du service. |
| `stage_services` | Détails du service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `storage_buckets` | Buckets Cloud Storage créés (inclut le bucket de données `/var/lib/netdata`). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | État de la surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des éventuels jobs de configuration (vide par défaut — Netdata n'en a aucun). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | État et détails de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État de VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journaux d'audit et état CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du tableau de bord (nom d'utilisateur : admin). Vide si enable_admin_password est faux. |

---

## 6. Configuration Pitfalls & Sensible Defaults {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration par l'intermédiaire du moteur de socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *ainsi que leurs combinaisons* au moment du plan. De plus, `Netdata_CloudRun` ajoute ses propres règles : `min_instance_count ≤ max_instance_count`, et `ingress_settings = "all"` est rejeté sauf si `enable_admin_password = true` ou `enable_iap = true`. Une configuration non valide provoque l'échec du **plan** avec une erreur explicite et nommée avant qu'aucune ressource ne soit créée.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `ingress_settings` + `enable_admin_password` | Conserver la valeur par défaut (`all` avec une authentification), ou utiliser `internal` | Critique | Sans connexion, quiconque accède à l'adresse voit l'ensemble des métriques de l'hôte. Le plan refuse `all` sans cela, sauf si `enable_iap = true`. |
| `enable_gcs_storage_volume` (Common) / bucket de données | Conserver le montage GCS FUSE activé | Élevé | Sans le bucket `/var/lib/netdata`, chaque révision démarre avec une base de données de métriques vide — tout l'historique est perdu au redémarrage. |
| `max_instance_count` | `1` | Élevé | Une mise à l'échelle au-delà de 1 crée des agents indépendants dotés de bases de métriques locales distinctes, et non un tableau de bord partagé — données confuses et non fédérées. |
| `application_name` | Définir une fois pour toutes | Élevé | Immuable après le premier déploiement ; le renommage recrée le service, le secret et le bucket. |
| `container_port` | `19999` | Élevé | Netdata écoute uniquement sur le port 19999 ; modifier le port sans modifier `NETDATA_LISTENER_PORT` rompt la sonde de démarrage. |
| `execution_environment` | `gen2` | Élevé | GCS FUSE pour `/var/lib/netdata` requiert gen2 ; gen1 ne peut pas le monter. |
| `enable_iap` | Activer lorsque les utilisateurs doivent se connecter avec leur compte Google | Moyen | Sans cela, le mot de passe partagé unique `admin` protège le tableau de bord. |
| `memory_limit` | `1Gi` (à augmenter en cas de collectes nombreuses) | Moyen | Un sous-dimensionnement de la mémoire peut déclencher une erreur OOM (Out Of Memory) sur l'agent lors de la surveillance d'un grand nombre de graphiques. |
| `application_version` | Épingler un tag en production | Moyen | `latest` bascule vers `v2.13.1` au moment du build ; épinglez-le pour maîtriser les montées de version. |

---

Pour tout ce qui concerne le comportement du socle mentionné tout au long de ce document — identité de service, mise à l'échelle et concurrence, trafic entrant et répartition de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, reportez-vous à **[App_CloudRun](App_CloudRun.md)**. La configuration applicative spécifique à Netdata partagée avec la variante GKE est décrite dans **[Netdata_Common](Netdata_Common.md)**.

## Related guides {#related-guides}

- [Lab pratique : Netdata sur Cloud Run](../labs/Netdata_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase.
- [Netdata on GKE Autopilot](Netdata_GKE.md) — la même application sur Kubernetes, pour les cas nécessitant l'autre cible de déploiement.
- [Netdata Common — Configuration applicative partagée](Netdata_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Uptime Kuma on Google Cloud Run](UptimeKuma_CloudRun.md), [Gatus on Google Cloud Run](Gatus_CloudRun.md), [Healthchecks on Google Cloud Run](Healthchecks_CloudRun.md), [Beszel on Google Cloud Run](Beszel_CloudRun.md) dans la solution **Monitoring & NOC**.
