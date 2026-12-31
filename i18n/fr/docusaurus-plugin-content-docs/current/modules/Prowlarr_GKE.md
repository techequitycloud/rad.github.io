---
title: "Prowlarr on GKE Autopilot"
description: "Configuration reference for deploying Prowlarr on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/Prowlarr_GKE.md @ 2ea88681 sha256:ce0c287be986 -->

# Prowlarr on GKE Autopilot {#prowlarr-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Prowlarr_GKE.png" alt="Prowlarr on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Prowlarr is the central **indexer manager** for the *arr media-automation
suite — Sonarr, Radarr, Lidarr, and Readarr all point at Prowlarr instead of
configuring indexers separately in each app; Prowlarr syncs indexer
configuration out to every connected app's own API. It is written in .NET,
part of the same Servarr codebase lineage as Sonarr/Radarr, and GPL-3.0
licensed. This module deploys Prowlarr on **GKE Autopilot** on top of the
[App_GKE](App_GKE.md) foundation, which provisions and manages the shared
Google Cloud and Kubernetes infrastructure.

**This is the only platform variant of Prowlarr in this catalogue.** A
`Prowlarr_CloudRun` module was built, deployed, and diagnosed, then removed
entirely — see §3 for the full finding. There is no Cloud Run alternative to
fall back to; GKE is the only supported target.

This guide focuses on the cloud services Prowlarr uses and how to explore
and operate them from the Google Cloud Console and the command line. For the
mechanics common to every GKE application — Workload Identity, ingress,
autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service
Controls, backups, and the deployment lifecycle — refer to the
[App_GKE foundation guide](App_GKE.md) rather than repeating them here.

---

## What Prowlarr costs on RAD, and how that compares {#what-prowlarr-costs-on-rad-and-how-that-compares}

**Running Prowlarr in your own Google Cloud project costs about US$42.08/month in infrastructure, plus a one-time module fee of 40 RAD credits** (sized at 1 vCPU / 1 GiB on GKE Autopilot pods). RAD charges the module fee once, at deploy time — never again on Update — and builds are included in the price; Google Cloud usage itself is billed to your own billing account at Google's list price. On a **RAD-managed** project the same resources are metered hourly in credits at list price plus RAD's margin — about 75 credits/day — and the module fee is 10% lower, at 36 credits. See "Pause it for free" below for how a RAD-managed Prowlarr deployment can be stopped, at no running cost, until you need it again.

### What you pay on RAD {#what-you-pay-on-rad}

| Item | Own project | RAD-managed project |
|---|---|---|
| Module fee | 40 crédits (une fois) | 36 crédits (une fois) |
| Builds | Inclus dans le prix : aucun frais de build pour créer, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien à payer pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût d'exécution Google Cloud | Env. 42,08 $/mois, facturé sur votre propre compte de facturation au tarif public de Google | Env. 75 crédits/jour, facturés à l'heure au tarif public + la marge de RAD |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit leur montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | US$/mois (tarif public Google, us-central1) |
|---|---|
| Pod GKE Autopilot, 1x vCPU / 1 GiB | 36,08 |
| Cloud NAT et réseau | 5 |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 |
| Frais de gestion du cluster GKE\* | partagés entre toutes les apps GKE du projet ; 0 $ s'il s'agit de votre unique cluster, sinon env. 73 |
| **Total** | **42,08 $** |

\* Non inclus dans le total ci-dessus — ils sont partagés entre toutes les apps GKE s'exécutant dans le même projet, ils valent donc 0 $ s'il s'agit de votre unique cluster GKE.

### How it compares {#how-it-compares}

