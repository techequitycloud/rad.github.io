---
title: "Headscale on GKE Autopilot"
description: "Documentation de configuration pour le déploiement d'Headscale sur GKE Autopilot avec le module RAD — variables, architecture, mise en réseau et exploitation."
---

<!-- translated-from: docs/modules/Headscale_GKE.md @ 2ea88681 sha256:aaf6a3aead05 -->

# Headscale on GKE Autopilot {#headscale-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Headscale_GKE.png" alt="Headscale on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Headscale est une implémentation open-source et auto-hébergée du serveur de coordination Tailscale — un plan de contrôle pour un VPN maillé WireGuard privé, compatible avec les clients Tailscale officiels. Headscale n'est **pas** une passerelle ou un relais VPN en soi : il authentifie les nœuds, distribue la clé publique de chaque pair et son attribution IP, et maintient la carte réseau du maillage synchronisée. Le trafic chiffré réel entre les appareils circule directement, en pair à pair, via WireGuard (ou via l'infrastructure de relais DERP publique propre à Tailscale). Ce module déploie Headscale sur **GKE Autopilot** au-dessus du socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Headscale et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, mise à l'échelle automatique, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide du module socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Headscale sur RAD, et comment cela se compare {#what-headscale-costs-on-rad-and-how-that-compares}

