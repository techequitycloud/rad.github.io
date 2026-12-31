---
title: "Netdata sur Google Cloud Run"
description: "Référence de configuration pour le déploiement de Netdata sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Netdata_CloudRun.md @ cd6b5825 sha256:16e1a8827705 -->

# Netdata sur Google Cloud Run {#netdata-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Netdata_CloudRun.png" alt="Netdata on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Netdata est un agent de surveillance d'infrastructure et d'applications open source
en temps réel qui collecte des milliers de métriques par seconde et fournit des
tableaux de bord à granularité par seconde ainsi qu'une API REST. Ce module
déploie Netdata sur **Cloud Run v2** au-dessus de la fondation
[App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure
Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Netdata et sur la
manière de les explorer et de les exploiter depuis la console Google Cloud et la
ligne de commande. Pour les mécanismes communs à chaque application Cloud Run —
identité de service, ingress et équilibrage de charge, mise à l'échelle et
concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls,
sauvegardes et cycle de vie du déploiement — reportez-vous au
[guide de la fondation App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Netdata sur RAD, et comment cela se compare {#what-netdata-costs-on-rad-and-how-that-compares}

**Le module Cloud Run de Netdata sur RAD coûte environ 19 $ US par mois, les frais de module étant facturés une seule fois en crédits RAD.** Si vous avez besoin que Netdata reste opérationnel en continu, qu'il s'adapte à plusieurs pods ou qu'il s'exécute à côté d'autres charges de travail Kubernetes, consultez le [guide GKE](Netdata_GKE.md) pour cette option. Si vous n'en avez besoin qu'occasionnellement — une démo, un projet saisonnier, quelque chose que vous évaluez — un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires au lieu de payer pour qu'il reste inactif. Voir **Mettre en pause gratuitement**, ci-dessous. Les chiffres sont ceux du 8 octobre 2026 ; les sources sont listées à la fin de cette section.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

RAD déploie **Netdata**, qui est open source, il n'y a donc pas de frais de
licence par utilisateur. Vous payez pour trois choses :

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 40 crédits (4 $ US au prix de la recharge) | 36 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés au temps de build à la minute | Idem |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation, environ **19 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **17 crédits par jour**, soit environ 510 par mois (environ 51 $ US au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde acheté minimum est conservé en réserve |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que
soit le montant : une fois par compte, pour un module que vous déployez et payez
vous-même (dans une solution, les frais d'une application : le premier à réussir ;
jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ US pour une recharge unique, et moins pour un plan mensuel.
Dans un projet géré par RAD, le réseau et le stockage sont partagés par toutes les
applications du projet, de sorte qu'une deuxième application n'ajoute pas un deuxième
ensemble de ceux-ci.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1x vCPU / 1 GiB (chaud) | 13,14 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| **Total** | **environ 19 $ US** |

### Comment cela se compare {#how-it-compares}

| Option | Prix | Qui l'exécute |
|---|---|---|
| Netdata Cloud, plan Business | 4,50 $/nœud/mois, facturé annuellement | Netdata. Métriques, logs et rétention illimités ; RBAC, SSO et logs d'audit |
| Netdata Cloud, plan Communauté | Gratuit | Netdata. Limité à 5 nœuds connectés et 1 tableau de bord personnalisé par salle |
| **RAD, Cloud Run, votre propre projet** | **Environ 19 $ US**, plus 4 $ US une fois par déploiement | L'automatisation de RAD, dans votre projet |
| **RAD, Cloud Run, un projet géré par RAD** | **Environ 270 crédits (22-27 $ US)** | RAD |
| RAD, GKE Autopilot | Voir le [guide GKE](Netdata_GKE.md) | RAD |

Le niveau Cloud de Netdata facture par nœud connecté, ce qui convient à une flotte
de serveurs ; ce module déploie une seule instance Netdata se surveillant elle-même
(et tout ce qu'elle pointe), donc la comparaison est un nœud par rapport au prix
Business de Netdata de 4,50 $/nœud/mois. **Un nœud auto-hébergé est de toute façon
exempt de la propre licence de Netdata** (l'agent est open source) ; ce que les frais
de RAD paient, c'est le déploiement, la mise à jour et la surface opérationnelle de
qualité Cloud SQL que le plan Business devrait autrement acheter séparément sur
votre propre serveur.

### Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Netdata s'exécute dans **un projet géré par RAD pour vous**, vous avez une
deuxième option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer
l'ensemble du projet et le restaurer dans les 30 jours pour presque rien.** Cela
convient bien mieux à Netdata dont vous n'avez besoin qu'occasionnellement — une
démo, une évaluation, un projet saisonnier — que de le faire fonctionner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les
> conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les
> ressources qu'il contient, sera utilisable après sa restauration, de sorte que la
> restauration ne peut pas être considérée comme un moyen de récupérer un projet
> supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes
> appropriées des données et de la configuration de l'application et de les avoir
> stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré
> ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir
> la section suivante) et à restaurer sa configuration et ses données à partir de
> ces sauvegardes.

- **Comment ça marche.** La suppression d'un projet géré par RAD délie d'abord sa
  facturation, puis demande à Google de supprimer le projet. Google ne supprime pas
  le projet immédiatement : il le conserve, récupérable, pendant 30 jours. Comme la
  facturation est déjà déliée, rien n'est facturé pendant qu'il attend. Contrairement
  à la suppression d'un module, cela ne démantèle pas les ressources de calcul une
  par une — l'ensemble du projet, et tout ce qu'il contient, s'arrête simplement.
- **La restauration est une vérification, pas une reconstruction.** Dans les 30
  jours, le propriétaire du projet peut le restaurer. RAD demande à Google de
  réactiver le projet et de rattacher son compte de facturation, puis vous demande
  d'exécuter **Mettre à jour** sur chaque déploiement pour confirmer que tout est
  revenu. Comme rien n'a été détruit individuellement, cette mise à jour trouve les
  mêmes ressources déjà présentes — c'est une vérification, pas une reconstruction,
  et une mise à jour ne facture plus jamais les frais de module. Les mises à jour
  sont incluses dans le prix (5 par mois pour chaque déploiement), donc une
  restauration ne coûte normalement aucun crédit.
- **Ainsi, un mois d'utilisation occasionnelle peut coûter quelques dollars, et non
  les 51 $ US par mois pour le maintenir en fonctionnement.** Déployez Netdata,
  utilisez-le pendant un certain temps, supprimez le projet. Restaurez-le la
  prochaine fois que vous en avez besoin, confirmez avec Mettre à jour, et
  supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez les frais de
  module qu'une seule fois et le temps réel d'activité de Netdata.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (pas un projet
  que vous apportez et dont RAD ne gère que la facturation), et vous le restaurez
  vous-même dans les 30 jours — après cela, Google le supprime définitivement. La
  restauration est admise comme la création d'un nouveau projet : votre solde de
  crédits achetés doit toujours dépasser le seuil du niveau (100 crédits pour le
  niveau sandbox qui convient à la plupart des études et des démos). Google indique
  que la plupart des services sont de nouveau pleinement fonctionnels dans les 36
  heures suivant une restauration.
- **Une lacune notable : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un compartiment (bucket) à l'intérieur du projet, et ce compartiment ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois le projet supprimé — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Netdata et souhaitez conserver ce travail, copiez une sauvegarde à l'extérieur (sur Google Drive ou dans un compartiment hors du projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.

### Payer uniquement pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre
projet, ou une fois la fenêtre de 30 jours passée, la façon d'arrêter de payer est
de supprimer le déploiement et de le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** Les frais de module à nouveau (les builds sont
  inclus) : 40 crédits (4,00 $ US) dans votre propre projet, ou 36 crédits dans un
  projet géré par RAD. La suppression permet d'économiser de l'argent une fois que
  Netdata resterait inutilisé pendant environ 7 jours ou plus dans votre propre
  projet (environ 0,64 $ US par jour), ou environ 3 jours ou plus dans un projet
  géré par RAD (17 crédits par jour).
- **La majeure partie du coût d'exécution est généralement la base de données et
  toute VM de fichier/cache partagée.** Elles ne s'arrêtent que lorsque rien d'autre
  dans le projet ne les utilise, donc la suppression de Netdata alors que quelque
  chose d'autre partage le projet n'économise que la partie calcul de cette
  application.
- **Conservez d'abord vos données.** Les sauvegardes nocturnes vont dans un bucket
  à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la
  dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une
  classe. Chaque participant dispose de Netdata dans son propre projet Google Cloud
  pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le
  formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant
  paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés
  retournent au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute
  Netdata pour un client à partir d'un portefeuille cloisonné qu'il finance, et
  règle directement avec le client. Si le portefeuille est faible, la facturation
  est suspendue et les données sont conservées, de sorte que personne ne reçoit de
  facture inattendue. À la fin, le partenaire transfère le projet et les
  déploiements deviennent la propriété du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN,
  GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing Catalog ;
[Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects)
pour la fenêtre de récupération de 30 jours et ce qu'elle dit sur les objets Cloud Storage sans
suppression logicielle ; frais RAD et estimations de crédits quotidiens de
[radmodules.dev/pricing](https://radmodules.dev/pricing) ;
[Tarification Netdata Cloud](https://www.netdata.cloud/pricing/). Les prix changent ;
vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Netdata s'exécute comme un conteneur unique sur Cloud Run v2, écoutant sur le port
**19999**. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Conteneur unique, 1 vCPU / 1 GiB par défaut ; écoute sur le port 19999 |
| Base de données | _Aucune_ | Netdata n'a pas de base de données SQL — les métriques sont stockées sur disque sous `/var/lib/netdata` |
| Stockage d'objets | Cloud Storage | Un bucket de données, monté comme un volume **GCS FUSE** à `/var/lib/netdata` |
| Cache et file d'attente | _Aucun_ | Netdata n'utilise pas Redis (`enable_redis` est forcé `false`) |
| Secrets | Secret Manager | `NETDATA_ADMIN_PASSWORD` de 32 caractères, généré par défaut (`enable_admin_password = true`) |
| Ingress | URL Cloud Run / Équilibrage de charge Cloud | **Par défaut `all`** — public ; une garde au moment de la planification exige `enable_admin_password = true` pour l'associer |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Pas de base de données.** Netdata est un agent autonome ; il n'y a pas
  d'instance Cloud SQL, pas de job `db-init` et pas de migration de schéma.
  `database_type = NONE`.
- **Le tableau de bord demande une connexion.** Avec `enable_admin_password = true` (la valeur par défaut), le module génère un mot de passe, le conserve dans Secret Manager, et un petit proxy dans l'image du module le demande : nom d'utilisateur `admin`, tous les chemins sauf `/api/v1/info`, dont les sondes de santé ont besoin. Netdata lui-même n'a pas de système de connexion, donc avec `false`, quiconque accède à l'adresse voit toutes les métriques.
- **L'ingress utilise par défaut `all` (public).** Une règle de validation au moment du plan rejette `ingress_settings = "all"` avec
  `enable_admin_password = false`, sauf si `enable_iap = true`. Définissez `internal` pour un accès depuis le VPC uniquement.
- **Instance unique par défaut.** `min_instance_count = 1`, `max_instance_count = 1`. Chaque
  instance Netdata contient sa propre base de données de métriques locale, elle ne
  s'adapte donc pas horizontalement à un stockage partagé — maintenez-la à une
  seule instance.
- **Les métriques persistent dans un bucket GCS FUSE.** `/var/lib/netdata` est
  soutenu par un bucket Cloud Storage (`enable_gcs_storage_volume = true`) afin que la base de
  données de métriques survive aux redémarrages et aux événements de mise à
  l'échelle. Cela nécessite l'environnement d'exécution **gen2**.
- **Pas de Redis.** `enable_redis` est explicitement désactivé ; Netdata n'a
  pas besoin de cache/file d'attente.
- **Le chemin de santé est `/api/v1/info`.** Les sondes de démarrage et de
  vivacité atteignent ce point de terminaison, qui renvoie un corps JSON
  `200` une fois l'agent initialisé.
- **L'image est épinglée à une version via `NETDATA_VERSION`.** `application_version = "latest"`
  se résout en `v2.13.1` au moment du build plutôt qu'en un wrapper `latest` inexistant.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de
services et de ressources sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Netdata {#a-cloud-run--the-netdata-service}

Netdata s'exécute en tant que service Cloud Run v2 écoutant sur le port 19999.
Chaque déploiement crée une révision immuable ; comme Netdata conserve ses
métriques sur une seule base de données locale/GCS, il est normalement exécuté
en tant qu'instance unique plutôt que d'être mis à l'échelle automatiquement.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic,
  les logs et les métriques.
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

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence,
l'environnement d'exécution et la répartition du trafic.

### B. Cloud Storage — persistance des métriques {#b-cloud-storage--metrics-persistence}

Un bucket **Cloud Storage** dédié est provisionné et monté comme un volume
**GCS FUSE** à `/var/lib/netdata`, où Netdata conserve sa base de données de
métriques, son journal d'alarmes et son état de santé. Cela permet de
persister l'historique de surveillance lors des redémarrages de révision et
des redéploiements. GCS FUSE nécessite l'environnement d'exécution gen2.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~netdata"
  gcloud storage ls gs://<data-bucket>/          # bucket name is in the Outputs
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les options GCS Fuse et CMEK.

### C. Secret Manager {#c-secret-manager}

Par défaut (`enable_admin_password = true`), un unique secret de 32 caractères
(`secret-<prefix>-netdata-admin-password`) est généré et injecté en tant que
`NETDATA_ADMIN_PASSWORD` : le mot de passe de l'utilisateur `admin` sur le tableau de bord. Aucun autre secret d'application n'est créé (il n'y a pas de mot de passe de base de données puisqu'il n'y a pas de base de données).

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~netdata-admin-password"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### D. Réseau et ingress {#d-networking--ingress}

Par défaut, le service utilise `ingress_settings = "all"` (public) associé à
`enable_admin_password = true` — la garde de validation du module exige le paramètre
de mot de passe (ou `enable_iap = true`) chaque fois que l'ingress est `all`, et les deux partagent cette valeur par défaut de concert. Les visiteurs se connectent ensuite en tant que `admin`
avec ce mot de passe. Pour un déploiement inaccessible de l'extérieur, définissez `ingress_settings = "internal"`
(VPC uniquement). La sortie `netdata_url`
indique l'URL du service (port 19999).

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### E. Cloud Logging et Monitoring {#e-cloud-logging--monitoring}

Les logs des conteneurs sont envoyés à Cloud Logging ; les métriques Cloud Run
sont envoyées à Cloud Monitoring, avec une vérification de disponibilité
optionnelle (ciblant `/api/v1/info`) et des politiques d'alerte.

- **Console :** Logging → Logs Explorer ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Netdata {#3-netdata-application-behaviour}

> **La dernière minute peut manquée après un crash.** La base de données en direct, avec son historique de métriques, réside dans un
> bucket Cloud Storage, et le bucket reçoit les modifications un peu plus tard que le moment où l'application les écrit.
> Mesuré sur PocketBase : une copie du bucket avait 53 secondes de retard, et 7 enregistrements sur 115 manquaient après
> une restauration depuis celui-ci. Cela n'a pas été mesuré sur cette application, qui stocke ses données de la même manière. La même chose
> s'applique à chaque sauvegarde nocturne, qui copie le bucket. Pour des travaux que vous ne pouvez pas refaire, utilisez
> [Netdata_GKE](Netdata_GKE.md), qui conserve par défaut la base de données sur son propre disque.

- **Pas de bootstrap de base de données.** Il n'y a pas de job `db-init` et pas de
  migration de schéma. L'agent écrit sa base de données de métriques round-robin
  directement dans `/var/lib/netdata` (le volume GCS FUSE) au premier démarrage.
- **Persistance des métriques.** L'historique de surveillance ne survit aux
  redémarrages que parce que `/var/lib/netdata` est sauvegardé par le bucket Cloud
  Storage. Si vous désactivez `enable_gcs_storage_volume` (ou si le bucket est vide), chaque
  nouvelle révision démarre avec une base de données de métriques vierge.
- **Connexion.** Le navigateur demande un nom d'utilisateur et un mot de passe : `admin` et la valeur du secret (voir
  [Secret Manager](#c-secret-manager)). L'API REST en a également besoin, par exemple `curl -u admin` ; seul
  `/api/v1/info` répond sans.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent
  **`/api/v1/info`**, qui renvoie un corps JSON `200` une fois
  l'agent initialisé. Vérifiez-le :
  ```bash
  # from within the VPC (or after port-forwarding / LB):
  curl -s "$NETDATA_URL/api/v1/info" | head
  ```
- **Fonctionnement en instance unique.** Étant donné que chaque instance possède sa
  base de données de métriques locale, maintenez `min_instance_count = max_instance_count = 1`. La mise à
  l'échelle produit des agents indépendants et non fédérés, et non un tableau de
  bord partagé.
- **Netdata Cloud (facultatif).** Pour centraliser plusieurs agents, revendiquez
  cette instance auprès de Netdata Cloud après le déploiement (via un jeton de
  revendication / un environnement de salles) — une étape d'opérateur, non
  provisionnée par le module.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme
de déploiement. Seuls les paramètres spécifiques ou notables pour Netdata sont
listés ; toutes les autres entrées sont héritées de [App_CloudRun](App_CloudRun.md)
avec son comportement standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `netdata` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Netdata image tag; `latest` resolves to `v2.13.1` at build time. Pin a specific tag in production. |
| `enable_admin_password` | `true` | Demander une connexion sur le tableau de bord : utilisateur `admin`, un mot de passe généré de 32 caractères dans Secret Manager. **Doit être `true` lorsque `ingress_settings = "all"`** (le couplage par défaut), sauf si `enable_iap = true`. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `1000m` | CPU par instance. |
| `memory_limit` | `1Gi` | Mémoire par instance ; augmentez si vous surveillez de nombreuses collections. |
| `min_instance_count` | `1` | Maintenez à 1 — Netdata contient une base de données de métriques locale par instance. |
| `cpu_always_allocated` | `false` | Conserver le CPU entre les requêtes (facturation basée sur l'instance). Nécessaire pour les tâches que l'application effectue sans requête : planificateurs, workers de file d'attente, jobs temporisés. Valeur par défaut `false` : CPU uniquement pendant le traitement d'une requête, ce qui coûte moins cher. |
| `max_instance_count` | `1` | Maintenez à 1 ; la mise à l'échelle produit des agents indépendants et non fédérés. |
| `container_port` | `19999` | Port sur lequel Netdata écoute (tableau de bord + API REST). |
| `enable_cloudsql_volume` | `false` | Pas de Cloud SQL — Netdata n'a pas de base de données. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 5 — Contrôle d'accès et d'ingress {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Public par défaut, couplé à `enable_admin_password = true` (une vérification au moment du plan impose ce couplage, sauf si `enable_iap = true`). Définissez `internal` pour un accès depuis le VPC uniquement. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Acheminer uniquement le trafic RFC 1918 via le VPC. |
| `enable_iap` | `false` | Connexion Google devant un équilibreur de charge externe — la méthode recommandée pour exposer Netdata publiquement. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 10 — Stockage et système de fichiers {#group-10--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Crée le bucket de données GCS (le montage FUSE `/var/lib/netdata`). |
| `storage_buckets` | `[]` | Buckets supplémentaires au-delà du bucket de données auto-provisionné. |
| `gcs_volumes` | `[]` | Montages GCS Fuse supplémentaires (nécessite gen2). Le montage `/var/lib/netdata` est ajouté automatiquement. |
| `enable_nfs` | `false` | Désactivé par défaut ; Netdata ne nécessite pas de NFS. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Fixé à `NONE` par Netdata_Common — Netdata n'a pas de base de données SQL. Non référencé. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/api/v1/info`, délai de 15s, 10 tentatives | Sonde de démarrage ; `/api/v1/info` renvoie 200 JSON lorsque prêt. |
| `liveness_probe` | HTTP `/api/v1/info`, délai de 30s | Sonde de vivacité. |
| `uptime_check_config` | désactivé, chemin `/api/v1/info` | Vérification de disponibilité Cloud Monitoring optionnelle (ne se déclenche que lorsque le point de terminaison est publiquement accessible). |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

---

## 5. Sorties {#5-outputs}

Retournées lors d'un déploiement réussi — le moyen le plus rapide de localiser et
d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `netdata_url` | URL du service pour le tableau de bord/API Netdata (port 19999) — accessible publiquement par défaut (`ingress_settings = "all"`) ; restreint au VPC si `ingress_settings = "internal"`. |
| `service_location` | Région dans laquelle le service s'exécute. |
| `stage_services` | Détails du service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'activé). |
| `storage_buckets` | Buckets Cloud Storage créés (inclut le bucket de données `/var/lib/netdata`). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | État de la surveillance, canaux, vérifications de disponibilité. |
| `initialization_jobs` | Noms des jobs de configuration (vide par défaut — Netdata n'en a pas). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | État et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et état CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du tableau de bord (nom d'utilisateur : admin). Vide lorsque enable_admin_password est false. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service
> dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration via le moteur de socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment du plan. De plus, `Netdata_CloudRun` ajoute ses propres protections : `min_instance_count ≤ max_instance_count`, et `ingress_settings = "all"` est rejeté sauf si `enable_admin_password = true` ou `enable_iap = true`. Une configuration non valide fait échouer le **plan** avec une erreur claire et nommée avant qu'aucune ressource ne soit créée. |

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `ingress_settings` + `enable_admin_password` | Conserver la valeur par défaut (`all` avec une connexion), ou utiliser `internal` | Critique | Sans connexion, toute personne accédant à l'adresse voit toutes les métriques de l'hôte. Le plan refuse `all` sans cela, sauf si `enable_iap = true`. |
| `enable_gcs_storage_volume` (Commun) / bucket de données | Maintenez le montage GCS FUSE activé | Élevé | Sans le bucket `/var/lib/netdata`, chaque révision démarre avec une base de données de métriques vide — tout l'historique est perdu au redémarrage. |
| `max_instance_count` | `1` | Élevé | La mise à l'échelle au-delà de 1 crée des agents indépendants avec des bases de données de métriques locales distinctes, et non un tableau de bord partagé — données confuses et non fédérées. |
| `application_name` | Définir une fois | Élevé | Immuable après le premier déploiement ; le renommage recrée le service, le secret et le bucket. |
| `container_port` | `19999` | Élevé | Netdata n'écoute que sur 19999 ; changer le port sans changer `NETDATA_LISTENER_PORT` interrompt la sonde de démarrage. |
| `execution_environment` | `gen2` | Élevé | GCS FUSE pour `/var/lib/netdata` nécessite gen2 ; gen1 ne peut pas le monter. |
| `enable_iap` | Activer lorsque les utilisateurs doivent se connecter avec leur compte Google | Moyen | Sans cela, le mot de passe partagé unique de `admin` protège le tableau de bord. |
| `memory_limit` | `1Gi` (augmenter pour de nombreuses collections) | Moyen | Une mémoire sous-dimensionnée peut provoquer un OOM de l'agent lors de la surveillance d'un grand nombre de graphiques. |
| `application_version` | Fixer une version (tag) en production | Moyen | `latest` pointe vers `v2.13.1` au moment du build ; fixez-la pour contrôler les mises à niveau. |

---

Pour le comportement de la fondation référencé tout au long — identité de service,
mise à l'échelle et concurrence, ingress et équilibrage de charge, CI/CD, Cloud
Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir d'images
— voir **[App_CloudRun](App_CloudRun.md)**. La configuration d'application
spécifique à Netdata partagée avec la variante GKE est décrite dans
**[Netdata_Common](Netdata_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Netdata sur Cloud Run](../labs/Netdata_CloudRun.md) — déployez-le étape par étape, avec les écrans de console et les commandes à chaque étape.
- [Netdata sur GKE Autopilot](Netdata_GKE.md) — la même application sur Kubernetes, pour quand vous avez besoin de l'autre cible de déploiement.
- [Netdata Common — Configuration d'application partagée](Netdata_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Uptime Kuma sur Google Cloud Run](UptimeKuma_CloudRun.md), [Gatus sur Google Cloud Run](Gatus_CloudRun.md), [Healthchecks sur Google Cloud Run](Healthchecks_CloudRun.md), [Beszel sur Google Cloud Run](Beszel_CloudRun.md) dans la solution **Monitoring & NOC**.