- Nous n'avons pas pu vérifier de prix SaaS commercial actuel et directement comparable pour ce projet open source exact ; la comparaison honnête est donc un serveur nu autogéré : Hetzner CPX22 (2 vCPU/4 Go, env. 24 $/mois), un Droplet DigitalOcean 2 vCPU/4 Go (env. 24 $/mois), ou un e2-standard-2 Compute Engine de GCP (2 vCPU/8 Go, env. 49 $/mois). L'empreinte de cette application (1 vCPU ou moins, 1 Go ou moins) est inférieure à toutes ces catégories, de sorte qu'une machine nue autogérée de taille équivalente coûterait moins cher que les chiffres ci-dessus — mais vous auriez toujours à gérer vous-même chaque correctif, sauvegarde et mise à jour de sécurité.
- RAD ne prétend **pas** battre un VPS nu sur le prix affiché — c'est rarement le cas. Ce que RAD ajoute pour un montant similaire ou proche en dollars est une base de données gérée, des identifiants stockés dans Secret Manager, la surveillance et une mise à jour en un clic, ce qu'aucun VPS nu ne vous offre gratuitement.
- Sur un VPS nu, c'est vous qui appliquez les correctifs de sécurité de l'OS et de la base de données, effectuez et testez les sauvegardes, et renouvelez les certificats ; le service Cloud SQL géré, Secret Manager et la surveillance de RAD gèrent ces trois aspects pour vous.

### Pause it for free: delete a RAD-managed project, restore it when you need it {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Il s'agit de l'option phare sur un projet **géré par RAD**, et elle est gratuite pendant la mise en pause. Supprimer un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet lui-même — ce qui correspond à la suppression logique récupérable de 30 jours propre à Google. Contrairement à la suppression d'un seul module, cela ne détruit pas un à un la base de données, les machines virtuelles ou les ressources de calcul : l'ensemble du projet s'arrête simplement et, la facturation étant déjà dissociée, aucun frais n'est appliqué pendant la période d'attente.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, sera utilisable après sa restauration ; il ne faut donc pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. En cas d'échec de la restauration ou si le projet restauré ne fonctionne pas, la solution de secours consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration — dans un délai de 30 jours, et uniquement par le propriétaire du projet — demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous invite à exécuter un apply (Update) sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucun élément n'a été individuellement détruit, cet apply retrouve les mêmes ressources déjà présentes : il s'agit d'une vérification et non d'un re-build, et une mise à jour (Update) ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit. Ce que cela nécessite : vous devez être propriétaire du projet (et non vous contenter de confier sa gestion de facturation à RAD), vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement — et la restauration est assimilée à la création d'un nouveau projet. Par conséquent, votre solde de crédits achetés doit toujours atteindre le seuil plancher du palier (100 crédits pour le palier bac à sable utilisé par la plupart des études et démos suffisent). Google indique que la plupart des services fonctionnent de nouveau pleinement dans les 36 heures suivant une restauration.

**Un vrai manque :** les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module). Ne comptez donc pas sur le bucket de sauvegarde une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé ce déploiement et souhaitez conserver ce travail, copiez une sauvegarde vers l'extérieur (sur Google Drive ou dans un bucket hors du projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Pay only while you use it, the other way: delete and redeploy {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

L'autre levier, pour un **propre projet** (ou un projet géré par RAD dont la fenêtre de restauration de 30 jours est dépassée), consiste à supprimer complètement Prowlarr et à le redéployer plus tard. Un redéploiement facture à nouveau les frais de module (les builds sont inclus) — soit **40 crédits** au total pour ce module.

La suppression ne permet de réaliser des économies que si Prowlarr devait autrement rester inutilisé assez longtemps pour amortir ce coût de redéploiement par rapport à son propre coût d'exécution — pour ce module, cela représente environ 4 jours ou plus d'inactivité, sur la base de son coût d'exécution propre d'environ 42,08 $/mois mentionné ci-dessus. La plus grande partie de ce coût d'exécution provient généralement de la base de données et de toute machine virtuelle de fichiers/cache partagée, et celles-ci ne s'arrêtent que lorsque plus rien dans le projet ne les utilise. Par conséquent, supprimer cette application seule n'économise que sa propre part de ressources de calcul si d'autres éléments partagent le projet.

**Conservez d'abord les données :** les sauvegardes nocturnes vont dans un bucket situé à l'intérieur du déploiement et sont supprimées avec lui ; veillez donc à copier la dernière sauvegarde vers l'extérieur avant la suppression si vous souhaitez la conserver.