**Faire tourner un pod Headscale sur GKE Autopilot dans votre propre projet Google Cloud coûte environ 42,08 $/mois en frais Google Cloud**, en plus d'une redevance de module RAD unique de 75 crédits prélevée une seule fois au moment du déploiement. Headscale est une réimplémentation open-source indépendante d'un serveur de coordination WireGuard privé, compatible avec les clients Tailscale officiels — il ne s'agit pas d'une version hébergée d'un produit commercial, il n'y a donc pas de prix SaaS à comparer. Dans un projet géré par RAD, les frais de module tombent à 67,5 crédits (10 % de moins) et le coût de fonctionnement est comptabilisé à l'heure en crédits au lieu d'être facturé directement par Google — voir [Pause it for free](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous pour le seul avantage géré par RAD qu'un VPS auto-hébergé ne peut égaler — ou consultez le [guide Cloud Run](Headscale_CloudRun.md) pour l'option la moins coûteuse.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module (unique) | 75 crédits | 67,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civil UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build en échec, jusqu'à 10 builds en échec par jour (UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût de fonctionnement Google Cloud | 42,08 $/mois, facturé par Google au tarif public | ~75 crédits/jour, comptabilisé au tarif public majoré de la marge de RAD |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quels qu'ils soient : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

**Coût de fonctionnement par défaut dans votre propre projet**

| Ressource | US$/mois (tarif public Google, us-central1) |
|---|---|
| Pod GKE Autopilot, 1x vCPU / 1 Go | 36,08 $ |
| Cloud NAT et mise en réseau | 5,00 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre unique cluster, sinon ~73 |
| **Total** | **42,08 $** |

*Les frais de gestion du cluster GKE sont exclus du total ci-dessus car ils sont partagés entre toutes les applications GKE du projet — 0 $ s'il s'agit de la seule, sinon environ 73 $/mois répartis sur le nombre d'applications que vous faites tourner.*

### Comment cela se compare {#how-it-compares}

- Une comparaison autogérée : un Hetzner CPX22 (2 vCPU / 4 Go) coûte environ 24 $/mois, un Droplet DigitalOcean 2 vCPU / 4 Go coûte également 24 $/mois, et un GCP Compute Engine e2-standard-2 (2 vCPU / 8 Go) coûte environ 49 $/mois — ce qui est plus que ce dont a besoin ce serveur de coordination léger de 1 vCPU / 1 Go, mais constitue le plus petit point de référence largement cité.
- Headscale ne nécessite pas de base de données propre dans ce déploiement (il utilise SQLite en interne), de sorte que la majeure partie de son coût de fonctionnement en propre mentionné ci-dessus correspond au petit serveur de fichiers NFS, et non à une instance Postgres gérée.
- Le compromis d'administration revêt la même forme que partout ici : un VPS moins cher, mis à jour par vos soins, face au serveur de fichiers géré, à Secret Manager et à la surveillance de RAD.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

C'est l'avantage phare d'un projet géré par RAD, et cela ne coûte rien pendant la mise en pause.
Supprimer un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet — bénéficiant de la suppression douce (soft delete) récupérable de 30 jours propre à Google. Contrairement à la suppression d'un seul module, cela ne détruit **pas** Cloud SQL, une quelconque machine virtuelle ou les ressources de calcul une par une : le tout s'arrête simplement, et rien n'est facturé pendant l'attente, puisque la facturation est déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront exploitables après sa restauration ; par conséquent, la restauration ne peut pas être considérée comme une méthode fiable pour récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. En cas d'échec de la restauration ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, dans un délai de 30 jours et réalisable uniquement par le propriétaire du projet, demande à Google de réactiver le projet et rattache son compte de facturation, puis vous invite à exécuter un Update sur chaque déploiement pour confirmer que tout est revenu. Étant donné que rien n'a été individuellement détruit, cet Update retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification, et non d'une reconstruction, et un Update ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Ce que cela implique : vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez le restaurer vous-même dans un délai de 30 jours — passé ce délai, Google le supprime définitivement — et la restauration est admise comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours couvrir le plancher du palier (100 crédits pour le palier bac à sable utilisé pour la plupart des études/démos). Google indique que la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.

Une véritable lacune : les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression douce Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Headscale et souhaitez conserver ce travail, copiez une sauvegarde en dehors (vers Google Drive, ou un bucket externe au projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.

### Payez uniquement pendant que vous l'utilisez, l'autre façon : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois les 30 jours écoulés sur un projet géré par RAD, il n'y a pas de pause gratuite — la suppression supprime définitivement les ressources, et ramener Headscale implique de tout redéployer à partir de zéro. Cela coûte 75 crédits (frais de module ; les builds sont inclus).

La suppression ne permet de faire des économies que si Headscale devait par ailleurs rester inutilisé assez longtemps pour compenser ce coût de redéribement par rapport à son propre coût de fonctionnement — pour Headscale, cela représente environ 6 jours ou plus. La majeure partie de ce coût de fonctionnement provient généralement de la base de données (et, lorsque ce module en utilise une, de la machine virtuelle du serveur de fichiers partagé ou du cluster GKE) — ceux-ci ne s'arrêtent que lorsque plus rien d'autre dans le projet ne les utilise, de sorte que supprimer cette application alors qu'une autre partage le projet n'économise que sa propre part de calcul.

Conservez d'abord les données : les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde vers l'extérieur avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

Sessions de lab, pour la formation : un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour son propre compte.
Tout est supprimé à la fin de la session et les crédits inutilisés sont restitués au formateur.

Environnements gérés, pour les cabinets de conseil : un partenaire fait tourner l'application pour un client à partir d'un portefeuille cloisonné qu'il alimente, et règle directement avec le client. Si le solde du portefeuille s'épuise, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, dont le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou paiement mobile.

**Sources (8 octobre 2026) :** Prix publics de l'API Billing Catalog de Google Cloud ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les tarifs de RAD et les estimations de crédits journaliers ; [documentation Google sur la suppression/restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les affirmations concernant la pause et la restauration.

## 1. Vue d'ensemble {#1-overview}

Headscale s'exécute sous la forme d'un pod binaire Go unique sur GKE Autopilot, construit à partir d'une image amont personnalisée basée sur `ko`. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot, StatefulSet | Charge de travail Go, 1 vCPU / 1 Go par défaut ; épinglé strictement à un réplica unique |
| Base de données | SQLite intégré | Aucune instance Cloud SQL — `database_type = "NONE"` |
| Persistance | **Véritable PVC de stockage bloc** (par défaut) | `stateful_pvc_enabled = true` par défaut — `/var/lib/headscale` sur disque dur `pd-standard`, et non GCS Fuse |
| Secrets | Secret Manager | Aucun — Headscale n'a aucun secret au niveau de l'application dans ce module |
| Ingress | Cloud Load Balancing / Gateway API | IP externe statique + domaine personnalisé par défaut (`reserve_static_ip = true`, `enable_custom_domain = true`) |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **SQLite est la seule base de données prise en charge.** Il n'y a pas d'instance Cloud SQL externe ; tout l'état (registre des nœuds, clés de pré-authentification, clé privée du protocole Noise) réside dans un fichier SQLite unique sous `/var/lib/headscale`.
- **StatefulSet + véritable PVC de type bloc constitue la disposition par défaut, et non une option.**
  `stateful_pvc_enabled = true` exécute par défaut Headscale en tant que StatefulSet
  doté d'un PVC par pod — il s'agit de la variante de plateforme qui résout effectivement le problème du verrouillage de fichiers SQLite/file-locking que Cloud Run ne peut pas résoudre. `stateful_pvc_storage_class`
  utilise par défaut `rad-hdd-rwo` (HDD `pd-standard`, et non SSD) puisque les fichiers d'Headscale
  sont de petite taille et ne nécessitent pas d'IOPS élevées.
- **Pourquoi `rad-hdd-rwo` et non `standard`.** La classe propre à GKE `standard` n'est
  pas utilisée : elle appartient à l'ancien pilote de disque intégré (in-tree), et un disque créé avec cette classe ne peut pas faire l'objet d'un instantané (snapshot), de sorte que la sauvegarde des fichiers ne peut pas fonctionner. `rad-hdd-rwo` est une
  classe créée par le socle : il s'agit toujours d'un disque dur (`pd-standard`), un par
  cluster, partagé par tous les sites, et il subsiste lorsqu'un site est supprimé. Un site créé
  avant cette modification conserve son disque `standard` : la classe d'un disque ne peut pas être
  modifiée, et le module ignore une modification de ce paramètre sur un site existant.
  Son job de sauvegarde échoue en une trentaine de secondes avec un message nommant la
  cause et le remède, se terminant par "THIS SITE HAS NO BACKUP". Le remède consiste en un nouveau site,
  les données étant déplacées par les fonctions d'exportation et d'importation de l'application elle-même. (Testé sur Radicale ; non exécuté sur Headscale.)
- **`max_instance_count` est codé en dur à `1` en aval, et pas seulement défini par défaut.**
  `Headscale_Common` définit `config.max_instance_count = 1` comme valeur littérale
  quel que soit le contenu de la variable de ce module. Headscale ne prend pas en
  charge le mode actif-actif.
- **La mise à l'échelle à zéro est activée par défaut** (`min_instance_count = 0`).
- **Un point d'entrée public et stable importe plus ici que pour la plupart des applications.**
  `reserve_static_ip = true` et `enable_custom_domain = true` constituent tous deux des valeurs par
  défaut — chaque appareil enregistré auprès de ce serveur nécessite une URL pérenne, et non une simple session de navigateur.
- **MagicDNS est désactivé par défaut.** Cela nécessite que `dns.base_domain` soit défini et
  véritablement différent du domaine de `server_url`.
- **Aucun job d'initialisation par défaut.** Le fichier SQLite d'Headscale est créé
  automatiquement au premier démarrage.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms (namespace) et les autres
identifiants sont signalés dans les [Sorties](#6-outputs) du déploiement.

### A. GKE Autopilot — the Headscale StatefulSet {#a-gke-autopilot--the-headscale-statefulset}

Headscale s'exécute par défaut sous la forme d'un StatefulSet à réplica unique (`workload_type`
se résout automatiquement en `StatefulSet` lorsque `stateful_pvc_enabled = true`). Étant donné que
`max_instance_count` est codé en dur à `1`, il n'y a pas de mise à l'échelle horizontale à observer ici.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Headscale
  pour afficher les pods, les révisions et les événements.
- **CLI :**
  ```bash
  kubectl get statefulset,pods,pvc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot et le type de charge
de travail (Deployment vs StatefulSet) sont gérés.

### B. Persistent Volume — the SQLite storage PVC {#b-persistent-volume--the-sqlite-storage-pvc}

Avec `stateful_pvc_enabled = true` (valeur par défaut), un véritable PVC de stockage bloc est
monté à `/var/lib/headscale`, hébergeant `db.sqlite` (+ les sidecars `-wal`/`-shm`
en mode WAL), `noise_private.key` et l'ancienne clé WireGuard. Cela confère
au mode WAL de SQLite un véritable verrouillage de fichiers POSIX — confirmé en conditions réelles comme
totalement exempt des erreurs d'écriture gcsfuse observées sur la variante Cloud Run.

- **Console :** Kubernetes Engine → Storage (Stockage) → Persistent Volume Claims.
- **CLI :**
  ```bash
  kubectl get pvc -n "$NAMESPACE"
  kubectl describe pvc -n "$NAMESPACE" <pvc-name>
  ```

Consultez [App_GKE](App_GKE.md) pour les mécanismes des PVC de StatefulSet et les options
de classes de stockage.

### C. Réseau et entrée {#c-networking--ingress}

Par défaut, la charge de travail obtient une adresse IP externe statique réservée et un Ingress Gateway API pour un nom d'hôte personnalisé — ce qui est important ici car chaque appareil client Tailscale enregistré a besoin d'une URL pérenne pour joindre le serveur de coordination.

- **Console :** Network services (Services réseau) → Load balancing (Équilibrage de charge) ; VPC network (Réseau VPC) → IP addresses (Adresses IP).
- **CLI :**
  ```bash
  kubectl get gateway,httproute,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails
relatifs aux adresses IP statiques.

### D. Cloud Logging et Monitoring {#d-cloud-logging--monitoring}

La sortie standard et les erreurs standard (stdout/stderr) du pod affluent vers Cloud Logging. Au démarrage, un pod sain journalise
la génération de la clé privée, "database opened successfully" et "listening and serving HTTP". Les métriques GKE affluent vers Cloud Monitoring.

- **Console :** Logging → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards / Alerting (Tableaux de bord / Alertes).
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Headscale {#3-headscale-application-behaviour}

- **SQLite s'initialise automatiquement au démarrage.** Pas de job de configuration de base de données séparé — au
  premier démarrage, Headscale crée `db.sqlite` sous `/var/lib/headscale` et
  applique automatiquement ses propres migrations de schéma internes.
- **Génération automatique de la clé privée.** Au premier démarrage, Headscale génère sa
  clé privée du protocole Noise à l'emplacement `noise_private.key` si elle n'existe
  pas déjà. La perte de cette clé (ou du PVC) contraint chaque nœud client
  précédemment enregistré à s'enregistrer à nouveau.
- **Point de terminaison de santé (Health endpoint).** `/health` est un point de terminaison
  réel et non authentifié — confirmé en conditions réelles comme renvoyant le code HTTP 200 en même temps que "listening and serving HTTP"
  dans les journaux de l'application. Les sondes de démarrage et de vivacité le ciblent toutes deux
  par défaut.
- **La configuration du premier lancement est une étape manuelle post-déploiement — l'accès au shell GKE rend
  cette opération simple.** Headscale ne comporte aucun flux d'inscription basé sur le web.
  Créez le premier utilisateur et une clé de pré-authentification en exécutant une commande directement dans le pod en cours
  d'exécution :
  ```bash
  POD=$(kubectl get pods -n "$NAMESPACE" -l app=<application-name> -o jsonpath='{.items[0].metadata.name}')

  # Create the first user/namespace:
  kubectl exec -n "$NAMESPACE" "$POD" -- /ko-app/headscale users create myuser

  # Issue a pre-auth key for that user (valid 1 hour, reusable):
  # --user needs the ID, which the first command shows:
  kubectl exec -n "$NAMESPACE" "$POD" -- /ko-app/headscale users list
  kubectl exec -n "$NAMESPACE" "$POD" -- /ko-app/headscale preauthkeys create \
    --user 1 --reusable --expiration 1h
  ```
  Consultez le [lab pratique](../labs/Headscale_GKE.md) pour la procédure pas à pas complète.
- **Connexion d'un client Tailscale réel.** Une fois qu'une clé de pré-authentification existe :
  ```bash
  tailscale up --login-server=<server_url> --authkey=<preauthkey>
  ```
- **Inspection des nœuds enregistrés :**
  ```bash
  kubectl exec -n "$NAMESPACE" "$POD" -- /ko-app/headscale nodes list
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls
les paramètres spécifiques ou notables pour Headscale sont répertoriés ; toutes les autres entrées
sont héritées d'[App_GKE](App_GKE.md) avec leur comportement standard et leurs
valeurs par défaut.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `headscale` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | `"latest"` se résout vers le build amont épinglé `HEADSCALE_VERSION=0.26.1`. |
| `server_url` | `""` | URL publique du plan de contrôle, intégrée dans l'enregistrement de chaque client. Par défaut, l'URL de cluster interne, ou l'IP statique réservée / le domaine personnalisé lorsqu'ils sont configurés. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `min_instance_count` | `0` | Mise à l'échelle à zéro (Scale-to-zero). |
| `max_instance_count` | `1` | **Codé en dur à `1` en aval quelle que soit cette valeur** — voir [Pièges et subtilités](#7-pitfalls--gotchas). |
| `cpu_limit` / `memory_limit` | `1000m` / `1Gi` | Limites de ressources par pod. |
| `container_port` | `8080` (déclaré, non transmis) | Fixé à 8080 via `Headscale_Common` indépendamment de la valeur de cette variable. |

### Groupe 6 — Configuration du backend GKE {#group-6--gke-backend-configuration}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `workload_type` | `null` (se résout automatiquement en `StatefulSet`) | Car `stateful_pvc_enabled = true` par défaut. |
| `service_type` | `LoadBalancer` | L'accessibilité publique provient de la Gateway (`enable_custom_domain`), et non de ce type de Service — il ne s'agit pas du même bogue global « devrait être LoadBalancer » observé sur les applications orientées navigateur ailleurs dans ce catalogue, puisque le véritable point d'entrée orienté client est le chemin Gateway / IP statique. |

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | **`true`** | La valeur par défaut, et la raison pour laquelle cette variante de plateforme ne partage pas le risque SQLite/gcsfuse de Cloud Run — voir [Pièges et subtilités](#7-pitfalls--gotchas). |
| `stateful_pvc_mount_path` | `/var/lib/headscale` | Ne doit pas être modifié — c'est là qu'Headscale stocke sa base de données SQLite et ses clés. |
| `stateful_pvc_storage_class` | `rad-hdd-rwo` (HDD) | Volontairement pas un SSD — fichiers de petite taille, pas de besoin d'IOPS élevées, et le disque dur puise dans le quota `DISKS_TOTAL_GB` beaucoup plus large. |
| `stateful_pvc_size` | `20Gi` | Taille du PVC par pod. |

### Group 12 — Database (forwarded for compatibility) {#group-12--database-forwarded-for-compatibility}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Fixé par `Headscale_Common` — aucune instance Cloud SQL n'est jamais créée. |

### Groupe 19 — Domaine personnalisé et réseau {#group-19--custom-domain--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionne l'Ingress Gateway API — le véritable point d'entrée public. |
| `reserve_static_ip` | `true` | Une URL de serveur stable importe pour chaque appareil client enregistré. |

### Group 20 — Identity-Aware Proxy {#group-20--identity-aware-proxy}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | **Ne jamais activer pour un usage normal** — IAP requiert une identité Google, que la CLI `tailscale` ne peut pas présenter, bloquant l'enregistrement des clients. |

> Une personne autorisée à accéder à une application avec IAP franchit également la connexion Google des autres applications dotées d'IAP dans le même projet :
> n'en prévoyez qu'une par projet, ou les mêmes personnes dans toutes. Plus d'informations dans [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Groupe 22 — Observabilité et santé {#group-22--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/health`, délai 15s, seuil 10 | Point de terminaison Headscale réel et non authentifié. |
| `liveness_probe` | HTTP `/health`, délai 30s, seuil 3 | Même point de terminaison. |

---

## 5. GCP Service Exploration Reference {#5-gcp-service-exploration-reference}

Voir la section §2 ci-dessus — GKE Autopilot/StatefulSet, le volume persistant, la mise en réseau,
ainsi que la journalisation et la surveillance constituent l'ensemble complet des services que ce module touche
directement (au-delà de l'infrastructure partagée VPC/IAM/Artifact Registry commune à
tout déploiement `App_GKE`).

---

## 6. Sorties {#6-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide
de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms (namespace) dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP interne au cluster. |
| `service_external_ip` | LoadBalancer externe / IP réservée. |
| `api_url` | URL pour joindre Headscale — c'est ce que `server_url` prédit et ce auprès de quoi les clients s'enregistrent. |
| `storage_buckets` | Buckets Cloud Storage créés (le bucket `storage` — inutilisé comme point de montage lorsque `stateful_pvc_enabled = true` est défini, ce qui est le cas par défaut). |
| `statefulset_name` | Nom du StatefulSet (présent avec la valeur par défaut `workload_type = "StatefulSet"`). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | État et canaux de surveillance (monitoring). |
| `initialization_jobs` | Noms de tous les jobs de configuration personnalisés (vides par défaut). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `cicd_configuration` | État et détails de la CI/CD. |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails CI/CD GitHub. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster/la charge de travail est prêt(e). Faux lors du premier apply d'un cluster intégré flambant neuf — relancez un apply pour terminer. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État de VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journaux d'audit et état CMEK. |

---

## 7. Pitfalls & Gotchas {#7-pitfalls--gotchas}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service
> dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment de la planification (plan-time).** Ce module transmet sa configuration
> par l'intermédiaire du moteur de socle [App_GKE](App_GKE.md), qui valide
> les valeurs et les combinaisons au moment de la planification — consultez [App_GKE](App_GKE.md) pour le
> comportement de validation général, ainsi que la section des gardes de validation
> spécifiques au module de `modules/Headscale_GKE/README.md`.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `stateful_pvc_enabled` | Conserver `true` (par défaut) | **Critique en cas de substitution par `false`** | C'est le paramètre qui confère à la base de données SQLite d'Headscale un véritable verrouillage de fichiers POSIX. Le configurer à `false` revient au même volume adossé à GCS-Fuse que `Headscale_CloudRun`, réintroduisant le risque d'erreur d'écriture SQLite/gcsfuse confirmé en conditions réelles (`BufferedWriteHandler.OutOfOrderError`) que cette variante de plateforme existe précisément pour éviter. Ne désactivez ceci que si vous avez une raison indépendante impérieuse. |
| `stateful_pvc_storage_class` | `rad-hdd-rwo` (HDD, par défaut) | Moyen (coût/quota) | Basculer vers `standard-rwo`/`premium-rwo` (SSD) puise dans le quota régional `SSD_TOTAL_GB` beaucoup plus restreint sans réel avantage — les fichiers d'Headscale sont petits et ne nécessitent pas d'IOPS élevées. |
| `max_instance_count` | Laisser sur `1` (c'est de toute façon codé en dur) | Élevé | La variable est déclarée mais jamais lue par `Headscale_Common` — `config.max_instance_count` est une valeur littérale `1`. La définir à une valeur supérieure donne la fausse impression qu'une mise à l'échelle horizontale est disponible. |
| `server_url` | À définir une seule fois, avant d'enregistrer les clients | Critique | Intégré dans l'enregistrement de chaque client. Le modifier après l'enregistrement des clients nécessite de réenregistrer chaque nœud. |
| `enable_iap` | `false` | Critique | IAP requiert une identité Google pour chaque requête. La CLI `tailscale` ne pouvant pas en présenter une, l'activation d'IAP bloque tout enregistrement de client et tout trafic de synchronisation du maillage. |
| Suppression du PVC / StatefulSet | Ne jamais supprimer lorsque des nœuds sont enregistrés | Critique | La clé privée du protocole Noise et l'intégralité du registre des nœuds résident sur le PVC. Sa perte contraint chaque client à se réenregistrer à partir de zéro. Rappelez-vous de la règle valable pour tout le catalogue : la mise à l'échelle à zéro ne libère **pas** le PVC — seule sa suppression le fait. |
| MagicDNS (`dns.magic_dns`) | Laisser `false` sauf si vous définissez également un véritable `dns.base_domain` | Moyen | Activer MagicDNS sans domaine distinct et valide `base_domain` par rapport au domaine de `server_url` génère une résolution DNS erronée pour les clients. |
| `reserve_static_ip` / `enable_custom_domain` | Conserver `true` (par défaut) | Moyen | Sans URL stable, une adresse éphémère ou de DNS interne peut changer lors d'un redéploiement, brisant silencieusement la capacité de chaque client enregistré à joindre le serveur de coordination. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload
Identity, mise à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP,
Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez
**[App_GKE](App_GKE.md)**. La configuration applicative spécifique à Headscale
partagée avec la variante Cloud Run est décrite dans
**[Headscale_Common](Headscale_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Headscale sur GKE Autopilot](../labs/Headscale_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Headscale sur Google Cloud Run](Headscale_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Headscale Common — Configuration d'application partagée](Headscale_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [TechnitiumDNS sur GKE Autopilot](TechnitiumDNS_GKE.md), [AdGuard Home sur GKE Autopilot](AdGuardHome_GKE.md), [Gatus sur GKE Autopilot](Gatus_GKE.md) dans la solution **Zero-trust Network & DNS**.
