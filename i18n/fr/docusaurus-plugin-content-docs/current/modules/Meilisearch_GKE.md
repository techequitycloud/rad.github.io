---
title: "Meilisearch sur GKE Autopilot"
description: "Référence de configuration pour le déploiement de Meilisearch sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Meilisearch_GKE.md @ cd6b5825 sha256:2bdfa24330e9 -->

# Meilisearch sur GKE Autopilot {#meilisearch-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Meilisearch_GKE.png" alt="Meilisearch on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Meilisearch est un moteur de recherche rapide et open source — un binaire Rust
unique qui offre une recherche instantanée, tolérante aux fautes de frappe et
à facettes derrière une API REST simple. Il est largement utilisé comme
alternative auto-hébergeable à Algolia. Ce module déploie Meilisearch sur
**GKE Autopilot** au-dessus de la fondation [App_GKE](App_GKE.md), qui
provisionne et gère l'infrastructure partagée de Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Meilisearch et sur la
manière de les explorer et de les exploiter depuis la console Google Cloud et la
ligne de commande. Pour les mécanismes communs à toutes les applications GKE —
Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC Service Controls, sauvegardes et cycle de vie du
déploiement — veuillez vous référer au [guide de la fondation
App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Coût de Meilisearch sur RAD et comparaison {#what-meilisearch-costs-on-rad-and-how-that-compares}

**L'exécution de Meilisearch dans votre propre projet GCP coûte environ 42,08 $/mois en frais Google Cloud ; les frais de module de RAD sont de 75 crédits uniques (ou 67,5 crédits dans un projet géré par RAD), couvrant la configuration et le support — pas la facture cloud continue, que Google vous facture directement dans votre propre projet ou que RAD mesure à l'heure en crédits dans un projet géré par RAD.**
Si vous déployez dans un projet géré par RAD, vous pouvez tout mettre en pause gratuitement lorsque vous ne l'utilisez pas — voir [Mettre en pause gratuitement](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | 75 crédits, une fois | 67,5 crédits, une fois (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | ~42,08 $/mois, facturé à votre propre compte de facturation au prix catalogue de Google | ~75 crédits/jour, mesuré à l'heure par RAD au prix catalogue plus marge |

**Pourquoi les deux colonnes diffèrent.** Le chiffre pour les projets gérés par RAD inclut les frais de gestion du cluster GKE (environ 73 $ US par mois) et la fondation partagée du projet. Dans votre propre projet, le niveau gratuit de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que le chiffre du projet propre suppose. Il est estimé à partir des prix catalogue de Google, car il n'y a pas encore suffisamment d'historique GKE géré par RAD pour le mesurer, de sorte que la confirmation de déploiement ne le cite pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | US$/mois (prix catalogue Google, us-central1) |
|---|---|
| Pod GKE Autopilot, 1x vCPU / 1 GiB | 36,08 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ si c'est votre seul cluster, sinon ~73 $ |
| **Total** | **42,08 $** |

### Comparaison {#how-it-compares}

- Le cloud géré officiel de Meilisearch commence à **20 $/mois** (source : https://www.meilisearch.com/pricing), géré par le projet lui-même sans infrastructure à exploiter — la comparaison qui importe ici est moins le prix affiché que de savoir si vous voulez le cloud du fournisseur ou votre propre projet GCP avec RAD le gérant.
- L'exécuter vous-même sur un VPS nu dimensionné pour cette charge de travail (une machine plus petite suffit — un Hetzner de classe CX11 ou un Droplet DigitalOcean de 1 vCPU/1-2 Go coûte **6-12 $/mois** — mais il faut toujours quelqu'un pour le patcher, le sauvegarder et le surveiller, ce que Cloud SQL, Secret Manager et la surveillance gérés par RAD couvrent pour vous) est l'option la moins chère en termes de coûts, car l'empreinte de ce module est faible — mais vous êtes de nouveau responsable de la mise à jour et de la sauvegarde.
- Dans tous les cas, il s'agit d'une couche de recherche placée devant un catalogue ou un site de contenu, de sorte que le coût d'exécution ci-dessus est ce qui génère réellement la facture, et non les frais de module — et ce coût d'exécution est celui que vous pouvez mettre en pause (voir ci-dessous).

### Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

**C'est le titre pour un projet géré par RAD.** La suppression d'un projet géré par RAD
délie d'abord sa facturation, puis demande à Google de supprimer le projet
purement et simplement — la suppression logicielle récupérable de 30 jours de
Google. Contrairement à la suppression d'un module, cela ne détruit pas Cloud
SQL, aucune VM ou la ressource de calcul une par une : l'ensemble du projet
s'arrête simplement, et rien n'est facturé pendant qu'il attend, car la
facturation est déjà déliée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration. La restauration ne peut donc pas être considérée comme un moyen fiable de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, dans les 30 jours et uniquement par le propriétaire du projet,
demande à Google de récupérer le projet et de rattacher son compte de
facturation, puis vous demande d'exécuter une mise à jour sur chaque
déploiement pour confirmer que tout est revenu. Comme rien n'a été détruit
individuellement, cette mise à jour trouve les mêmes ressources déjà présentes
— c'est une vérification, pas une reconstruction, et une mise à jour ne facture
jamais les frais de module à nouveau. Les mises à jour sont incluses dans le
prix (5 par mois pour chaque déploiement), donc une restauration ne coûte
normalement aucun crédit.

Ce qu'il faut : vous devez être propriétaire du projet (pas un projet dont RAD
gère uniquement la facturation), vous devez le restaurer vous-même dans les 30
jours — après cela, Google le supprime définitivement — et la restauration est
admise comme la création d'un nouveau projet, donc votre solde de crédits
achetés doit toujours dépasser le seuil du palier (100 crédits pour le palier
sandbox que la plupart des utilisations d'étude/démo conviennent). Google
indique que la plupart des services sont de nouveau pleinement fonctionnels
dans les 36 heures suivant une restauration.

**Une lacune réelle :** les sauvegardes nocturnes sont écrites dans un seau (bucket) à l'intérieur du projet, et ce seau ne conserve les objets supprimés que pendant 7 jours (suppression douce Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé l'application et souhaitez conserver ce travail, copiez une sauvegarde vers l'extérieur (sur Google Drive ou dans un seau hors du projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payer uniquement pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet (ou une fois que vous avez dépassé la fenêtre de
restauration de 30 jours ci-dessus), l'alternative est de supprimer
Meilisearch purement et simplement et de le redéployer plus tard. Un
redéploiement coûte à nouveau les frais de module (les builds sont inclus) — 75
crédits.

La suppression ne permet d'économiser de l'argent que si Meilisearch reste
inutilisé suffisamment longtemps pour que le coût de redéploiement soit
inférieur à son propre coût d'exécution quotidien — par rapport au total du
projet propre ci-dessus, cela représente environ 6 jours ou plus. Il n'y a pas
de base de données séparée ou de VM partagée ici, donc la ressource de calcul
elle-même (et les frais de gestion du cluster GKE partagé, si ce projet
n'exécute aucune autre application GKE) représente la majeure partie du coût
d'exécution — ce qui est exactement ce qui s'arrête au moment où vous supprimez
le déploiement.

**Conservez les données en premier :** les sauvegardes nocturnes vont dans un
bucket à l'intérieur du déploiement et sont supprimées avec lui, donc copiez la
dernière sauvegarde avant de la supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur anime une session pour une classe. Chaque participant dispose de l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing Catalog ; radmodules.dev/pricing pour les frais propres de RAD et les estimations de crédits quotidiens ; https://cloud.google.com/resource-manager/docs/delete-restore-projects pour les mécanismes de pause/restauration ; https://www.meilisearch.com/pricing pour le prix du concurrent nommé.

## 1. Vue d'ensemble {#1-overview}

Meilisearch s'exécute comme une charge de travail Rust à binaire unique,
idéalement en tant que StatefulSet avec un PVC Persistent Disk. Le déploiement
relie un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Binaire Rust, 1 vCPU / 1 GiB par défaut, réplica unique (écriture unique) |
| Stockage persistant | PVC Persistent Disk ou Cloud Storage (GCS FUSE) | `MEILI_DB_PATH` est fixé à `/meili_data` ; le PVC StatefulSet (activé par défaut) est monté là (`stateful_pvc_mount_path` par défaut), et GCS FUSE est utilisé uniquement lorsque le PVC est désactivé |
| Base de données | Aucune | Meilisearch est autonome — pas de Cloud SQL, pas de base de données externe |
| Cache et file d'attente | Aucun | Meilisearch n'a pas de dépendance Redis ou de file d'attente |
| Secrets | Secret Manager → Secret K8s natif | `MEILI_MASTER_KEY` auto-généré (le credential d'administration de recherche) |
| Ingress | Cloud Load Balancing (facultatif) | Service LoadBalancer par défaut ; Gateway externe facultative + certificat géré |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Pas de base de données, pas de Redis.** Meilisearch persiste tout — index,
  documents, paramètres, tâches — dans le répertoire `/meili_data`. Il n'y a pas
  d'instance Cloud SQL ni de Redis à exploiter.
- **La clé principale est obligatoire.** Meilisearch s'exécute en mode
  production (`MEILI_ENV = production`), qui refuse de démarrer sans une
  clé `MEILI_MASTER_KEY` d'au moins 16 octets. Le module génère une clé de 32
  caractères, la stocke dans Secret Manager et l'injecte en tant que **Secret
  Kubernetes natif** (`explicit_secret_values`).
- **PVC StatefulSet par défaut.** `stateful_pvc_enabled = true` fournit un PVC
  Persistent Disk (`stateful_pvc_size = "20Gi"` par défaut) — requis en pratique, car le
  stockage LMDB de Meilisearch écrit à des offsets arbitraux que GCS FUSE ne
  prend pas en charge. Son chemin de montage est par défaut `/meili_data`, le
  chemin fixe `MEILI_DB_PATH` — conservez `stateful_pvc_mount_path = "/meili_data"`
  explicitement pour que le PVC sauvegarde réellement le répertoire de données
  de Meilisearch. Sans le PVC, le bucket de stockage est monté via GCS FUSE à
  `/meili_data`. La configuration du PVC ignore le montage FUSE pour éviter un
  double montage.
- **LoadBalancer par défaut.** `service_type = "LoadBalancer"` expose l'API de
  recherche en externe. Définissez `service_type = "ClusterIP"` et `enable_custom_domain = false`
pour la conserver au sein du cluster à la place, ou utilisez la passerelle (`enable_custom_domain`, également active par défaut) pour un
  domaine personnalisé avec un certificat géré.
- **Réplica unique.** `max_instance_count = 1`. Meilisearch est à écriture unique ;
  plusieurs pods partageant un PVC (RWO) ou un bucket corrompent l'index.
  Mettre à l'échelle verticalement.
- **L'image est épinglée à `v1.11`.** La valeur par défaut
  `application_version = "latest"` correspond au build `getmeili/meilisearch:v1.11` ; épinglez une
  version spécifique en production.
- **Santé à `/health`.** Les sondes de démarrage et de vivacité ciblent toutes
  deux `/health`, qui renvoie `{"status":"available"}` une fois le moteur
  prêt.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Meilisearch {#a-gke-autopilot--the-meilisearch-workload}

Meilisearch s'exécute en tant que StatefulSet (ou Deployment) à réplica unique
sur Autopilot, qui facture le CPU/la mémoire que le pod demande réellement.
Comme Meilisearch est à écriture unique, la charge de travail est épinglée à un
seul réplica.

- **Console :** Kubernetes Engine → Charges de travail → sélectionnez la charge de travail Meilisearch pour voir les pods, les révisions et les événements. Kubernetes Engine → Services et Ingress affiche le Service.
- **CLI :**
  ```bash
  kubectl get pods,svc,pvc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  kubectl describe pvc -n "$NAMESPACE"          # PVC capacity and binding
  ```

Voir [App_GKE](App_GKE.md) pour la gestion d'Autopilot, de la mise à l'échelle et du type de charge de travail (Deployment vs StatefulSet).

### B. Stockage persistant — PVC ou Cloud Storage {#b-persistent-storage--pvc-or-cloud-storage}

Les données Meilisearch se trouvent à `/meili_data` (`MEILI_DB_PATH`, fixe). Avec
`stateful_pvc_enabled = true` (par défaut), il s'agit d'un PVC Persistent Disk
(`standard-rwo` par défaut) monté à `stateful_pvc_mount_path`, qui est par défaut
`/meili_data` — ne le modifiez pas. Avec le PVC désactivé, il s'agit du bucket
Cloud Storage `storage` monté via GCS FUSE, qui utilise
automatiquement `/meili_data`. Dans tous les cas, ce volume est la source de
vérité pour tous les index et documents — il n'y a pas de base de données
séparée.

- **Console :** Kubernetes Engine → Stockage (PVC) ; Cloud Storage → Buckets.
- **CLI :**
  ```bash
  kubectl get pvc -n "$NAMESPACE"
  gcloud storage buckets list --project "$PROJECT"     # when GCS FUSE is used
  ```

Voir [App_GKE](App_GKE.md) pour les PVC StatefulSet, les options CMEK et les montages GCS FUSE.

### C. Secret Manager — la clé principale {#c-secret-manager--the-master-key}

Un seul secret cryptographique est généré automatiquement et stocké dans Secret
Manager : `MEILI_MASTER_KEY`, le credential d'administration de recherche. Sur GKE,
il est matérialisé en tant que **Secret Kubernetes natif** et injecté comme
variable d'environnement. La clé principale peut créer/supprimer des index et
générer des clés API à portée limitée, il faut donc la traiter comme un
credential racine et émettre des clés à portée limitée (`POST /keys`) aux
applications.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~api-key"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  kubectl get secret -n "$NAMESPACE"       # the synced native K8s Secret
  ```

L'ID du secret de la clé principale se trouve dans les [Sorties](#5-outputs) (`meilisearch_api_key_secret_id`).
Voir [App_GKE](App_GKE.md) pour le modèle d'injection et de rotation des secrets.

### D. Réseau et ingress {#d-networking--ingress}

Par défaut, la charge de travail est exposée en tant que Service LoadBalancer, accessible de l'extérieur.
Définissez `service_type = "ClusterIP"` et `enable_custom_domain = false`
pour restreindre l'accès à l'intérieur du cluster à la place. Un
domaine personnalisé avec un certificat géré par Google peut être activé via la Gateway
API (`enable_custom_domain`, active par défaut), et une IP statique est réservée par défaut
(`reserve_static_ip = true`) afin que l'adresse persiste après les redéploiements.

- **Console :** Services réseau → Équilibrage de charge ; Réseau VPC → Adresses IP.
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails des IP statiques.

### E. Cloud Logging et Monitoring {#e-cloud-logging--monitoring}

Les sorties stdout/stderr des pods sont acheminées vers Cloud Logging ; les
métriques GKE sont acheminées vers Cloud Monitoring. Des tests de disponibilité
et des stratégies d'alerte facultatifs sont disponibles pour `/health`.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Meilisearch {#3-meilisearch-application-behaviour}

- **Pas de job d'initialisation.** Meilisearch gère son propre stockage et n'a
  pas besoin de bootstrap de base de données, donc aucun job `db-init` ne
  s'exécute. La première requête qui crée un index initialise paresseusement le
  répertoire `/meili_data`.
- **Le mode production nécessite la clé principale.** Avec `MEILI_ENV = production`,
  Meilisearch ne démarrera pas à moins que `MEILI_MASTER_KEY` ne fasse au moins 16
  octets. Le mode production désactive également le mini-tableau de bord web
  intégré — interagissez via l'API REST.
- **Tout est un appel API.** Depuis l'intérieur du cluster (ou via un
  port-forward), créez un index, ajoutez des documents et recherchez avec la
  clé principale comme jeton Bearer :
  ```bash
  kubectl port-forward -n "$NAMESPACE" svc/<service-name> 7700:7700 &
  KEY=$(gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT")

  # Add documents (creates the index on first write):
  curl -X POST "http://localhost:7700/indexes/movies/documents" \
    -H "Authorization: Bearer $KEY" -H 'Content-Type: application/json' \
    --data '[{"id":1,"title":"Interstellar"},{"id":2,"title":"Inception"}]'

  # Search (note the deliberate typo — Meilisearch is typo-tolerant):
  curl "http://localhost:7700/indexes/movies/search" \
    -H "Authorization: Bearer $KEY" -H 'Content-Type: application/json' \
    --data '{"q":"interstellr"}'
  ```
- **Clés API à portée limitée.** N'envoyez pas la clé principale aux navigateurs
  ou aux applications. Créez des clés à portée limitée et expirables avec
  `POST /keys` (en utilisant la clé principale) limitées à des index et des
  actions spécifiques (par exemple, recherche uniquement), et distribuez-les.
- **Le chemin du PVC doit correspondre à `MEILI_DB_PATH`.** `stateful_pvc_mount_path` est
  par défaut `/meili_data`, le chemin fixe `MEILI_DB_PATH`. Ne le
  modifiez pas, sinon les écritures atterrissent sur un volume que Meilisearch
  ne lit jamais.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent
  `/health`, qui renvoie `{"status":"available"}` lorsque le moteur est prêt :
  ```bash
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- \
    wget -qO- http://localhost:7700/health
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la
plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour
Meilisearch sont listés ; toutes les autres entrées sont héritées de
[App_GKE](App_GKE.md) avec son comportement et ses valeurs par défaut
standards.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(obligatoire)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | Adresses e-mail autorisées à accéder au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources pour le suivi des coûts/propriétés. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `meilisearch` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Tag de l'image Meilisearch ; `latest` correspond au build `v1.11` épinglé. Épinglez une version en production. |
| `enable_api_key` | `true` | Génère la clé `MEILI_MASTER_KEY` dans Secret Manager et l'injecte en tant que Secret K8s natif. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `1000m` | CPU par pod. |
| `memory_limit` | `1Gi` | Mémoire par pod ; Meilisearch conserve les structures d'index chaudes en mémoire — augmentez pour les grands index. |
| `min_instance_count` | `1` | GKE maintient au moins un réplica chaud. |
| `max_instance_count` | `1` | **Maintenir à 1.** Meilisearch est à écriture unique ; plusieurs pods corrompent l'index. |
| `timeout_seconds` | `300` | Durée maximale de la requête (0–3600 secondes). |
| `enable_vertical_pod_autoscaling` | `false` | Activez VPA pour dimensionner correctement le CPU/la mémoire. |
| `enable_image_mirroring` | `true` | Mettez en miroir l'image Meilisearch dans Artifact Registry. |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres `MEILI_*` supplémentaires. Les valeurs principales sont définies automatiquement. |
| `secret_environment_variables` | `{}` | Mappage de la variable d'environnement → nom du secret Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence de notification de rotation de Secret Manager. |

### Groupe 6 — Backend et cluster GKE {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `gke_cluster_name` | `""` | Nom du cluster ; vide pour la découverte automatique. |
| `service_type` | `LoadBalancer` | Comment le service Kubernetes est exposé. |
| `workload_type` | `null` | Se résout automatiquement en `StatefulSet` lorsque `stateful_pvc_enabled = true`. |
| `session_affinity` | `None` | Mode d'affinité de session. |
| `termination_grace_period_seconds` | `60` | Secondes après SIGTERM avant SIGKILL — permet à Meilisearch de vider les écritures en attente. |
| `enable_network_segmentation` | `false` | Crée des ressources Kubernetes NetworkPolicy. |

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | Définissez `true` pour un PVC Persistent Disk (recommandé). Sélectionne automatiquement StatefulSet. |
| `stateful_pvc_size` | `20Gi` | Taille du PVC par pod ; ne peut pas être diminuée après la création. |
| `stateful_pvc_mount_path` | `/meili_data` | Chemin du système de fichiers à l'intérieur du conteneur Meilisearch où le PVC par pod est monté. Doit correspondre à MEILI_DB_PATH (/meili_data) ; Meilisearch y stocke son index entier et le monter ailleurs laisse l'index sur un stockage éphémère. |
| `stateful_pvc_storage_class` | `standard-rwo` | `standard-rwo` (PD équilibré) ou `premium-rwo` (IOPS plus élevés). |
| `stateful_fs_group` | `3000` | GID fsGroup pour l'accès en écriture au PVC. |
| `stateful_headless_service` / `stateful_pod_management_policy` / `stateful_update_strategy` | `null` | Valeurs par défaut de la fondation pour les identités stables, les redémarrages ordonnés, les mises à jour progressives. |

### Groupe 8 — Quota de ressources {#group-8--resource-quota}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_resource_quota` | `false` | Crée un ResourceQuota d'espace de noms. |
| `quota_memory_requests` / `quota_memory_limits` | `""` | **Doit utiliser des suffixes binaires** (`4Gi`, `8192Mi`) ; les entiers nus sont des octets et bloquent la planification. |
| `quota_cpu_requests` / `quota_cpu_limits` / `quota_max_pods` / `quota_max_services` / `quota_max_pvcs` | `""` | Limites de ressources de l'espace de noms. |

### Groupe 9 — Politiques de fiabilité {#group-9--reliability-policies}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protège la disponibilité pendant les mises à niveau de nœuds. |
| `pdb_min_available` | `1` | Nombre minimal de pods disponibles pendant les perturbations volontaires. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/health` délai de 15s | Sonde de démarrage ; renvoie `{"status":"available"}` quand prêt. |
| `liveness_probe` | HTTP `/health` délai de 30s | Sonde de vivacité (même endpoint). |
| `startup_probe_config` | HTTP `/health` | Sonde de démarrage structurée au niveau App_GKE. |
| `health_check_config` | HTTP `/health` | Sonde de vivacité structurée au niveau App_GKE. |
| `uptime_check_config` | désactivé | Test de disponibilité Cloud Monitoring facultatif contre `/health`. |
| `alert_policies` | `[]` | Politiques d'alerte métrique facultatives. |

### Groupe 11 — Jobs et tâches planifiées {#group-11--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Meilisearch ne nécessite pas de job d'initialisation par défaut ; fournissez des jobs uniquement pour le chargement de données personnalisé. |
| `cron_jobs` | `[]` | CronJobs Kubernetes planifiés (par exemple, des dumps de snapshots). |
| `additional_services` | `[]` | Services sidecar ou auxiliaires déployés avec Meilisearch. |

### Groupe 12 — CI/CD et autorisation binaire {#group-12--cicd--binary-authorization}

Intégration standard App_GKE Cloud Build / Cloud Deploy — voir
[App_GKE](App_GKE.md). Entrées clés : `enable_cicd_trigger`, `github_repository_url`,
`github_token`, `enable_cloud_deploy`, `enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | Meilisearch utilise GCS ou un PVC pour le stockage ; NFS est désactivé par défaut. |
| `nfs_mount_path` | `/mnt/nfs` | Chemin de montage à l'intérieur du conteneur. |
| `network_tags` | `["nfsserver"]` | Tags réseau des nœuds/pods ; `nfsserver` est requis lorsque `enable_nfs = true`. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les tags de ses machines. |

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Le bucket `<prefix>-storage` est toujours créé (utilisé à `/meili_data` quand pas de PVC). |
| `storage_buckets` | `[]` | Buckets supplémentaires à provisionner. |
| `gcs_volumes` | `[]` | Montages GCS FUSE supplémentaires (le bucket de stockage est ajouté automatiquement lorsque le PVC n'est pas utilisé). |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | `7` / `true` / `30` | Politique de nettoyage d'Artifact Registry. |

### Groupe 17 — Sauvegarde et maintenance {#group-17--backup--maintenance}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Expression Cron (UTC) de la sauvegarde des fichiers : sans base de données SQL, le CronJob `<service>-files-export` archive un instantané du disque de données dans le bucket de sauvegardes. |
| `backup_retention_days` | `7` | Rétention ; augmentez à 30–90 pour la production/conformité. |
| `enable_backup_import` / `backup_file` / `backup_source` / `backup_format` | options de restauration | Restaure une sauvegarde de fichiers du disque de données dans un nouveau site (voir [App_GKE](App_GKE.md), Groupe 17). `backup_uri` n'est pas transmis au socle. |

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionne la Gateway pour les noms d'hôtes personnalisés + certificat géré. Ne prend effet que lorsque `application_domains` n'est pas vide. |
| `application_domains` | `[]` | Noms d'hôtes à servir. |
| `reserve_static_ip` / `static_ip_name` | `true` / `""` | IP externe stable sur les redéploiements. |

### Groupe 20 — Identity-Aware Proxy (IAP) {#group-20--identity-aware-proxy-iap}

> **Attention :** IAP nécessite une authentification d'identité Google pour
> **toutes** les requêtes entrantes, y compris les appels des applications
> interrogeant l'API de recherche. Activez-le pour un endpoint sécurisé et
> orienté utilisateur ; générez des clés API à portée limitée pour l'accès
> programmatique.

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Exige une connexion Google devant Meilisearch (nécessite `enable_custom_domain`). |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Requis lorsque IAP est activé (sensible). |

> Une personne autorisée à accéder à une application protégée par IAP réussit également la connexion Google des autres applications protégées par IAP dans le même projet :
> n'en prévoyez qu'une par projet, ou les mêmes personnes pour toutes. Plus de détails dans [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Groupe 21 — Cloud Armor {#group-21--cloud-armor}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attache une politique Cloud Armor (WAF) au backend Ingress. |
| `admin_ip_ranges` | `[]` | CIDR autorisés à un accès privilégié. |
| `cloud_armor_policy_name` | `default-waf-policy` | Nom de la politique. |
| `enable_cdn` | `false` | Active Cloud CDN sur le backend Ingress GKE. |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Applique un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen
le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel la charge de travail s'exécute. |
| `service_cluster_ip` | ClusterIP intra-cluster. |
| `stage_service_cluster_ips` | Mappage des ClusterIP pour les services spécifiques à chaque étape. |
| `service_external_ip` | IP externe du LoadBalancer (lorsqu'une IP statique est réservée). |
| `api_url` | URL pour atteindre l'API REST de Meilisearch. |
| `meilisearch_api_key_secret_id` | ID du secret Secret Manager pour la clé principale. Vide lorsque `enable_api_key = false`. |
| `statefulset_name` | Nom du StatefulSet (lorsque le type de charge de travail est StatefulSet). |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | État et canaux de surveillance. |
| `initialization_jobs` | Noms des jobs de configuration personnalisés. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `cicd_configuration` | État et détails CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster/la charge de travail est prêt. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et état CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment de la planification.** Ce module transmet sa configuration au moteur de fondation [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment de la planification — une charge de travail `Deployment` avec un PVC activé, IAP sans identités autorisées ou client OAuth, des quotas de mémoire sans suffixes binaires, un `backup_retention_days` hors limites. Une configuration invalide fait échouer le **plan** avec une erreur claire et nommée avant la création de toute ressource, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'à l'application ou à l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence si erroné |
|---|---|---|---|
| `enable_api_key` | `true` | Critique | Le désactiver supprime la clé principale ; en mode production, Meilisearch refuse de démarrer, et s'il fonctionnait, toute personne atteignant le service pourrait lire ou supprimer chaque index. |
| `max_instance_count` | `1` | Critique | Plus d'un pod partageant le PVC RWO ou le bucket GCS corrompt l'index. |
| `stateful_pvc_mount_path` | laisser à `/meili_data` | Critique | Doit correspondre au chemin fixe `MEILI_DB_PATH` ; monté ailleurs, le PVC ne reçoit jamais les données de l'index et apparaît vide. |
| `stateful_pvc_size` | dimensionner au jeu de données | Critique | Ne peut pas être diminué après la création ; trop petit et le PVC se remplit, arrêtant les écritures. |
| `workload_type` vs `stateful_pvc_enabled` | laisser `stateful_pvc_enabled` le piloter | Critique | `workload_type = "Deployment"` avec `stateful_pvc_enabled = true` est rejeté au moment de la planification ; le PVC a besoin d'un StatefulSet. |
| `MEILI_MASTER_KEY` (auto-généré) | Rotation uniquement avec les mises à jour client | Élevé | La rotation de la clé sans mise à jour des clients interrompt tous les appels de recherche et d'administration authentifiés. |
| `stateful_pvc_enabled` | `true` pour la production | Élevé | GCS FUSE a une latence plus élevée qu'un PVC PD ; un index occupé fonctionne sensiblement mieux sur un PVC. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Les entiers nus sont des octets et bloquent toute planification de pod dans l'espace de noms. |
| `memory_limit` | `1Gi`+ | Élevé | Trop peu de mémoire pour un grand index provoque des arrêts OOM sous charge de requête. |
| `enable_iap` | pour un endpoint privé, orienté utilisateur | Moyen | IAP nécessite une identité Google pour chaque requête ; il bloque également les appels d'applications/services non authentifiés — utilisez des clés API à portée limitée pour ceux-ci. |
| `enable_pod_disruption_budget` | `true` | Moyen | La désactivation permet à GKE d'expulser le pod unique pendant la maintenance, provoquant une panne de recherche. |
| `backup_retention_days` | `7` (augmenter pour la production) | Moyen | Trop court pour récupérer d'une suppression accidentelle d'index découverte tardivement. |

---

Pour le comportement de la fondation référencé tout au long — IAM et Workload
Identity, autoscaling, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, sauvegardes et mise en miroir d'images — voir
**[App_GKE](App_GKE.md)**. La configuration d'application spécifique à
Meilisearch est décrite dans **[Meilisearch_Common](Meilisearch_Common.md)**.

<!-- related-guides -->

## Guides connexes {#related-guides}

- [Lab pratique : Meilisearch sur GKE Autopilot](../labs/Meilisearch_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Meilisearch Common — Configuration d'application partagée](Meilisearch_Common.md) — la configuration de l'application Meilisearch sur laquelle ce module s'appuie.