### Lab sessions and Managed Environments {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur anime une session pour une classe. Chaque participant dispose de l'application dans son propre projet Google Cloud pendant une durée de 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application ainsi que ses données. Soit le formateur finance chaque place, soit chaque participant paie pour son propre compte. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les cabinets de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle les comptes directement avec le client. Si le portefeuille s'épuise, la facturation est mise en pause et les données sont conservées, de sorte que personne ne reçoit de facture inattendue. À la fin, le partenaire remet le projet et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 devises, dont le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou mobile money.

**Sources (8 octobre 2026) :** prix publics de l'API Google Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les frais propres de RAD et les estimations de crédits journaliers ; [Resource Manager : supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restoration.

## 1. Overview {#1-overview}

Prowlarr s'exécute sous la forme d'un pod de processus .NET unique adossé à une base de données SQLite intégrée. Le déploiement assemble un ensemble restreint et ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Pod de processus .NET unique, 1 vCPU / 1 Go par défaut |
| Base de données | aucun | Prowlarr gère sa configuration d'indexeur/de synchronisation d'app dans une base de données SQLite intégrée (mode WAL) — aucune instance Cloud SQL n'est créée |
| Stockage d'objets | un PVC en mode bloc (par défaut) ou Cloud Storage | `stateful_pvc_enabled = true` par défaut — un véritable PVC en mode bloc monté sur `/config` ; un bucket GCS `storage` existe mais n'est pas utilisé comme point de montage sauf si le PVC est désactivé |
| Cache et file d'attente | aucun | Prowlarr n'a aucune dépendance envers Redis ou une file d'attente (`enable_redis` codé en dur `false`) |
| Secrets | Secret Manager | Le mot de passe du premier administrateur — Prowlarr ne dispose d'aucune clé de chiffrement à protéger |
| Ingress | Cloud Load Balancing | LoadBalancer externe une fois que `service_type = "LoadBalancer"` est défini ; domaine personnalisé optionnel + certificat géré |

**Valeurs par défaut judicieuses à connaître dès le départ :**

- **Aucune base de données d'aucune sorte.** `Prowlarr_Common` résout `database_type =
  "NONE"` — le seul état persistant de Prowlarr est son propre fichier SQLite intégré.
- **Image officielle, non modifiée.** `container_image_source = "prebuilt"` déploie `lscr.io/linuxserver/prowlarr` directement — pas de Dockerfile, pas de build personnalisé, pas de traduction de point d'entrée (entrypoint).
- **PVC de stockage en mode bloc par défaut, et non GCS FUSE.** `stateful_pvc_enabled =
  true` exécute Prowlarr en tant que StatefulSet doté d'un PVC par pod monté sur `/config`. C'est un choix délibéré et non fortuit : SQLite en mode WAL nécessite un véritable verrouillage de fichiers POSIX, que GCS FUSE ne garantit pas de manière fiable, et ce catalogue recense des cas documentés où GCS FUSE a corrompu d'autres applications SQLite en mode WAL (voir UptimeKuma). `stateful_pvc_storage_class` utilise par défaut `rad-hdd-rwo` (HDD `pd-standard`), et **non** un SSD — l'état de configuration de Prowlarr est minuscule et ne nécessite pas de performances élevées en E/S (IOPS). Il puise ainsi dans le quota régional `DISKS_TOTAL_GB`, beaucoup plus large, au lieu du quota strict `SSD_TOTAL_GB`.
- **Pourquoi `rad-hdd-rwo` et non `standard`.** La classe propre à GKE `standard` n'est pas utilisée : elle appartient à l'ancien pilote de disque intégré (in-tree), et un disque créé avec celle-ci ne peut pas faire l'objet d'un snapshot, ce qui empêche le fonctionnement de la sauvegarde des fichiers. `rad-hdd-rwo` est une classe créée par le socle : il s'agit toujours d'un disque dur (`pd-standard`), un par cluster, partagé par tous les sites, et il subsiste lorsqu'un site est supprimé. Un site créé avant ce changement conserve son disque `standard` : la classe d'un disque ne peut pas être modifiée, et le module ignore une modification de ce paramètre sur un site existant. Son job de sauvegarde échoue en une trentaine de secondes avec un message indiquant la cause et la solution, se terminant par "THIS SITE HAS NO BACKUP". La solution consiste à créer un nouveau site, les données étant migrées via l'exportation et l'importation propres de l'application (testé sur Radicale ; non exécuté sur Prowlarr).
- **Instance unique, non négociable.** `min_instance_count = 1` et `max_instance_count = 1` — la base de données SQLite intégrée ne gère qu'un seul écrivain.
- **`service_type` nécessite une surcharge explicite.** La valeur par défaut héritée du module socle est `"ClusterIP"` ; Prowlarr possède une véritable interface web que les opérateurs doivent pouvoir joindre, définissez donc `service_type = "LoadBalancer"` lors du déploiement.
- **Mot de passe administrateur généré.** Le conteneur définit le nom d'utilisateur et le mot de passe à son démarrage, avant que le site ne soit public. La sortie `admin_password_secret` indique le secret Secret Manager qui contient le mot de passe de `admin`.

---

## 2. Google Cloud Services & How to Explore Them {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis.

### A. GKE Autopilot — the Prowlarr workload {#a-gke-autopilot--the-prowlarr-workload}

- **Console :** GKE → Workloads (Charges de travail) → sélectionnez le StatefulSet `prowlarr` pour consulter l'état des pods, l'utilisation des ressources et les journaux.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl get statefulset -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  ```

