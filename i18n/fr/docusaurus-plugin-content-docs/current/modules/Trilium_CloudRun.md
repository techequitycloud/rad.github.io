---
title: "Trilium sur Google Cloud Run"
description: "Référence de configuration pour le déploiement de Trilium sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Trilium_CloudRun.md @ cd6b5825 sha256:fdc967a15ea2 -->

# Trilium sur Google Cloud Run {#trilium-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Trilium_CloudRun.png" alt="Trilium on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Trilium Notes (le fork **TriliumNext** activement maintenu — pas le projet archivé
`zadam/trilium`) est une application de prise de notes hiérarchique, auto-hébergée et open source
avec une base de données SQLite embarquée. Ce module déploie Trilium sur
**Cloud Run v2** sur la base [App_CloudRun](App_CloudRun.md), qui
provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Trilium et sur la manière de les explorer et de les
exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes
communs à chaque application Cloud Run — identité de service, ingress et équilibrage de charge,
mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization,
VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au
[guide de la fondation App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Trilium sur RAD, et comparaison {#what-trilium-costs-on-rad-and-how-that-compares}

**L'exécution de Trilium sur Cloud Run dans votre propre projet Google Cloud coûte environ 32,57 US$/mois en frais Google Cloud**, en plus d'un frais de module RAD unique de 40 crédits (4 US$) facturé une fois au moment du déploiement. Trilium conserve tout son état dans une base de données SQLite embarquée sur un volume NFS partagé, il n'a donc pas besoin de base de données gérée séparée — son coût d'exécution est proche du plancher de ce que coûte tout déploiement Cloud Run avec stockage persistant. Dans un projet géré par RAD, les frais de module tombent à 36 crédits (10 % de moins) — voir [Mettez-le en pause gratuitement](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous — ou voir le [guide GKE](Trilium_GKE.md) si vous préférez l'exécuter sur Kubernetes.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module (unique) | 40 crédits | 36 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés au temps de build à la minute | Identique |
| Coût d'exécution Google Cloud | 32,57 US$/mois, facturé par Google au prix catalogue | ~23 crédits/jour (environ 690/mois, 69 US$ au prix de la recharge), mesuré au prix catalogue plus la marge de RAD |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 US$ pour une recharge unique, et moins avec un plan mensuel.

**Coût d'exécution par défaut dans votre propre projet**

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1x vCPU / 1 GiB (à chaud) | 13,14 US$ |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 US$ |
| Cloud NAT et réseau | 5 US$ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 US$ |
| **Total** | **32,57 US$** |


### Comparaison {#how-it-compares}

- Trilium (le fork TriliumNext) n'a pas de version cloud hébergée officielle — il est distribué uniquement en tant que logiciel auto-hébergé, il n'y a donc pas de plan SaaS de fournisseur à comparer.
- Une comparaison auto-gérée, dimensionnée à la valeur par défaut de Trilium de 1 vCPU / 1 GiB : un Hetzner CPX11 ou DigitalOcean 1 vCPU/2GB Droplet coûte environ 6-12 $/mois, moins cher en termes de trésorerie que les deux options RAD ici — plus votre propre temps pour les sauvegardes, la mise à jour du système d'exploitation et le renouvellement TLS, que le Secret Manager géré par RAD et la surveillance couvrent pour vous.
- Parce que Trilium n'a pas besoin de base de données gérée, l'écart entre RAD et un VPS nu est principalement le volume NFS, le réseau et la possibilité de le mettre en pause gratuitement dans un projet géré par RAD (voir ci-dessous) — pas l'administration de la base de données.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

C'est l'avantage principal d'un projet géré par RAD, et il ne coûte rien pendant la pause.
La suppression d'un projet géré par RAD délie d'abord sa facturation, puis demande à Google de supprimer le
projet purement et simplement — la suppression logique récupérable de 30 jours de Google. Contrairement à la suppression d'un module,
cela ne démantèle **pas** Cloud SQL, aucune VM, ou la ressource de calcul une par une : l'ensemble
du projet s'arrête simplement, et rien n'est facturé pendant qu'il attend, car la facturation est déjà
déliée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, dans les 30 jours et uniquement par le propriétaire du projet, demande à Google de récupérer le
projet et de rattacher son compte de facturation, puis vous demande d'exécuter une mise à jour sur chaque déploiement pour
confirmer que tout est revenu. Comme rien n'a été détruit individuellement, cette mise à jour trouve
les mêmes ressources déjà présentes — c'est une vérification, pas une reconstruction, et une mise à jour ne facture
jamais les frais de module à nouveau. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), donc une restauration ne coûte normalement aucun crédit.

Ce qu'il faut : vous devez être propriétaire du projet (pas un projet pour lequel RAD gère uniquement la facturation), vous devez
le restaurer vous-même dans les 30 jours — après cela, Google le supprime définitivement — et la restauration est
admise comme la création d'un nouveau projet, donc votre solde de crédits achetés doit toujours
dépasser le seuil du palier (100 crédits pour le palier sandbox que la plupart des utilisations d'étude/démo conviennent). Google indique que la plupart des services sont entièrement fonctionnels dans les 36 heures suivant une restauration.

Une limite réelle : les sauvegardes nocturnes sont écrites dans un seau (bucket) à l'intérieur du projet, et ce seau ne conserve les objets supprimés que pendant 7 jours (suppression réversible Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Trilium et que vous souhaitez conserver ce travail, copiez une sauvegarde en dehors (vers Google Drive ou un bucket extérieur au projet) avant la suppression. Pour une installation par défaut ne contenant rien d'inestimable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois que 30 jours se sont écoulés sur un projet géré par RAD, il n'y a pas de pause gratuite —
la suppression supprime les ressources définitivement, et ramener Trilium signifie le redéployer à partir de
zéro. Cela coûte environ 43-46 crédits dans votre propre projet, ou environ
39-42 crédits dans un projet géré par RAD.

La suppression ne permet d'économiser de l'argent que si Trilium reste inutilisé assez longtemps pour compenser ce
coût de redéploiement par rapport à son propre coût d'exécution — environ 4 jours ou plus dans votre propre projet
(environ 1,09 US$ par jour), ou environ 2 jours ou plus dans un projet géré par RAD
(23 crédits par jour).

Conservez d'abord les données : les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui,
donc copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

Sessions de lab, pour la formation : un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.

Environnements gérés, pour les sociétés de conseil : un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les frais propres à RAD et les estimations de crédits quotidiens ; [documentation de Google sur la suppression/restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les affirmations de pause/restauration.

## 1. Vue d'ensemble {#1-overview}

Trilium s'exécute comme un seul conteneur Node.js/Express sur Cloud Run v2. Le déploiement
relie un ensemble délibérément restreint de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Service Node.js, 1 vCPU / 1 GiB par défaut, autoscaling sans serveur — mais voir les notes de mise à l'échelle ci-dessous |
| Base de données | Aucune (SQLite embarquée) | L'intégralité du stockage de documents de Trilium est un seul fichier SQLite, `document.db`, sur le volume persistant |
| Répertoire de données | Cloud Filestore (NFS) | `/home/node/trilium-data` est sur le volume NFS partagé par défaut ; un bucket GCS FUSE y est monté uniquement si NFS est désactivé |
| Secrets | Secret Manager | Un seul secret : le mot de passe Trilium généré (sortie `admin_password_secret`) |
| Ingress | URL Cloud Run | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Pas de moteur de base de données à gérer.** `database_type = "NONE"` — il n'y a pas d'instance Cloud SQL,
  pas de chaîne de connexion, et rien à sauvegarder séparément du bucket de données.
- **Instance unique uniquement.** `min_instance_count = max_instance_count = 1`. La base de données SQLite embarquée de Trilium
  ne prend pas en charge l'écriture multi-utilisateurs — l'exécution de plusieurs instances
  risque de corrompre la base de données en raison d'écritures concurrentes.
- **Le mot de passe est généré.** Le module génère un mot de passe et le conserve dans Secret Manager (sortie `admin_password_secret`). Sur un nouveau site, il est défini avant que le site ne soit accessible. Connectez-vous avec, puis modifiez-le dans Trilium sous Options → Password.
- **La sonde de santé est `/api/health-check`, et non `/`.** Le chemin racine (`/`) renvoie une redirection 302 vers l'écran de connexion. Seul `/api/health-check` renvoie un code `200 {"status":"ok"}` sans authentification — confirmé en direct par des tests de conteneur local.
- **Le répertoire de données est tout.** `/home/node/trilium-data` contient la base de données SQLite,
  toutes les pièces jointes, l'historique des révisions et les paramètres. La perte de ce volume
  entraîne la perte de tout. Il se trouve sur le volume NFS par défaut (`enable_nfs = true`,
  `nfs_mount_path = /home/node/trilium-data`). Gardez-le là : Trilium exécute SQLite en mode WAL,
  qui nécessite un verrouillage de mémoire partagée que GCS FUSE ne peut pas fournir, donc sur GCS FUSE
  les écritures récentes sont silencieusement perdues lorsque le conteneur est remplacé.
- **`mount_options` défini `uid=1000,gid=1000`** sur le fallback GCS FUSE. Le conteneur de Trilium
  s'exécute en tant qu'utilisateur `node` ; sans options de montage correspondantes, GCS FUSE monte
  le répertoire en tant que root et l'application ne démarre pas.
- **Un seul conteneur utilise les données à la fois.** L'application conserve ses données dans un fichier que deux conteneurs ne doivent pas utiliser simultanément. Un petit conteneur supplémentaire (`rad-one-owner`) s'en charge. Lors d'une mise à jour, le nouveau conteneur attend que l'ancien se soit arrêté, de sorte que le site est injoignable pendant un court instant (environ 20 à 45 secondes dans les applications mesurées). Au plus un conteneur s'exécute, également avec une valeur `max_instance_count` plus élevée. Si une mise à jour échoue, l'ancienne version continue de tourner ou récupère les données. La **première** mise à jour d'un site antérieur à cette modification est plus longue : environ 7 minutes, le site étant injoignable pendant environ 2 minutes, en deux parties. Ne définissez pas manuellement le dimensionnement à plus d'un conteneur, ne divisez pas les visiteurs entre deux versions et ne revenez pas à une version dépourvue du conteneur supplémentaire. Avec `min_instance_count = 0`, le site peut prendre jusqu'à environ 4 minutes pour répondre après une sortie de veille, environ une fois sur trois ; consultez le guide App_CloudRun.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de services et de ressources sont
signalés dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Trilium {#a-cloud-run--the-trilium-service}

Trilium s'exécute comme un seul service Cloud Run v2. Comme il doit rester à une seule
instance, il n'y a pas d'autoscaling significatif à observer — le signal intéressant est
la santé de la révision et le comportement au démarrage à froid.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement
d'exécution et la répartition du trafic.

### B. Le répertoire de données Trilium {#b-the-trilium-data-directory}

L'état complet de l'application (base de données SQLite `document.db`, pièces jointes, historique des révisions,
paramètres) se trouve dans `/home/node/trilium-data`, qui est le chemin de montage NFS par défaut.
Un bucket Cloud Storage dédié est également provisionné ; il est monté à ce chemin via
GCS FUSE uniquement lorsque `enable_nfs = false` ou `nfs_mount_path` pointe ailleurs, de sorte que le
répertoire a toujours un seul propriétaire. Évitez ce repli — GCS FUSE ne peut pas contenir une
base de données SQLite en mode WAL en toute sécurité.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<data-bucket>/          # bucket name is in the Outputs
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les options de montage GCS Fuse et CMEK.

### C. Réseau et ingress {#c-networking--ingress}

Le service est accessible par son URL `run.app` par défaut. Un équilibreur de charge HTTPS externe
avec un domaine personnalisé, Cloud CDN et Cloud Armor peut être superposé.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  ```

Voir [App_CloudRun](App_CloudRun.md).

### D. Cloud Logging et Monitoring {#d-cloud-logging--monitoring}

Les journaux de conteneur sont acheminés vers Cloud Logging ; les métriques Cloud Run sont acheminées vers Cloud Monitoring,
avec des tests de disponibilité et des politiques d'alerte optionnels.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Trilium {#3-trilium-application-behaviour}

- **Pas de job de configuration de base de données au premier déploiement.** Au premier démarrage d'un nouveau site, le script de démarrage du conteneur crée le document Trilium — il n'y a pas de job `db-init` géré par Terraform à inspecter.
- **Le mot de passe est défini au premier démarrage.** Trilium possède un seul utilisateur et aucun nom d'utilisateur. Sur un nouveau site, le script de démarrage configure le mot de passe généré sur l'adresse interne du conteneur, avant que le site ne soit accessible. Un site qui possède déjà un mot de passe n'est jamais modifié. Un site dont le document ne peut pas être lu ne démarre pas, et le site ne démarre pas sans mot de passe.
- **Chemin de santé.** Les sondes de démarrage (startup) et de vivacité ciblent `/api/health-check`, qui renvoie `200 {"status":"ok"}` une fois que le serveur HTTP est à l'écoute. Sur un nouveau site, cela intervient après la définition du mot de passe.
- **Contrainte d'écriture unique.** Ne jamais augmenter `max_instance_count` au-dessus de `1` — la
  base de données SQLite embarquée n'est pas sûre pour les écritures concurrentes de plusieurs
  instances.
- **Inspecter la révision en cours d'exécution :**
  ```bash
  gcloud run services describe <service-name> \
    --region "$REGION" --project "$PROJECT" \
    --format='value(status.url)'
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls
les paramètres spécifiques ou notables pour Trilium sont listés ; toute autre entrée est
héritée de [App_CloudRun](App_CloudRun.md) avec son comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | Adresses e-mail autorisées à accéder au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Libellés appliqués à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `trilium` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_display_name` | `Trilium Notes` | Nom lisible par l'homme affiché dans la console. |
| `application_version` | `latest` | Tag de version de l'image Docker ; mappé en interne sur un ARG de build épinglé (`TRILIUM_VERSION`), non transmis en tant que `latest` au Dockerfile. `latest` build v0.108.1. Une mise à jour modifie le document de façon définitive : ne revenez en arrière qu'à l'aide d'une sauvegarde. Mettez à jour les applications de bureau et mobiles qui se synchronisent avec le site vers la même version. |
| `enable_password` | `false` | Réservé pour assurer la parité avec les autres modules d'éditeur mono-utilisateur. **Aucun effet** — le module génère toujours le mot de passe et le définit avant qu'un nouveau site ne soit public. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définir `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `1000m` | CPU par instance. |
| `memory_limit` | `1Gi` | Mémoire par instance ; Trilium est léger, n'augmentez que pour de très grandes collections de notes. |
| `min_instance_count` / `max_instance_count` | `1` / `1` | **Maintenez les deux à 1** — pas de support multi-écriture sur la base de données SQLite embarquée. |
| `cpu_always_allocated` | `false` | Conserver le CPU entre les requêtes (facturation basée sur l'instance). Nécessaire pour les tâches que l'application effectue sans requête : planificateurs, workers de file d'attente, jobs temporisés. Valeur par défaut `false` : CPU uniquement pendant le traitement d'une requête, ce qui coûte moins cher. |
| `container_port` | `8080` | Port HTTP par défaut de Trilium. |
| `execution_environment` | `gen2` | Gen2 requis pour les montages NFS et GCS Fuse. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image Trilium dans Artifact Registry. |

### Groupe 5 — Contrôle d'accès et d'ingress {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Public par défaut ; restreindre à `internal` pour un déploiement privé. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Acheminer uniquement le trafic RFC 1918 via VPC. |
| `enable_iap` | `false` | Exiger la connexion Google devant Trilium. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Créer le bucket de données Trilium. |
| `gcs_volumes` | `[]` | Volumes GCS Fuse supplémentaires au-delà du bucket de données auto-monté. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Non référencé — Trilium n'a pas de base de données SQL (SQLite embarquée uniquement). |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/api/health-check`, délai de 15s | Sonde de démarrage. |
| `liveness_probe` | HTTP `/api/health-check`, délai de 30s | Sonde de vivacité. |
| `uptime_check_config` | désactivé | Test de disponibilité Cloud Monitoring optionnel sur `/api/health-check`. |

---

## 5. Sorties {#5-outputs}

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `trilium_url` | URL `run.app` par défaut du service. |
| `service_location` | Région dans laquelle le service s'exécute. |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `admin_password_secret` | Secret Secret Manager qui contient le mot de passe Trilium généré. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `max_instance_count` | `1` | Critique | L'augmenter risque de corrompre la base de données SQLite embarquée par des écritures concurrentes — il n'y a pas de protection au niveau de la couche de requête contre cela. |
| `enable_nfs` / `nfs_mount_path` | `true` / `/home/node/trilium-data` (les valeurs par défaut) | Critique | Désactiver NFS ou déplacer le montage place `document.db` sur GCS FUSE, où les écritures WAL sont silencieusement perdues lors du remplacement du conteneur. |
| Bucket de données / `gcs_volumes` mount_options (fallback GCS FUSE uniquement) | `uid=1000,gid=1000` | Critique | Un uid/gid incorrect monte le répertoire de données en tant que root ; le processus Trilium non-root ne démarre pas avec une erreur de permission. |
| Mot de passe généré | Le modifier après la première connexion | Faible | Le mot de passe généré reste lisible dans Secret Manager pour toute personne pouvant lire les secrets du projet. Modifiez-le dans Trilium sous Options → Password ; le module ne le redéfinit plus jamais. |
| `startup_probe` / `liveness_probe` chemin | `/api/health-check` | Élevé | Pointer les sondes vers `/` entraîne une redirection 302, que la plupart des vérifications de santé HTTP traitent comme un échec, empêchant la révision de devenir prête. |
| `ingress_settings` | `internal` pour un usage privé | Medium | `all` (par défaut) rend la page de connexion accessible depuis l'internet public. |
| `memory_limit` | `1Gi` | Faible | Trilium est léger ; n'augmentez que pour de très grandes collections de notes/pièces jointes. |

---

Pour le comportement de la fondation référencé tout au long — identité de service, mise à l'échelle et
concurrence, ingress et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, sauvegardes et mise en miroir d'images — voir
**[App_CloudRun](App_CloudRun.md)**. La configuration d'application spécifique à Trilium
partagée avec la variante GKE est décrite dans **[Trilium_Common](Trilium_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Trilium sur Cloud Run](../labs/Trilium_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Trilium sur GKE Autopilot](Trilium_GKE.md) — la même application sur Kubernetes, pour quand vous avez besoin de l'autre cible de déploiement.
- [Trilium Common — Configuration d'application partagée](Trilium_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Memos sur Google Cloud Run](Memos_CloudRun.md), [Linkwarden sur Google Cloud Run](Linkwarden_CloudRun.md), [Wallabag sur Google Cloud Run](Wallabag_CloudRun.md), [FreshRSS sur Google Cloud Run](FreshRSS_CloudRun.md) dans la solution **Connaissances personnelles et lecture**.
