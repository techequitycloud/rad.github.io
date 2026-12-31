---
title: "Prowlarr sur GKE Autopilot"
description: "Référence de configuration pour le déploiement de Prowlarr sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Prowlarr_GKE.md @ cd6b5825 sha256:ce0c287be986 -->

# Prowlarr sur GKE Autopilot {#prowlarr-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Prowlarr_GKE.png" alt="Prowlarr on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Prowlarr est le **gestionnaire d'indexeurs** central pour la suite d'automatisation
des médias *arr — Sonarr, Radarr, Lidarr et Readarr pointent tous vers Prowlarr
au lieu de configurer les indexeurs séparément dans chaque application ; Prowlarr
synchronise la configuration des indexeurs avec l'API de chaque application connectée.
Il est écrit en .NET, fait partie de la même lignée de code Servarr que Sonarr/Radarr,
et est sous licence GPL-3.0. Ce module déploie Prowlarr sur **GKE Autopilot**
au-dessus de la fondation [App_GKE](App_GKE.md), qui provisionne et gère
l'infrastructure partagée de Google Cloud et Kubernetes.

**C'est la seule variante de plateforme de Prowlarr dans ce catalogue.** Un
module `Prowlarr_CloudRun` a été construit, déployé et diagnostiqué, puis entièrement
supprimé — voir le §3 pour le constat complet. Il n'y a pas d'alternative
Cloud Run de secours ; GKE est la seule cible prise en charge.

Ce guide se concentre sur les services cloud que Prowlarr utilise et sur la
manière de les explorer et de les exploiter depuis la console Google Cloud et la
ligne de commande. Pour les mécanismes communs à chaque application GKE —
Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement
— reportez-vous au [guide de la fondation App_GKE](App_GKE.md) plutôt que de
les répéter ici.

---

## Ce que Prowlarr coûte sur RAD, et comment cela se compare {#what-prowlarr-costs-on-rad-and-how-that-compares}

**L'exécution de Prowlarr dans votre propre projet Google Cloud coûte environ 42,08 $ US/mois en infrastructure, plus des frais de module uniques de 40 crédits RAD** (dimensionnés à 1 vCPU / 1 GiB sur les pods GKE Autopilot). RAD facture les frais de module une seule fois, au moment du déploiement — jamais plus lors d'une mise à jour — et les builds sont inclus dans le prix ; l'utilisation de Google Cloud elle-même est facturée à votre propre compte de facturation au prix catalogue de Google. Sur un projet **géré par RAD**, les mêmes ressources sont mesurées à l'heure en crédits au prix catalogue plus la marge de RAD — environ 75 crédits/jour — et les frais de module sont inférieurs de 10 %, soit 36 crédits. Voir "Mettez-le en pause gratuitement" ci-dessous pour savoir comment un déploiement Prowlarr géré par RAD peut être arrêté, sans frais de fonctionnement, jusqu'à ce que vous en ayez à nouveau besoin.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| Élément | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | 40 crédits (une fois) | 36 crédits (une fois) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build. | Identique |
| Coût d'exécution Google Cloud | ~42,08 $ US/mois, facturé à votre propre compte de facturation au prix catalogue de Google | ~75 crédits/jour, mesurés à l'heure au prix catalogue + marge de RAD |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | US$/mois (prix catalogue Google, us-central1) |
|---|---|
| Pod GKE Autopilot, 1x vCPU / 1 GiB | 36,08 |
| Cloud NAT et réseau | 5 |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 |
| Frais de gestion de cluster GKE\* | partagés entre toutes les applications GKE du projet ; 0 $ si c'est votre seul cluster, sinon ~73 |
| **Total** | **42,08 $** |

\* Non inclus dans le total ci-dessus — il est partagé entre toutes les applications GKE exécutées dans le même projet, il est donc de 0 $ si c'est votre seul cluster GKE.

### Comment cela se compare {#how-it-compares}