### B. Storage — a block PVC (default) or Cloud Storage {#b-storage--a-block-pvc-default-or-cloud-storage}

- **Console :** Kubernetes Engine → Storage (Stockage), ou Cloud Storage → Buckets (filtrer par le préfixe du tenant).
- **CLI :**
  ```bash
  kubectl get pvc -n "$NAMESPACE"                                    # stateful_pvc_enabled = true (default)
  gcloud storage buckets list --project "$PROJECT" --filter="name~prowlarr"   # only mounted if the PVC is disabled
  ```

### C. Secret Manager {#c-secret-manager}

Prowlarr possède son propre secret, le mot de passe du premier administrateur (sortie `admin_password_secret`). Les secrets que vous ajoutez via `secret_environment_variables` apparaissent également ici :

- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~prowlarr"
  ```

### D. Networking & ingress {#d-networking--ingress}

- **CLI :**
  ```bash
  kubectl get svc -n "$NAMESPACE" -o wide
  EXTERNAL_IP=$(kubectl get svc <service-name> -n "$NAMESPACE" -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
  echo "$EXTERNAL_IP"
  ```

### E. Cloud Logging & Monitoring {#e-cloud-logging--monitoring}

- **Console :** Logging → Logs Explorer (Explorateur de logs), filtrez `resource.type="k8s_container" resource.labels.namespace_name="<namespace>"`.
- **CLI :**
  ```bash
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100 -f
  ```

---

## 3. Prowlarr Application Behaviour {#3-prowlarr-application-behaviour}

- **Aucune configuration de base de données au premier déploiement.** Il n'y a pas de job `db-init` — Prowlarr crée et migre son propre schéma SQLite (`prowlarr.db`, mode WAL) lors de `/config` au premier démarrage.
- **Premier administrateur.** Connectez-vous en tant que `admin` avec le mot de passe lu par `gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"`. Le conteneur active l'authentification par formulaire de Prowlarr à son démarrage, avant que le site ne soit public. Un site qui dispose déjà d'une connexion n'est pas modifié. Un site qui n'en avait aucune reçoit celle-ci lors de son prochain démarrage.
- **Chemin de santé.** Les sondes de démarrage (startup) et de vivacité (liveness) vérifient toutes deux le port (TCP), car `/ping` cesse de répondre par 200 dès que "URL Base" ou "Allowed Hosts" est défini. Il s'agit d'une correction réelle par rapport à la source du clone d'origine de ce module, qui pointait les deux sondes vers `/api/health` (un chemin qui n'existe pas sur Prowlarr).
- **Inspecter l'exécution des jobs** (uniquement pertinent si vous fournissez un paramètre `initialization_jobs` personnalisé — aucun n'est exécuté par défaut) :
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<job-name>
  ```

### ⚠ Why there is no Cloud Run variant: s6-overlay vs. gVisor {#-why-there-is-no-cloud-run-variant-s6-overlay-vs-gvisor}

Il s'agit de la découverte spécifique à une plateforme la plus lourde de conséquences pour ce module — le résultat de trois déploiements de diagnostic en direct distincts et systématiques qui ont écarté les problèmes de stockage et de ressources avant de conclure que la cause racine résidait dans le système d'init du conteneur lui-même.

**Le problème.** L'image officielle `lscr.io/linuxserver/prowlarr`, à l'instar de chaque image LinuxServer.io, utilise **s6-overlay** en tant que PID 1 — un système de supervision qui exécute lui-même le processus de l'application après avoir exécuté sa propre séquence d'initialisation (correctifs de permissions, amorçage de services, etc.). Cloud Run exécute les conteneurs à l'intérieur de **gVisor**, un bac à sable (sandbox) en espace utilisateur qui intercepte et émeut les appels système Linux. Sur Cloud Run, le conteneur Prowlarr ne produisait **aucune sortie** — pas même la bannière de démarrage de s6-overlay qui s'affiche normalement en quelques millisecondes sur n'importe quelle autre plateforme — et Cloud Run signalait systématiquement **"Application exec likely failed"**.

**Comment le problème a été isolé.** Trois déploiements de diagnostic en direct, en modifiant une seule variable à la fois :

1. **Configuration par défaut** — échec identique : aucune sortie, échec d'exécution.
2. **Avec un volume GCS ajouté** (au cas où le montage lui-même serait le blocage) — échec identique.
3. **Avec un processeur/mémoire accrus** (au cas où la séquence d'init de s6-overlay aurait simplement expiré en raison de ressources trop restreintes) — échec identique.

Les trois tentatives ont produit exactement le même symptôme sans aucune variation, éliminant le stockage et le dimensionnement des ressources comme causes et isolant la défaillance au niveau du processus d'init lui-même, incompatible avec le bac à sable gVisor — et non une erreur de configuration qui aurait pu être corrigée avec des entrées différentes.

**Le résultat.** `Prowlarr_CloudRun` a été construit, déployé, diagnostiqué, puis **supprimé entièrement du catalogue** — la même mesure ayant déjà été appliquée à Kopia, RocketChat et LobeChat, chacun retiré en raison de son incompatibilité au niveau de la plateforme plutôt que d'être laissé dans un état définitivement cassé. `Prowlarr_GKE` ne souffre d'aucune telle restriction : GKE exécute les conteneurs sur de véritables nœuds Linux (les nœuds gérés d'Autopilot), de sorte que s6-overlay s'exécute exactement comme sur n'importe quel hôte Docker standard — ce qui a été confirmé en direct : le pod renvoie l'état `1/1
Running` et `/ping` renvoie `200` à la fois en interne (`kubectl exec ... wget`) et en externe une fois l'adresse IP du LoadBalancer provisionnée.

---

## 4. Configuration Variables {#4-configuration-variables}

Les variables sont regroupées exactement de la manière dont elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Prowlarr sont répertoriés ; chaque autre entrée est héritée de [App_GKE](App_GKE.md) avec son comportement standard.

### Group 3 — Application Identity {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `prowlarr` | Nom de base des ressources. |
| `application_display_name` | `Prowlarr` | Nom explicite affiché dans l'interface de la plateforme. |
| `application_version` | `latest` | Version de Prowlarr à exécuter, sous forme de tag exact de son image. `latest` désigne la version testée `3.2.1.5871-ls174`, de sorte qu'un site ne change pas de version de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et appliquez (apply). |

### Group 4 — Runtime & Scaling {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `container_image_source` | `prebuilt` | Déploie `lscr.io/linuxserver/prowlarr` directement. Correctement transmis à `App_GKE` (contrairement à certains modules préconstruits où cette variable est inerte). |
| `container_port` | `9696` | Fixé via `Prowlarr_Common` ; non transmis directement à `App_GKE`. |
| `min_instance_count` / `max_instance_count` | `1` / `1` | Tous deux épinglés à `1` — la base de données SQLite intégrée ne gère qu'un seul écrivain. |
| `enable_image_mirroring` | `true` | Met en miroir l'image officielle dans Artifact Registry pour éviter les limites de taux de Docker Hub, même si l'image elle-même n'est pas modifiée. |

### Group 6 — GKE Backend Configuration {#group-6--gke-backend-configuration}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | **À remplacer par `LoadBalancer`.** La valeur par défaut héritée est conçue pour des charges de travail internes ou de type base de données ; Prowlarr possède une véritable interface web qui nécessite une accessibilité externe. |
| `workload_type` | `null` | Se résout automatiquement en `StatefulSet` lorsque `stateful_pvc_enabled = true` est défini (valeur par défaut) — il n'est pas nécessaire de configurer les deux. |

### Group 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | **Valeur par défaut délibérée** — confère à la base de données SQLite intégrée en mode WAL un véritable verrouillage de fichiers POSIX, ce que GCS FUSE ne garantit pas de manière fiable. |
| `stateful_pvc_mount_path` | `/config` | Emplacement où Prowlarr conserve `prowlarr.db` ainsi que tous les autres états de l'application. |
| `stateful_pvc_storage_class` | `rad-hdd-rwo` | Disque dur (HDD) `pd-standard`, et non un SSD — l'état de configuration / SQLite de Prowlarr est de petite taille et ne requiert pas de performances élevées en E/S (IOPS) ; cela évite le quota strict `SSD_TOTAL_GB` au profit du quota beaucoup plus large `DISKS_TOTAL_GB`. |
| `stateful_fs_group` | `3000` | Rend le PVC inscriptible par le groupe ; Prowlarr s'exécute en tant que UID 1000 / GID 2000. |

### Group 10 — Observability & Health {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` / `liveness_probe` | TCP | TCP sur le port. `/ping` n'est pas utilisé : lorsque "URL Base" ou "Allowed Hosts" est défini dans Prowlarr, celui-ci ne répond plus par 200. |
| `startup_probe_config` / `health_check_config` | HTTP `/api/health` (périmé) | **Inerte pour Prowlarr** — `App_GKE` privilégie toujours l'option `startup_probe`/`liveness_probe` propre à l'application ci-dessus lorsqu'un module en fournit une, de sorte que ces variables de niveau supérieur n'atteignent jamais la spécification du Pod (Pod spec) malgré leur valeur par défaut d'aspect périmé. |
| `uptime_check_config` | `{ enabled = false, path = "/api/health" }` | **Non inerte.** Désactivé par défaut, mais si vous activez le test de disponibilité Cloud Monitoring, surchargez `path = "/ping"` — cette variable est appliquée telle quelle, contrairement aux deux précédentes. |

