---
title: "Gokapi sur GKE Autopilot"
description: "Référence de configuration pour déployer Gokapi sur GKE Autopilot avec le module RAD — variables, architecture, mise en réseau et opérations."
---

<!-- translated-from: docs/modules/Gokapi_GKE.md @ 2ea88681 sha256:13d5b1dee57b -->

# Gokapi sur GKE Autopilot {#gokapi-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Gokapi_GKE.png" alt="Gokapi sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Gokapi est un serveur de partage de fichiers léger et auto-hébergé, écrit en Go — une
alternative auto-hébergée à WeTransfer. Les utilisateurs chargent des fichiers et génèrent des
liens de téléchargement partagables avec des dates d'expiration facultatives, des limites de nombre de
téléchargements et une protection par mot de passe, le tout reposant sur une base de données SQLite interne
(aucune base de données externe requise). Ce module déploie Gokapi sur **GKE Autopilot** au-dessus
du socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google
Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Gokapi et sur la manière de les explorer et de les exploiter
depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à
toutes les applications GKE — Workload Identity, ingress, autoscaling, CI/CD,
Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie
du déploiement — consultez le [guide du module socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Gokapi sur RAD et comment cela se compare {#what-gokapi-costs-on-rad-and-how-that-compares}

**Exécuter Gokapi dans votre propre projet Google Cloud coûte environ 42,08 US$/mois en frais Google Cloud, en plus d'une redevance unique de module RAD de 75 crédits** (67,5 crédits — soit 10 % de moins — dans un projet géré par RAD). Gokapi est un serveur de partage de fichiers léger et auto-hébergé écrit en Go. Si vous déployez dans un projet géré par RAD, vous pouvez tout mettre en pause gratuitement et reprendre plus tard — voir "Mettre en pause gratuitement" ci-dessous.

*Gokapi est également disponible sur Cloud Run — consultez le [guide Cloud Run](Gokapi_CloudRun.md) pour l'option la moins coûteuse ; ce guide couvre la variante GKE.*

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | **75 crédits** (unique) | **67,5 crédits** (unique, 10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civils UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût d'exécution Google Cloud | ~42,08 US$/mois, facturé sur votre propre compte de facturation Google au tarif public | ~75 crédits/jour (~7,50 US$/jour), comptabilisés à l'heure au tarif public majoré de la marge de RAD |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit leur montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | US$/mois (tarif public Google, us-central1) |
|---|---|
| Pod GKE Autopilot, 1 vCPU / 1 Gio | 36,08 US$ |
| Cloud NAT et mise en réseau | 5 US$ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 US$ |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre unique cluster, sinon ~73 |
| **Total** | **42,08 US$** |

### Comment cela se compare {#how-it-compares}

- Il n'existe pas de version hébergée ou cloud officielle de Gokapi à laquelle se comparer ; la comparaison honnête s'effectue donc avec une infrastructure autogérée, et non avec un SaaS concurrent.
- Un VPS nu dimensionné à environ 1 vCPU / 1 Gio — un Hetzner CPX22 (2 vCPU/4 Go, ~24 US$/mois), un Droplet DigitalOcean 2 vCPU/4 Go (24 US$/mois), ou le propre e2-standard-2 de Compute Engine sur GCP (2 vCPU/8 Go, ~49 US$/mois) — est généralement moins cher que le tarif affiché par RAD ; un VPS d'une ou deux tailles en dessous le serait encore plus.
- Ce que ce prix inférieur n'inclut pas, c'est le temps propre de l'administrateur : appliquer les correctifs de l'OS, effectuer la rotation des sauvegardes de bases de données, renouveler les certificats TLS et surveiller les temps d'arrêt. Les services managés de RAD (Cloud SQL, Secret Manager et surveillance) font cela pour vous, ce qui constitue le véritable compromis et non le prix affiché.
- RAD ne prétend pas être financièrement moins cher qu'un VPS nu — ce n'est généralement pas le cas. L'argument en faveur de RAD réside dans ce qui est géré pour vous.

### Mettre en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Gokapi s'exécute dans un **projet géré par RAD**, vous pouvez cesser totalement de payer pour celui-ci sans le détruire.
La suppression de ce projet dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet —
via la suppression logique (soft delete) de 30 jours propre à Google. Contrairement à la suppression du module Gokapi de manière isolée,
cela ne détruit pas un par un Cloud SQL, les machines virtuelles ou les ressources de calcul : l'ensemble du projet s'arrête simplement
et plus rien n'est facturé pendant son attente, puisque la facturation est déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; on ne peut donc pas compter sur la restauration comme méthode de récupération d'un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, dans un délai de 30 jours et réalisée uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et rattaché
son compte de facturation, puis vous invite à exécuter un Update sur chaque déploiement pour confirmer que tout est revenu en place. Comme
rien n'a été individuellement détruit, cet Update retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification et non d'une
reconstruction, et un Update ne refacture jamais les frais de module. Les mises à jour (Updates) sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit. Les frais de module de 67,5 crédits
ne sont pas facturés une seconde fois.

Ce dont cela a besoin : vous devez être propriétaire du projet (et non d'un projet dont RAD gère seulement la facturation), vous devez le restaurer vous-même
dans les 30 jours — passé ce délai, Google le supprime définitivement — et la restauration est admise comme la création d'un nouveau
projet, de sorte que votre solde de crédits achetés doit toujours couvrir le plancher du palier (100 crédits pour le palier sandbox utilisé pour la plupart des études et démos convient). Google indique que la plupart des services refonctionnent pleinement dans les 36 heures suivant une restauration.

Une lacune réelle : les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du projet, et ce bucket conserve
les objets supprimés pendant 7 jours seulement (suppression logique Cloud Storage, telle que configurée par le module), ne comptez donc pas
sur lui une fois que vous supprimez le projet — même si le projet lui-même est récupérable pendant 30 jours. Si
vous avez personnalisé Gokapi et souhaitez conserver ce travail, copiez une sauvegarde en dehors (vers Google Drive ou un
bucket externe au projet) avant la suppression. Pour une installation par défaut sans élément irremplaçable,
cela n'a aucune importance.

### Payer uniquement pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Si Gokapi se trouve dans votre propre projet (ou si plus de 30 jours se sont écoulés sur un projet géré par RAD), la méthode pour cesser
de payer consiste à supprimer le déploiement et à le redéployer ultérieurement lorsque vous en avez à nouveau besoin.

Un redéploiement coûte à nouveau les frais de module (les builds sont inclus) : 75 crédits (7,50 US$)
dans votre propre projet, ou **67,5 crédits** sur un projet géré par RAD.

La suppression ne permet de faire des économies que si Gokapi devait autrement rester inutilisé assez longtemps pour compenser ce coût de redéploiement
par rapport à son propre coût d'exécution : soit environ **6 jours ou plus** d'inactivité dans votre propre projet (par rapport à sa
facture Google Cloud d'environ 42,08 US$/mois), soit environ **2 jours ou plus** d'inactivité dans un projet géré par RAD
(par rapport à ses ~75 crédits/jour).

Conservez d'abord les données : les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, copiez donc
la dernière sauvegarde avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements managés (Managed Environments) {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur anime une session pour une classe. Chaque participant obtient l'application dans son
  propre projet Google Cloud pendant une durée allant de 15 minutes à 24 heures, dans le cadre d'un quota fixé par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur
  finance chaque place, soit chaque participant paie pour son propre compte. Tout est supprimé à la fin de la session et les
  crédits non utilisés sont reversés au formateur.
- **Environnements managés (Managed Environments), pour les cabinets de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il
  alimente, et règle ses comptes directement avec le client. Si le portefeuille s'épuise, la facturation s'interrompt et les données sont conservées, de sorte que
  personne ne reçoit de frais inattendus. À la fin, le partenaire remet le projet et les déploiements
  deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 devises, notamment XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement
  bancaire ou mobile money.

**Sources (8 octobre 2026) :** Tarifs de l'API Google Cloud Billing Catalog ; radmodules.dev/pricing pour les frais propres de RAD et les estimations de crédits journaliers ; [documentation Google sur la suppression et la restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de mise en pause et de restauration.

## 1. Vue d'ensemble {#1-overview}

Gokapi s'exécute sous forme d'une unique charge de travail binaire Go sans base de données externe. Le
déploiement assemble un ensemble restreint et ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Un pod StatefulSet à conteneur unique sur le port `53842`, `1000m` CPU / `1Gi` mémoire par défaut |
| Base de données / métadonnées | **Aucune (SQLite interne)** | Pas de Cloud SQL — Gokapi écrit sa propre base de données SQLite sous `GOKAPI_CONFIG_DIR` ; `database_type` est figé à `NONE` |
| Persistance des fichiers | PVC de blocs GKE (StatefulSet) | La base de données SQLite et les fichiers chargés résident tous deux sous `/data`, sur une réclamation de volume persistant (Persistent Volume Claim) par pod par défaut |
| Stockage d'objets | Cloud Storage (conditionnel) | Un bucket `storage` est toujours déclaré, mais uniquement monté (via GCS FUSE) lorsque le PVC StatefulSet est désactivé |
| Secrets | Secret Manager | Mot de passe généré du premier administrateur `admin`, et clé API opérateur **facultative** (`GOKAPI_API_KEY`) |
| Ingress | Kubernetes Gateway API | `enable_custom_domain = true` par défaut, de sorte qu'un point de terminaison Gateway public (et une IP statique réservée) est provisionné d'office |

**Valeurs par défaut judicieuses bonnes à connaître dès le départ :**

- **Pas de Cloud SQL, jamais.** `database_type` est strictement figé à `NONE` par
  `Gokapi_Common` — toutes les variables de base de données génériques (`db_name`, `db_user`,
  `application_database_name`, etc.) sont transmises au socle uniquement pour
  des raisons de compatibilité par mise en miroir des variables et n'ont aucun effet.
- **SQLite et les fichiers chargés résident par défaut sur un véritable PVC de blocs, et non sur GCS FUSE.**
  `stateful_pvc_enabled = true` par défaut, ce qui résout également automatiquement
  `workload_type` à `StatefulSet` (pas besoin de définir les deux). Un PVC
  20 Gio `standard-rwo` (SSD) est monté sur `/data` ; `GOKAPI_CONFIG_DIR=/data/config` (la configuration ainsi que
  la base de données SQLite) et `GOKAPI_DATA_DIR=/data/data` (les fichiers chargés) résident tous deux
  sous ce point de montage, de sorte qu'ils survivent aux redémarrages/redéploiements de pods. C'est important car
  SQLite n'est pas sûr sur gcsfuse — le module évite explicitement cette combinaison en
  désactivant le volume GCS dès que le PVC est activé (voir ci-dessous).
- **Le bucket GCS `storage` est toujours créé par défaut même s'il n'est pas
  monté.** `Gokapi_Common` déclare toujours un bucket suffixé par `storage`, et
  `create_cloud_storage = true` le provisionne par défaut — mais avec le
  PVC StatefulSet par défaut en place, `enable_gcs_storage_volume` est automatiquement défini sur
  `false` pour éviter un double montage sur `/data`, de sorte que le bucket reste inutilisé à moins que vous
  ne désactiviez `stateful_pvc_enabled`.
- **Réplica unique par conception.** `min_instance_count = 1`, `max_instance_count = 1`.
  La base de données SQLite de Gokapi gère un seul écriture à la fois ; il n'y a pas de mode distribué/en cluster,
  ne pas dépasser 1 réplica.
- **L'administrateur existe avant que le site ne soit accessible.** Un nouveau site démarre avec
  l'administrateur `admin` et un mot de passe généré dans Secret Manager (sortie
  `admin_password_secret`), de sorte qu'aucun visiteur ne peut le revendiquer. Un site configuré
  auparavant conserve ses comptes, mots de passe et paramètres ; pour lui, ce secret n'est pas utilisé.
- **Clé API opérateur facultative.** `enable_api_key` (par défaut `false`) génère un
  jeton aléatoire de 32 caractères, le stocke dans Secret Manager et l'injecte sous la forme
  de `GOKAPI_API_KEY` via un Secret Kubernetes natif (`explicit_secret_values`) plutôt
  que via le chemin Secret Manager → SecretSync. Il s'agit uniquement d'un jeton de commodité —
  les clés API de chargement/téléchargement propres à Gokapi sont normalement générées depuis l'interface d'administration.
- **Redis est désactivé de force.** La variante code en dur `enable_redis = false` sur
  le socle indépendamment de la valeur de la variable `enable_redis` — Gokapi n'a
  aucune utilité pour Redis.
- **Un point de terminaison public est provisionné d'office.** Contrairement à de nombreux modules d'application,
  `enable_custom_domain` prend par défaut la valeur `true` et `reserve_static_ip` prend par défaut la valeur
  `true`, et le Service derrière la Gateway est `ClusterIP`. Cela procure à Gokapi un
  point de terminaison Gateway public fonctionnel par défaut — ce qui est approprié pour une application dont le but exclusif
  est de générer des liens de téléchargement partagables. Voir [App_GKE](App_GKE.md) pour le
  mécanisme de nom d'hôte par défaut `<reserved-ip>.nip.io`.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont signalés dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Gokapi {#a-gke-autopilot--the-gokapi-workload}

Gokapi s'exécute par défaut sous forme de **StatefulSet** à pod unique (identité de pod stable,
politique de redémarrage `OrderedReady` et PVC par pod). Autopilot facture le processeur et
la mémoire réellement demandés par le pod.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Gokapi pour les pods,
  les révisions et les événements.
- **CLI :**
  ```bash
  kubectl get pods,svc,statefulset -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" -l app=<application-name>
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail StatefulSet par rapport
à Deployment sont gérés.

### B. Stockage persistant — le PVC de blocs (et le bucket GCS inutilisé) {#b-persistent-storage--the-block-pvc-and-the-unused-gcs-bucket}

La base de données de métadonnées SQLite et chaque fichier chargé résident sous `/data` sur un
PVC de blocs par pod (`stateful_pvc_enabled = true`, `20Gi`, `standard-rwo`/SSD par
défaut). Un bucket Cloud Storage `storage` est également déclaré et — à moins que vous ne désactiviez
le PVC — provisionné mais jamais monté.

- **Console :** Kubernetes Engine → Storage (Stockage) pour le PVC ; Cloud Storage → Buckets pour
  le bucket (probablement inutilisé).
- **CLI :**
  ```bash
  kubectl get pvc -n "$NAMESPACE"
  gcloud storage buckets list --project "$PROJECT" --filter="name~storage"
  ```

Consultez [App_GKE](App_GKE.md) pour les mécanismes StatefulSet/PVC (Groupe 7) et la considération de quota
SSD `SSD_TOTAL_GB` sur les projets soumis à des restrictions de quota.

### C. Secret Manager {#c-secret-manager}

Le mot de passe généré de l'administrateur `admin` est stocké sous le nom de
`secret-<prefix>-<app>-admin-password` ; la sortie `admin_password_secret` nomme le
secret. Il n'est lu que tant que le site n'a pas d'administrateur : un mot de passe modifié ultérieurement dans
Gokapi n'est pas réécrit, et modifier le secret ne modifie pas Gokapi.

Le jeton de commodité opérateur optionnel `GOKAPI_API_KEY` est contrôlé par `enable_api_key`
(par défaut `false`).

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~gokapi"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour le modèle d'injection Secret Store CSI / secret natif
et la rotation.

### D. Mise en réseau et ingress {#d-networking--ingress}

`enable_custom_domain = true` et `reserve_static_ip = true` sont tous deux activés par défaut, de sorte
qu'une ressource Kubernetes Gateway API avec une IP externe statique réservée est
provisionnée automatiquement, et le Kubernetes `Service` sous-jacent est
`ClusterIP`.

- **Console :** Network services (Services réseau) → Load balancing (Équilibrage de charge) ; VPC network (Réseau VPC) → IP addresses (Adresses IP).
- **CLI :**
  ```bash
  kubectl get svc,gateway,httproute -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour le nom d'hôte par défaut `<reserved-ip>.nip.io`, les domaines personnalisés,
Cloud CDN et les détails des adresses IP statiques.

### E. Cloud Logging et Monitoring {#e-cloud-logging--monitoring}

La sortie standard/d'erreur (stdout/stderr) du pod est acheminée vers Cloud Logging ; les métriques GKE vont vers Cloud Monitoring.
Des tests de disponibilité (uptime checks) et des politiques d'alerte facultatifs sont disponibles (`uptime_check_config` est
désactivé par défaut).

- **Console :** Logging → Logs Explorer ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Gokapi {#3-gokapi-application-behaviour}

- **Aucun job d'initialisation ne s'exécute par défaut.** `Gokapi_Common` ne fournit aucun
  point d'entrée `initialization_jobs` par défaut — Gokapi gère son propre stockage et n'a besoin d'aucune
  base de données pour s'amorcer. Seuls les jobs fournis par l'utilisateur (pour le chargement de données personnalisées ou
  la migration) apparaîtront sous Kubernetes Jobs.
- **La configuration (setup) est effectuée par le conteneur.** Sur un nouveau site, le point d'entrée termine la propre configuration de
  Gokapi avant que le site ne soit accessible : stockage local, absence de chiffrement, un administrateur
  `admin`. Connectez-vous sur `/admin` avec le mot de passe provenant du secret nommé par la sortie
  `admin_password_secret`, puis modifiez-le. L'assistant de configuration (setup wizard) n'est pas nécessaire. Si le conteneur
  ne parvient pas à déterminer si le site possède un administrateur, il s'arrête et redémarre au lieu
  d'ouvrir le site.
- **Où les données persistent physiquement.** Avec le composant `stateful_pvc_enabled =
  true` par défaut, à la fois `GOKAPI_CONFIG_DIR=/data/config` (la base de données de métadonnées SQLite et la
  configuration de l'application) et `GOKAPI_DATA_DIR=/data/data` (les fichiers chargés) résident sur le même
  PVC de blocs par pod monté sur `/data`. Si vous définissez à la place
  `stateful_pvc_enabled = false`, le module réactive automatiquement le montage GCS FUSE
  du bucket `storage` au même chemin — ce qui est acceptable pour un usage léger, mais
  génère une latence plus élevée pour les charges de travail intensives en SQLite que le PVC de blocs.
- **Mono-écrivain, pod unique.** `min_instance_count = 1` / `max_instance_count =
  1` par défaut. La base de données SQLite de Gokapi ne gère aucun scénario de clustering ou de réplication,
  ne relevez donc pas `max_instance_count` au-dessus de 1.
- **Les sondes de santé ciblent la racine publique, sans authentification requise.** Tant la sonde de démarrage (startup probe)
  que la sonde de vivacité (liveness probe) sont des **HTTP GET `/`** (la racine publique de Gokapi, 200,
  non authentifiée) — démarrage : `initial_delay=15s, timeout=5s, period=10s,
  failure_threshold=55` ; vivacité : `initial_delay=30s, timeout=5s, period=30s,
  failure_threshold=3`.
- **Le port du conteneur est figé à `53842`.** Il s'agit du port natif de Gokapi, câblé via
  `GOKAPI_PORT=53842` et le paramètre `container_port` du module ; il n'est pas configurable
  par le biais de la variable générique `container_port` (laquelle est documentée comme n'ayant aucun
  effet sur ce module).
- **Vérifiez le pod déployé et son état persistant :**
  ```bash
  kubectl get pods,pvc -n "$NAMESPACE"
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- ls -la /data/config /data/data
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=50
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement de la même manière qu'elles apparaissent sur la plateforme de déploiement. Seuls les
paramètres spécifiques ou notables pour Gokapi sont répertoriés ; toutes les autres entrées sont héritées de
[App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `gokapi` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Balise d'image `f0rc3/gokapi` utilisée comme base de build personnalisé ; `latest` est épinglé à une balise saine connue (`v2.2.4`) au moment du build via l'argument de build `GOKAPI_VERSION` spécifique à l'application. `latest` construit la v2.2.4. Un site possédant des données de la v1.9.6 est converti lors de son premier démarrage avec la version 2 ; l'ancienne base de données et `config.json` restent dans `/data/config/before-version-2`. Ne revenez pas à la version 1 avec les données converties. |
| `enable_api_key` | `false` | Génère une clé API aléatoire dans Secret Manager et l'injecte en tant que `GOKAPI_API_KEY`, un jeton de commodité opérateur uniquement. |

### Groupe 4 — Exécution et dimensionnement {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `cpu_limit` | `1000m` | Limite de processeur (CPU) pour le conteneur Gokapi. |
| `memory_limit` | `1Gi` | Limite de mémoire ; Gokapi est un binaire Go léger et nécessite peu de mémoire. |
| `min_instance_count` | `1` | Maintenu à 1 pour éviter les démarrages à froid (cold starts). |
| `max_instance_count` | `1` | À maintenir à 1 — la base de données SQLite de Gokapi gère un seul écriture à la fois sans mode distribué. |
| `container_port` | `53842` | Non transmis au socle ; le port de Gokapi est figé à `53842` via `Gokapi_Common`. |
| `enable_cloudsql_volume` | `false` | Doit rester `false` — Gokapi ne possède pas de base de données Cloud SQL. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Accessible de l'extérieur par défaut. Définissez `ClusterIP` pour rendre le Service interne uniquement et acheminer le point d'entrée public via la Gateway du Groupe 19 (`enable_custom_domain`, ci-dessous). |
| `workload_type` | `null` → `StatefulSet` | Se résout automatiquement en `StatefulSet` parce que `stateful_pvc_enabled = true` par défaut. |
| `session_affinity` | `None` | L'affinité de session (stickiness) perd largement de son sens avec un réplica unique. |

### Groupe 7 — StatefulSet / PVC {#group-7--statefulset--pvc}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | Provisionne un PVC de blocs par pod pour la base de données SQLite + les chargements ; fortement recommandé par rapport à GCS FUSE pour Gokapi. |
| `stateful_pvc_size` | `20Gi` | Dimensionnez pour contenir la base de données SQLite ainsi que l'ensemble des fichiers chargés. |
| `stateful_pvc_mount_path` | `/data` | À la fois `GOKAPI_CONFIG_DIR` (`/data/config`) et `GOKAPI_DATA_DIR` (`/data/data`) résident sous ce point de montage. |
| `stateful_pvc_storage_class` | `standard-rwo` | Disque persistant équilibré (SSD) par défaut sur GKE Autopilot ; consomme le quota `SSD_TOTAL_GB`. |
| `stateful_fs_group` | `3000` | Correspond à l'UID 1000 / GID 2000 de Gokapi afin que le PVC soit accessible en écriture par le groupe. |

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | Désactivé par défaut — Gokapi assure sa persistance via le PVC StatefulSet, et non via un partage NFS. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Figé — Gokapi ne possède pas de base de données SQL ; toutes les autres variables de base de données de ce groupe sont transmises uniquement pour des raisons de compatibilité par mise en miroir des variables et n'ont aucun effet. |

### Groupe 19 — Domaine personnalisé, IP statique et mise en réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Activé par défaut (ce qui est inhabituel parmi les modules d'application) de sorte qu'un point de terminaison Gateway public existe d'office, ce qui correspond à l'objectif de Gokapi qui est de générer des liens partagables. |
| `reserve_static_ip` | `true` | IP externe stable lors des redéploiements, alimentant le nom d'hôte par défaut `<ip>.nip.io`. |
| `application_domains` | `[]` | Noms d'hôtes personnalisés + certificat géré ; s'ajoutent au point de terminaison Gateway par défaut. |

Toutes les autres entrées suivent le comportement standard de [App_GKE](App_GKE.md).

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de
localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du Service Kubernetes. |
| `namespace` | Espace de noms (namespace) dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Table de correspondances des ClusterIPs pour les services spécifiques à l'environnement (stage). |
| `service_external_ip` | Adresse IP externe du LoadBalancer (lorsqu'une adresse IP statique est réservée). |
| `service_url` | URL pour accéder à Gokapi. |
| `gokapi_api_key_secret_id` | ID du secret Secret Manager pour la clé API opérateur facultative ; vide lorsque `enable_api_key` vaut `false`. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du premier administrateur (`admin`). |
| `storage_buckets` | Buckets Cloud Storage créés (le bucket `storage`, monté uniquement si le PVC StatefulSet est désactivé). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut et canaux de surveillance (monitoring). |
| `initialization_jobs` | Noms de tous les jobs d'initialisation fournis par l'utilisateur (aucun par défaut). |
| `statefulset_name` | Nom du StatefulSet. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails de la CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut de VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit (audit logging) et statut CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation au moment du plan héritée.** Ce module transmet sa configuration au moteur de socle [App_GKE](App_GKE.md), lequel valide les valeurs *ainsi que les combinaisons* au moment du plan — un paramètre `StatefulSet` forcé en même temps qu'un paramètre sans état, IAP sans identités autorisées, `quota_memory_*` fourni sous forme d'entiers bruts, `container_port`/`backup_retention_days` hors limites. Une configuration non valide fait échouer le **plan** en affichant une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | Critique | Le désactiver entraîne un repli sur un montage GCS FUSE pour la base de données SQLite — les sémantiques d'écriture de gcsfuse ne sont pas sûres pour SQLite et risquent de corrompre les métadonnées en cas d'utilisation réelle. |
| `stateful_pvc_mount_path` | `/data` (laisser par défaut) | Critique | À la fois `GOKAPI_CONFIG_DIR` et `GOKAPI_DATA_DIR` sont calculés par rapport à ce chemin ; le modifier sans ajuster les surcharges `environment_variables` rend orphelines la base de données SQLite existante et les fichiers chargés. |
| `max_instance_count` | `1` | Critique | La base de données SQLite de Gokapi gère un seul écriture à la fois sans clustering ; exécuter plus d'un réplica (>1) risque de corrompre la base de données et de provoquer des chargements incohérents. |
| Premier administrateur | Se connecter en tant que `admin` et modifier le mot de passe généré | Moyen | Le mot de passe reste lisible dans Secret Manager pour toute personne ayant accès aux secrets du projet tant qu'il n'a pas été modifié dans l'interface utilisateur. |
| `stateful_pvc_storage_class` | `standard-rwo` (SSD) | Moyen | Correct pour un usage typique ; sur un projet soumis à des restrictions de quota (par exemple un quota `SSD_TOTAL_GB` restreint), remplacez par le HDD `rad-hdd-rwo` conformément à [App_GKE](App_GKE.md) si le quota est rare — le profil d'E/S de Gokapi ne requiert pas des IOPS de niveau SSD. |
| `create_cloud_storage` | `true` (par défaut) avec `stateful_pvc_enabled = true` | Moyen | Crée un bucket GCS `storage` inutilisé qui n'est jamais monté tant que le PVC est actif — définissez `create_cloud_storage = false` pour éviter le bucket superflu, ou laissez-le si vous prévoyez de désactiver le PVC ultérieurement. |
| `enable_api_key` (secret généré automatiquement) | Laisser `false` à moins d'avoir besoin d'une clé préprovisionnée | Faible | Le jeton n'est qu'un élément de commodité ; les vraies clés API de chargement/téléchargement de Gokapi sont générées depuis l'interface d'administration indépendamment de ce paramètre. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Les entiers bruts sont traités comme des octets et bloquent la planification de tous les pods dans l'espace de noms. |
| `enable_custom_domain` / `reserve_static_ip` | `true` / `true` (par défaut) | Moyen | Les désactiver tous les deux laisse Gokapi accessible uniquement via l'élément interne `ClusterIP`, sans URL publique pour les liens de téléchargement qu'il génère — ce qui va à l'encontre de l'objectif de l'application pour le partage externe. |
| `enable_cloudsql_volume` | `false` | Faible | Le définir à `true` injecte un sidecar Cloud SQL Auth Proxy inutile ; Gokapi ne l'utilise jamais. |
| `enable_nfs` | `false` | Faible | Gokapi assure sa persistance par défaut via le PVC StatefulSet ; activer NFS ajoute une instance Filestore inutilisée à moins de désactiver délibérément le PVC et de souhaiter un stockage partagé à la place. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity,
autoscaling, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, sauvegardes et mise en miroir des images — voir **[App_GKE](App_GKE.md)**.
La configuration d'application spécifique à Gokapi partagée avec la variante Cloud Run est
décrite dans **[Gokapi_Common](Gokapi_Common.md)**.

## Guides associés {#related-guides}

- [Lab pratique : Gokapi sur GKE Autopilot](../labs/Gokapi_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Gokapi sur Google Cloud Run](Gokapi_CloudRun.md) — la même application sur Cloud Run, pour les cas où vous avez besoin de l'autre cible de déploiement.
- [Gokapi Common — Configuration d'application partagée](Gokapi_Common.md) — la configuration partagée par les deux cibles de déploiement.