- Nous n'avons pas pu vérifier un prix SaaS commercial actuel, directement comparable, pour ce projet open-source exact, donc la comparaison honnête est un serveur autogéré nu : Hetzner CPX22 (2 vCPU/4 Go, ~24 $/mois), un Droplet DigitalOcean 2 vCPU/4 Go (~24 $/mois), ou un GCP Compute Engine e2-standard-2 (2 vCPU/8 Go, ~49 $/mois). L'empreinte de cette application (1 vCPU ou moins, 1 GiB ou moins) est plus petite que n'importe laquelle de ces classes, donc une machine autogérée nue dimensionnée pour correspondre coûterait moins cher que les chiffres ci-dessus — mais vous seriez toujours responsable de chaque correctif, sauvegarde et mise à jour de sécurité.
- RAD ne prétend **pas** battre un VPS nu sur le prix affiché — ce n'est généralement pas le cas. Ce que RAD ajoute pour le même montant ou un montant similaire est une base de données gérée, des identifiants conservés dans Secret Manager, la surveillance et la mise à jour en un clic, dont aucun n'est offert gratuitement par un VPS nu.
- Sur un VPS nu, c'est vous qui appliquez les correctifs de sécurité du système d'exploitation/de la base de données, effectuez et testez les sauvegardes, et renouvelez les certificats ; Cloud SQL, Secret Manager et la surveillance gérés par RAD s'occupent des trois pour vous.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