### Group 14 — Cloud Storage & Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `storage_buckets` | un bucket `storage` | Provisionné mais **inutilisé comme point de montage** tant que `stateful_pvc_enabled = true` est actif (valeur par défaut) — le PVC en mode bloc prend le relais pour `/config` à la place. |

### Group 16 — Database {#group-16--database}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Fixé par `Prowlarr_Common` — Prowlarr ne dispose d'aucune base de données SQL. |

### Group 19 — Custom Domain & Networking {#group-19--custom-domain--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `reserve_static_ip` | `true` | Le déploiement testé / de référence a utilisé `false` (IP éphémère) après avoir atteint le plafond du quota d'adresses IP statiques globales du projet — il est prudent de conserver `false` pour Prowlarr, qui n'intègre aucune URL d'auto-référencement dans sa propre configuration au démarrage. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

---

## 5. Outputs {#5-outputs}

| Sortie | Description |
|---|---|
| `service_name` / `service_url` / `service_external_ip` | Identité et adresse du Service Kubernetes. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe de l'utilisateur `admin`. |
| `storage_buckets` | Le bucket `storage` (inutilisé comme point de montage tant que `stateful_pvc_enabled = true`). |
| `statefulset_name` | Nom du StatefulSet (le type de charge de travail par défaut). |
| `kubernetes_ready` | Indique si la charge de travail a atteint l'état Ready. |
| `container_image` / `container_registry` | La référence de l'image déployée et le dépôt Artifact Registry. |

---

## 6. Configuration Pitfalls & Sensible Defaults {#6-configuration-pitfalls--sensible-defaults}

La validation au moment de la planification (plan-time validation) intercepte le conflit de mise à l'échelle min/max, l'exigence d'identifiants IAP et le conflit StatefulSet/`workload_type` avant l'apply — mais plusieurs paramètres qui réussissent la validation présentent tout de même une valeur par défaut d'apparence erronée ou non sécurisée qu'il est utile de connaître avant de déployer.

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `service_type` | `LoadBalancer` | Élevé | La valeur par défaut héritée est `ClusterIP` — l'interface web de Prowlarr est inaccessible depuis l'extérieur du cluster tant que ce paramètre n'est pas défini explicitement. |
| Déploiement sur Cloud Run | Ne le faites pas — utilisez `Prowlarr_GKE` (la seule variante prise en charge) | Critique | Le processus d'init s6-overlay de l'image ne peut pas s'exécuter à l'intérieur du bac à sable gVisor de Cloud Run — confirmé via 3 déploiements de diagnostic, tous échouant de manière identique sans aucune sortie de conteneur. Il n'existe aucune correction de configuration ; un module `Prowlarr_CloudRun` a été construit, testé et retiré précisément pour cette raison. |
| `stateful_pvc_enabled` | `true` (par défaut) | Élevé | La désactivation de cette option bascule vers un montage GCS FUSE sur `/config`, lequel ne prend pas en charge de manière fiable le verrouillage de fichiers POSIX dont la base de données SQLite en mode WAL de Prowlarr a besoin — ce catalogue recense des cas documentés où GCS FUSE a corrompu d'autres applications SQLite en mode WAL. |
| `stateful_pvc_storage_class` | Conserver `rad-hdd-rwo` (HDD) ; ne pas définir `standard` | Faible à Moyen | Passer à `standard-rwo`/`premium-rwo` (SSD) puise dans le quota `SSD_TOTAL_GB`, beaucoup plus strict, sans réel avantage — le modèle d'E/S des fichiers de configuration de Prowlarr ne nécessite pas les performances IOPS d'un SSD. |
| `max_instance_count` | Conserver `1` | Critique | La base de données SQLite intégrée ne gère qu'un seul écrivain ; l'augmenter risque de corrompre la base de données. |
| `uptime_check_config.path` | Remplacer par `/ping` si vous activez les tests de disponibilité | Moyen | La valeur par défaut de la variable, `path`, est un chemin obsolète `/api/health` hérité de la source du clone de ce module — contrairement à `startup_probe`/`liveness_probe`, celui-ci n'est *pas* surchargé ailleurs, de sorte qu'un test de disponibilité activé avec le chemin par défaut échouera face à un chemin qui n'existe pas. |
| Mot de passe du premier administrateur (`admin`) | Généré (`admin_password_secret`) | Moyen | Le secret conserve uniquement le premier mot de passe ; il ne suit pas un mot de passe que vous choisissez dans Prowlarr. |

---

Pour le comportement du socle mentionné tout au long de ce document — Workload Identity, ingress, mise à l'échelle automatique (autoscaling), CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_GKE](App_GKE.md)**.
La configuration de l'application spécifique à Prowlarr est décrite dans **[Prowlarr_Common](Prowlarr_Common.md)**.

<!-- related-guides -->

## Related guides {#related-guides}

- [Lab pratique : Prowlarr sur GKE Autopilot](../labs/Prowlarr_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase.
- [Prowlarr Common — Shared Application Configuration](Prowlarr_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Jellyfin on GKE Autopilot](Jellyfin_GKE.md), [Seerr on GKE Autopilot](Seerr_GKE.md), [Jellystat on GKE Autopilot](Jellystat_GKE.md), [Homepage on GKE Autopilot](Homepage_GKE.md) dans la solution **Media Server**.