C'est l'option phare sur un projet **géré par RAD**, et elle est gratuite pendant la pause. La suppression
d'un projet géré par RAD délie d'abord sa facturation, puis demande à Google de supprimer le projet lui-même —
la suppression logicielle récupérable de 30 jours de Google. Contrairement à la suppression d'un seul module, cela ne
détruit pas la base de données, aucune VM ou la ressource de calcul une par une : l'ensemble du projet s'arrête
simplement, et comme la facturation est déjà déliée, rien n'est facturé pendant qu'il attend.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration — dans les 30 jours, et uniquement par le propriétaire du projet — demande à Google de restaurer le
projet et de rattacher son compte de facturation, puis vous demande d'exécuter la mise à jour sur chaque déploiement pour
confirmer que tout est revenu. Comme rien n'a été détruit individuellement, cette mise à jour trouve les
mêmes ressources déjà présentes : c'est une vérification, pas une reconstruction, et une mise à jour ne facture
jamais les frais de module à nouveau. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement),
donc une restauration ne coûte normalement aucun crédit. Ce qu'il faut : vous devez être propriétaire du projet (pas
seulement faire gérer sa facturation par RAD), vous devez le restaurer vous-même dans les 30 jours — après quoi Google
le supprime définitivement — et la restauration est admise comme la création d'un nouveau projet, donc votre solde de
crédits achetés doit toujours dépasser le seuil du palier (100 crédits pour le palier sandbox que la plupart des
utilisations d'étude et de démonstration conviennent). Google indique que la plupart des services sont à nouveau
pleinement fonctionnels dans les 36 heures suivant une restauration.

**Une véritable lacune :** les sauvegardes nocturnes sont écrites dans un compartiment (bucket) à l'intérieur du projet, et ce compartiment conserve les objets supprimés pendant seulement 7 jours (suppression douce Cloud Storage, telle que configurée par le module), ne comptez donc pas sur le compartiment de sauvegarde une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé ce déploiement et souhaitez conserver ce travail, copiez une sauvegarde à l'extérieur (sur Google Drive ou dans un compartiment hors du projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

L'autre levier, pour un **projet propre** (ou un projet géré par RAD au-delà de sa fenêtre de restauration de 30 jours),
est de supprimer Prowlarr purement et simplement et de le redéployer plus tard. Un redéploiement coûte à nouveau les frais de module (les builds sont inclus) — **40 crédits** au total pour ce module.

La suppression ne permet d'économiser de l'argent que si Prowlarr reste inutilisé suffisamment longtemps pour compenser ce
coût de redéploiement par rapport à son propre coût de fonctionnement — pour ce module, cela représente environ 4 jours ou plus d'inactivité,
basé sur son coût de fonctionnement de 42,08 $ US/mois ci-dessus. La majeure partie de ce coût de fonctionnement est
généralement la base de données et toute VM de fichier/cache partagée, et ils ne s'arrêtent que si rien d'autre dans le
projet ne les utilise, donc la suppression de cette application seule n'économise que sa propre part de calcul si quelque chose d'autre
partage le projet.

**Conservez d'abord les données :** les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec
celui-ci, donc copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les propres frais de RAD et les estimations de crédits quotidiens ; [Resource Manager : supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restauration.

## 1. Vue d'ensemble {#1-overview}

Prowlarr s'exécute comme un seul pod de processus .NET soutenu par une base de données SQLite
intégrée. Le déploiement relie un petit ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pod de processus .NET unique, 1 vCPU / 1 GiB par défaut |
| Base de données | aucune | Prowlarr gère la configuration de synchronisation indexeur/application dans une base de données SQLite intégrée (mode WAL) — aucune instance Cloud SQL n'est créée |
| Stockage d'objets | un PVC de bloc (par défaut), ou Cloud Storage | `stateful_pvc_enabled = true` par défaut — un vrai PVC de bloc monté à `/config` ; un bucket GCS `storage` existe mais n'est pas utilisé comme montage si le PVC est désactivé |
| Cache et file d'attente | aucun | Prowlarr n'a pas de dépendance Redis ou de file d'attente (`enable_redis` codé en dur `false`) |
| Secrets | Secret Manager | Le premier mot de passe administrateur — Prowlarr n'a pas de clé de chiffrement à protéger |
| Ingress | Cloud Load Balancing | LoadBalancer externe une fois que `service_type = "LoadBalancer"` est défini ; domaine personnalisé facultatif + certificat géré |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Aucune base de données d'aucune sorte.** `Prowlarr_Common` corrige `database_type =
  "NONE"` — le seul état persistant de Prowlarr est son propre fichier SQLite intégré.
- **Image officielle, non modifiée.** `container_image_source = "prebuilt"` déploie `lscr.io/linuxserver/prowlarr` directement — pas de Dockerfile, pas de build personnalisé, pas de traduction de point d'entrée.
- **PVC de stockage bloc par défaut, et non GCS FUSE.** `stateful_pvc_enabled =
  true` exécute Prowlarr sous forme de StatefulSet avec un PVC par pod monté à
  l'emplacement `/config`. C'est un choix délibéré et non fortuit : le mode WAL de SQLite nécessite un véritable
  verrouillage de fichiers POSIX, ce que GCS FUSE ne fournit pas de manière fiable, et cet
  historique de catalogue documenté montre que GCS FUSE corrompt d'autres applications SQLite
  en mode WAL (voir UptimeKuma). `stateful_pvc_storage_class` utilise par défaut
  `rad-hdd-rwo` (HDD `pd-standard`), et **non** un SSD — l'état de configuration de Prowlarr est
  extrêmement léger et ne nécessite pas de IOPS élevées, ce qui lui permet de puiser dans le
  quota régional `DISKS_TOTAL_GB`, beaucoup plus large, plutôt que dans le quota restrictif `SSD_TOTAL_GB`.
- **Pourquoi `rad-hdd-rwo` et non `standard`.** La classe propre à GKE `standard` n'est pas
  utilisée : elle appartient à l'ancien pilote de disque natif (in-tree), et un disque créé avec cette classe
  ne peut pas faire l'objet d'un instantané (snapshot), ce qui empêcherait la sauvegarde des fichiers de fonctionner. `rad-hdd-rwo` est une
  classe créée par le module socle : il s'agit toujours d'un disque dur (`pd-standard`), un par
  cluster, partagé par tous les sites, et il persiste lorsqu'un site est supprimé. Un site créé
  avant ce changement conserve son disque `standard` : la classe d'un disque ne peut pas être
  modifiée, et le module ignore la modification de ce paramètre sur un site existant.
  Son job de sauvegarde échoue en une demi-minute environ avec un message indiquant
  la cause et la solution, se terminant par "THIS SITE HAS NO BACKUP". La solution consiste à créer un nouveau site,
  les données étant migrées via les fonctions d'exportation et d'importation de l'application elle-même. (Testé sur
  Radicale ; non exécuté sur Prowlarr.)
- **Instance unique, non négociable.** `min_instance_count = 1` et `max_instance_count = 1` — la base de données SQLite intégrée est un écrivain unique.
- **`service_type` nécessite une surcharge explicite.** La valeur par défaut héritée de la variable est `"ClusterIP"` ; Prowlarr a une véritable interface utilisateur web que les opérateurs doivent atteindre, donc définissez `service_type = "LoadBalancer"` au moment du déploiement.
- **Mot de passe administrateur généré.** Le conteneur définit le nom d'utilisateur et le mot de passe à son
  démarrage, avant que le site ne soit public. La sortie `admin_password_secret` indique le secret
  Secret Manager qui contient le mot de passe de `admin`.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis.

### A. GKE Autopilot — la charge de travail Prowlarr {#a-gke-autopilot--the-prowlarr-workload}

- **Console :** GKE → Charges de travail → sélectionnez le StatefulSet `prowlarr` pour l'état du pod, l'utilisation des ressources et les journaux.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl get statefulset -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  ```

### B. Stockage — un PVC de bloc (par défaut) ou Cloud Storage {#b-storage--a-block-pvc-default-or-cloud-storage}

- **Console :** Kubernetes Engine → Stockage, ou Cloud Storage → Buckets
  (filtrer par le préfixe du locataire).
- **CLI :**
  ```bash
  kubectl get pvc -n "$NAMESPACE"                                    # stateful_pvc_enabled = true (default)
  gcloud storage buckets list --project "$PROJECT" --filter="name~prowlarr"   # only mounted if the PVC is disabled
  ```

### C. Secret Manager {#c-secret-manager}

Prowlarr possède un secret qui lui est propre, le premier mot de passe administrateur (sortie
`admin_password_secret`). Les secrets que vous ajoutez via `secret_environment_variables`
apparaissent également ici :

- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~prowlarr"
  ```

### D. Réseau et ingress {#d-networking--ingress}

- **CLI :**
  ```bash
  kubectl get svc -n "$NAMESPACE" -o wide
  EXTERNAL_IP=$(kubectl get svc <service-name> -n "$NAMESPACE" -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
  echo "$EXTERNAL_IP"
  ```

### E. Cloud Logging et Monitoring {#e-cloud-logging--monitoring}

- **Console :** Logging → Explorateur de journaux, filtre
  `resource.type="k8s_container" resource.labels.namespace_name="<namespace>"`.
- **CLI :**
  ```bash
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100 -f
  ```

---

## 3. Comportement de l'application Prowlarr {#3-prowlarr-application-behaviour}

- **Pas de configuration de base de données au premier déploiement.** Il n'y a pas de job `db-init` — Prowlarr crée et migre son propre schéma SQLite (`prowlarr.db`, mode WAL) à `/config` au premier démarrage.
- **Premier administrateur.** Connectez-vous en tant que `admin` avec le mot de passe lu par
  `gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"`.
  Le conteneur active l'authentification par formulaire de Prowlarr dès son démarrage, avant que le site
  ne soit public. Un site qui possède déjà une connexion n'est pas modifié. Un site qui n'en
  avait aucune l'obtient lors de son prochain démarrage.
- **Chemin de santé.** Les sondes de démarrage et de vivacité vérifient toutes deux le port (TCP),
  car `/ping` cesse de renvoyer le code 200 dès que "URL Base" ou "Allowed Hosts" est configuré. Il s'agit d'une correction réelle
  par rapport à la source originale du clone de ce module, qui pointait les deux sondes vers
  `/api/health` (un chemin qui n'existe pas sur Prowlarr).
- **Inspecter l'exécution du job** (pertinent uniquement si vous fournissez des `initialization_jobs` personnalisés — aucun n'est exécuté par défaut) :
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<job-name>
  ```

### ⚠ Pourquoi il n'y a pas de variante Cloud Run : s6-overlay vs. gVisor {#-why-there-is-no-cloud-run-variant-s6-overlay-vs-gvisor}

C'est la découverte la plus importante spécifique à la plateforme pour ce module —
le résultat de trois déploiements de diagnostic en direct distincts et systématiques qui ont exclu
le stockage et les ressources avant de conclure que la cause première était le
système d'initialisation du conteneur lui-même.

**Le problème.** L'image officielle `lscr.io/linuxserver/prowlarr`, comme
toutes les images LinuxServer.io, utilise **s6-overlay** comme PID 1 — un système de supervision
qui exécute lui-même le processus de l'application après avoir exécuté sa propre
séquence d'initialisation (corrections de permissions, démarrage de service, etc.). Cloud Run
exécute les conteneurs à l'intérieur de **gVisor**, un bac à sable en espace utilisateur qui intercepte
et émule les appels système Linux. Sur Cloud Run, le conteneur Prowlarr ne produisait
**aucune sortie** — pas même la bannière de démarrage s6-overlay qui s'affiche normalement
en quelques millisecondes sur toute autre plateforme — et Cloud Run signalait
**"Application exec likely failed"** à chaque fois.

**Comment cela a été isolé.** Trois déploiements de diagnostic en direct, modifiant une
variable à la fois :

1. **Configuration par défaut** — échoue de manière identique : pas de sortie, échec d'exécution.
2. **Avec un volume GCS ajouté** (au cas où le montage lui-même serait le
   bloqueur) — échoue de manière identique.
3. **Avec augmentation du CPU/mémoire** (au cas où la séquence d'initialisation de s6-overlay
   expirerait simplement sous des ressources limitées) — échoue de manière identique.

Les trois tentatives ont produit exactement le même symptôme sans variation,
excluant le stockage et le dimensionnement des ressources comme cause et isolant
l'échec au processus d'initialisation lui-même étant incompatible avec le bac à sable gVisor
— pas une erreur de configuration qui pourrait être corrigée avec des entrées différentes.

**Le résultat.** `Prowlarr_CloudRun` a été construit, déployé, diagnostiqué, puis
**entièrement retiré du catalogue** — la même disposition déjà
appliquée à Kopia, RocketChat et LobeChat, chacun retiré pour sa propre
incompatibilité au niveau de la plateforme plutôt que laissé dans un état
permanemment cassé. `Prowlarr_GKE` n'a pas une telle restriction : GKE exécute les conteneurs sur de vrais
nœuds Linux (nœuds gérés par Autopilot), donc s6-overlay s'exécute exactement comme il
le fait sur n'importe quel hôte Docker standard — confirmé en direct, le pod signale `1/1
Running` et `/ping` renvoie `200` à la fois en interne
(`kubectl exec ... wget`) et en externe une fois que l'IP du LoadBalancer
est provisionnée.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plateforme de déploiement.
Seuls les paramètres spécifiques ou notables pour Prowlarr sont listés ; toute autre
entrée est héritée de [App_GKE](App_GKE.md) avec son comportement standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `prowlarr` | Nom de base des ressources. |
| `application_display_name` | `Prowlarr` | Nom lisible par l'homme affiché dans l'interface utilisateur de la plateforme. |
| `application_version` | `latest` | Version de Prowlarr à exécuter, sous forme de tag exact de son image. `latest` désigne la version testée `3.2.1.5871-ls174`, de sorte qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et appliquez (apply). |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `container_image_source` | `prebuilt` | Déploie `lscr.io/linuxserver/prowlarr` directement. Correctement transféré à `App_GKE` (contrairement à certains modules préconstruits où cette variable est inerte). |
| `container_port` | `9696` | Fixé via `Prowlarr_Common` ; non transféré directement à `App_GKE`. |
| `min_instance_count` / `max_instance_count` | `1` / `1` | Tous deux épinglés à `1` — la base de données SQLite intégrée est un écrivain unique. |
| `enable_image_mirroring` | `true` | Met en miroir l'image officielle dans Artifact Registry pour éviter les limites de débit de Docker Hub, même si l'image elle-même n'est pas modifiée. |

### Groupe 6 — Configuration du backend GKE {#group-6--gke-backend-configuration}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | **Surcharger à `LoadBalancer`.** La valeur par défaut héritée est écrite en pensant aux charges de travail internes/de type base de données ; Prowlarr a une véritable interface utilisateur web qui nécessite une accessibilité externe. |
| `workload_type` | `null` | Se résout automatiquement en `StatefulSet` lorsque `stateful_pvc_enabled = true` (la valeur par défaut) — pas besoin de définir les deux. |

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | **Valeur par défaut délibérée** — donne à la base de données SQLite en mode WAL un véritable verrouillage de fichiers POSIX, que GCS FUSE ne fournit pas de manière fiable. |
| `stateful_pvc_mount_path` | `/config` | Où Prowlarr conserve `prowlarr.db` et tout autre état de l'application. |
| `stateful_pvc_storage_class` | `rad-hdd-rwo` | HDD `pd-standard`, et non SSD — l'état de configuration/SQLite de Prowlarr est de petite taille et ne nécessite pas de IOPS élevées ; cela évite le quota restrictif `SSD_TOTAL_GB` au profit du quota beaucoup plus large `DISKS_TOTAL_GB`. |
| `stateful_fs_group` | `3000` | Rend le PVC accessible en écriture par le groupe ; Prowlarr s'exécute en tant que UID 1000 / GID 2000. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` / `liveness_probe` | TCP | TCP sur le port. `/ping` n'est pas utilisé : lorsque "URL Base" ou "Allowed Hosts" est configuré dans Prowlarr, il ne renvoie plus le code 200. |
| `startup_probe_config` / `health_check_config` | HTTP `/api/health` (obsolète) | **Inerte pour Prowlarr** — `App_GKE` préfère toujours les `startup_probe`/`liveness_probe` par application ci-dessus lorsqu'un module en fournit un, de sorte que ces variables de niveau supérieur n'atteignent jamais la spécification du Pod malgré leur valeur par défaut obsolète. |
| `uptime_check_config` | `{ enabled = false, path = "/api/health" }` | **Pas inerte.** Désactivé par défaut, mais si vous activez le test de disponibilité Cloud Monitoring, surchargez `path = "/ping"` — cette variable est appliquée telle quelle, contrairement aux deux précédentes. |

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `storage_buckets` | un bucket `storage` | Provisionné mais **non utilisé comme montage** tant que `stateful_pvc_enabled = true` (la valeur par défaut) — le PVC de bloc prend le relais de `/config` à la place. |

### Groupe 16 — Base de données {#group-16--database}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Fixé par `Prowlarr_Common` — Prowlarr n'a pas de base de données SQL. |

### Groupe 19 — Domaine personnalisé et réseau {#group-19--custom-domain--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `reserve_static_ip` | `true` | Le déploiement testé/de référence a utilisé `false` (IP éphémère) après avoir atteint le plafond de quota d'IP statiques globales du projet — il est sûr de laisser `false` pour Prowlarr, qui n'intègre aucune URL auto-référente dans sa propre configuration au démarrage. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

---

## 5. Sorties {#5-outputs}

| Sortie | Description |
|---|---|
| `service_name` / `service_url` / `service_external_ip` | Identité et adresse du service Kubernetes. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe de l'utilisateur `admin`. |
| `storage_buckets` | Le bucket `storage` (non utilisé comme montage tant que `stateful_pvc_enabled = true`). |
| `statefulset_name` | Nom du StatefulSet (le type de charge de travail par défaut). |
| `kubernetes_ready` | Si la charge de travail a atteint l'état Prêt. |
| `container_image` / `container_registry` | La référence de l'image déployée et le dépôt Artifact Registry. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

La validation au moment de la planification détecte le conflit de mise à l'échelle min/max, l'exigence d'identifiants IAP et le conflit StatefulSet/`workload_type` avant l'application — mais plusieurs paramètres qui passent la validation ont toujours une valeur par défaut incorrecte ou dangereuse qu'il est bon de connaître avant de déployer.

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence si incorrect |
|---|---|---|---|
| `service_type` | `LoadBalancer` | Élevé | La valeur par défaut héritée est `ClusterIP` — l'interface utilisateur web de Prowlarr est inaccessible depuis l'extérieur du cluster tant que cela n'est pas explicitement défini. |
| Déploiement sur Cloud Run | Ne le faites pas — utilisez `Prowlarr_GKE` (la seule variante prise en charge) | Critique | Le processus d'initialisation s6-overlay de l'image ne peut pas s'exécuter dans le bac à sable gVisor de Cloud Run — confirmé via 3 déploiements de diagnostic, tous échouant de manière identique sans aucune sortie de conteneur. Il n'y a pas de correctif de configuration ; un module `Prowlarr_CloudRun` a été construit, testé et supprimé pour cette raison exacte. |
| `stateful_pvc_enabled` | `true` (la valeur par défaut) | Élevé | Le désactiver revient à un montage GCS FUSE à `/config`, qui ne prend pas en charge de manière fiable le verrouillage de fichiers POSIX dont la base de données SQLite en mode WAL de Prowlarr a besoin — ce catalogue a un historique documenté de GCS FUSE corrompant d'autres applications SQLite en mode WAL. |
| `stateful_pvc_storage_class` | Laisser sur `rad-hdd-rwo` (HDD) ; ne pas définir `standard` | Faible à moyen | Passer à `standard-rwo`/`premium-rwo` (SSD) puise dans le quota `SSD_TOTAL_GB`, beaucoup plus strict, sans réel avantage — le modèle d'E/S des fichiers de configuration de Prowlarr ne nécessite pas les IOPS d'un SSD. |
| `max_instance_count` | Laisser à `1` | Critique | La base de données SQLite intégrée est un écrivain unique ; augmenter cela risque de corrompre la base de données. |
| `uptime_check_config.path` | Surcharger à `/ping` si vous activez les tests de disponibilité | Moyen | La valeur par défaut de la variable `path` est un `/api/health` obsolète provenant de la source de clonage de ce module — contrairement à `startup_probe`/`liveness_probe`, celui-ci n'est *pas* surchargé ailleurs, donc un test de disponibilité activé avec le chemin par défaut échouera contre un chemin qui n'existe pas. |
| Premier mot de passe administrateur (`admin`) | Généré (`admin_password_secret`) | Moyen | Le secret ne conserve que le premier mot de passe ; il ne suit pas un mot de passe que vous choisissez dans Prowlarr. |

---

Pour le comportement de la fondation référencé tout au long — Workload Identity,
ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC,
sauvegardes et mise en miroir d'images — voir **[App_GKE](App_GKE.md)**.
La configuration d'application spécifique à Prowlarr est décrite dans
**[Prowlarr_Common](Prowlarr_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Prowlarr sur GKE Autopilot](../labs/Prowlarr_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Prowlarr Common — Configuration d'application partagée](Prowlarr_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Jellyfin sur GKE Autopilot](Jellyfin_GKE.md), [Seerr sur GKE Autopilot](Seerr_GKE.md), [Jellystat sur GKE Autopilot](Jellystat_GKE.md), [Homepage sur GKE Autopilot](Homepage_GKE.md) dans la solution **Media Server**.
