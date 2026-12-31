---
title: "PocketBase sur GKE Autopilot"
description: "Référence de configuration pour déployer PocketBase sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/PocketBase_GKE.md @ 2ea88681 sha256:994d1f93ceac -->

# PocketBase sur GKE Autopilot {#pocketbase-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/PocketBase_GKE.png" alt="PocketBase sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

PocketBase est un backend open-source contenu dans un seul fichier — une base de données SQLite intégrée avec une API REST en temps réel, une authentification intégrée, un stockage de fichiers et un tableau de bord d'administration. Ce module déploie PocketBase sur **GKE Autopilot** par-dessus le socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par PocketBase et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, Ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide du module socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte PocketBase sur RAD et comment cela se compare {#what-pocketbase-costs-on-rad-and-how-that-compares}

**Exécuter PocketBase dans votre propre projet Google Cloud coûte environ 42,08 US$/mois en infrastructure, plus des frais de module uniques de 75 crédits RAD** (dimensionné à 1 vCPU / 1 Go sur les pods GKE Autopilot). RAD facture les frais de module une seule fois, lors du déploiement — jamais lors d'un Update — et les builds sont inclus dans le prix ; l'utilisation de Google Cloud elle-même est facturée sur votre propre compte de facturation au tarif public de Google. Sur un projet **géré par RAD**, les mêmes ressources sont comptabilisées par heure en crédits au tarif public plus la marge de RAD — soit environ 75 crédits/jour — et les frais de module sont inférieurs de 10 %, à 67,50 crédits. Voir la section « Mettre en pause gratuitement » ci-dessous pour savoir comment un déploiement PocketBase géré par RAD peut être arrêté, sans coût d'exécution, jusqu'à ce que vous en ayez à nouveau besoin. (ou consultez le [guide Cloud Run](PocketBase_CloudRun.md) pour l'option la moins coûteuse)

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| Élément | Propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | 75 crédits (une fois) | 67,50 crédits (une fois) |
| Builds | Inclus dans le prix : aucuns frais de build pour la création, 5 mises à jour par mois (mois civils UTC) gratuites puis 2 crédits chacune, et rien à payer pour la suppression ou pour un build en échec (jusqu'à 10 builds en échec par jour UTC). Les sessions de lab et les projets clients font exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût d'exécution Google Cloud | ~42,08 $/mois, facturé sur votre propre compte de facturation au tarif public de Google | ~75 crédits/jour, comptabilisés par heure au tarif public + la marge de RAD |

Votre premier déploiement réussi sur RAD est exempt des frais de module, quel que soit leur montant : une seule fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais pour une session de lab ou un projet client).

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | US$/mois (tarif public Google, us-central1) |
|---|---|
| Pod GKE Autopilot, 1x vCPU / 1 Go | 36,08 |
| Cloud NAT et réseau | 5 |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 |
| Frais de gestion du cluster GKE\* | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre unique cluster, sinon ~73 |
| **Total** | **42,08 $** |

\* Non inclus dans le total ci-dessus — ces frais sont partagés entre toutes les applications GKE exécutées dans le même projet, ils sont donc de 0 $ s'il s'agit de votre unique cluster GKE.

### Comment cela se compare {#how-it-compares}

- Nous n'avons pas pu vérifier de prix SaaS commercial actuel et directement comparable pour ce projet open-source exact, la comparaison honnête est donc un serveur nu autogéré : Hetzner CPX22 (2 vCPU/4 Go, ~24 $/mois), un Droplet DigitalOcean 2 vCPU/4 Go (~24 $/mois), ou un e2-standard-2 GCP Compute Engine (2 vCPU/8 Go, ~49 $/mois). L'empreinte de cette application (1 vCPU ou moins, 1 Go ou moins) est inférieure à toutes ces catégories, une machine nue autogérée dimensionnée à l'identique coûterait donc moins cher que les chiffres ci-dessus — mais vous auriez toujours à votre charge l'ensemble des correctifs, des sauvegardes et des mises à jour de sécurité.
- RAD ne prétend **pas** battre un VPS nu sur l'étiquette de prix — ce n'est généralement pas le cas. Ce que RAD ajoute pour un montant équivalent ou similaire, c'est une base de données gérée, des identifiants stockés dans Secret Manager, la surveillance et un Update en un clic, ce qu'aucun VPS nu ne vous offre gratuitement.
- Sur un VPS nu, c'est vous qui appliquez les correctifs de sécurité du système d'exploitation et de la base de données, qui effectuez et testez les sauvegardes, et qui renouvelez les certificats ; le Cloud SQL géré, Secret Manager et la surveillance de RAD gèrent ces trois aspects pour vous.

### Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

C'est l'option phare sur un projet **géré par RAD**, et elle est gratuite pendant la mise en pause. Supprimer un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet lui-même — via la suppression réversible (soft delete) récupérable de 30 jours propre à Google. Contrairement à la suppression d'un module unique, cela ne supprime pas la base de données, une machine virtuelle ou la ressource de calcul une par une : tout le projet s'arrête simplement et, la facturation étant déjà dissociée, rien n'est facturé pendant cette période d'attente.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; on ne peut donc pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. En cas d'échec de la restauration ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration — dans un délai de 30 jours, et uniquement par le propriétaire du projet — demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande d'exécuter un Update sur chaque déploiement pour confirmer que tout est revenu. Rien n'ayant été détruit individuellement, cet Update retrouve les mêmes ressources déjà en place : il s'agit d'une vérification et non d'un rebuild, et un Update ne facture jamais à nouveau les frais de module. Les updates sont inclus dans le prix (5 par mois pour chaque déploiement), une restauration ne coûte donc normalement aucun crédit. Prérequis nécessaires : vous devez être propriétaire du projet (et non vous contenter de confier sa gestion de facturation à RAD), vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement — et la restauration est admise comme la création d'un nouveau projet, votre solde de crédits achetés doit donc toujours couvrir le plancher du palier (100 crédits pour le palier bac à sable utilisé par la plupart des études et des démos). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.

**Une lacune réelle :** les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du projet, et ce bucket conserve les objets supprimés pendant seulement 7 jours (suppression réversible Cloud Storage, telle que configurée par le module), ne comptez donc pas sur le bucket de sauvegarde une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé ce déploiement et souhaitez conserver ce travail, copiez une sauvegarde en dehors (sur Google Drive ou dans un bucket externe au projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Ne payer que pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

L'autre levier, pour un **propre projet** (ou un projet géré par RAD dont la fenêtre de restauration de 30 jours est dépassée), consiste à supprimer totalement PocketBase et à le redéployer ultérieurement. Un redéploiement refacture les frais de module — soit **75 crédits** au total pour ce module (les builds sont inclus).

La suppression ne fait faire des économies que si PocketBase devait autrement rester inutilisé assez longtemps pour amortir ce coût de redéploiement par rapport à son propre coût d'exécution — pour ce module, cela représente environ 6 jours ou plus d'inactivité, sur la base de son coût d'exécution propre de 42,08 US$/mois mentionné ci-dessus. La majeure partie de ce coût d'exécution provient généralement de la base de données et de toute machine virtuelle de fichiers/cache partagée, qui ne s'arrêtent que lorsque plus rien d'autre dans le projet ne les utilise ; supprimer cette application seule ne fait donc économiser que sa propre part de calcul si d'autres éléments partagent le projet.

**Conservez d'abord les données :** les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, veillez donc à copier la dernière sauvegarde en dehors avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab (pour la formation) :** un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pour une durée de 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance l'ensemble des places, soit chaque participant paie pour sa propre utilisation. Tout est supprimé à la fin de la session et les crédits inutilisés sont restitués au formateur.
- **Environnements gérés (pour les cabinets de conseil) :** un partenaire exécute l'application pour un client à partir d'un portefeuille isolé qu'il finance, et règle les comptes directement avec le client. Si le portefeuille s'épuise, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de facture inattendue. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou mobile money.

**Sources (8 octobre 2026) :** prix publics de l'API Google Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les frais propres de RAD et les estimations de crédits journaliers ; [Resource Manager : supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de mise en pause et de restauration.

## 1. Vue d'ensemble {#1-overview}

PocketBase s'exécute sous la forme d'un unique binaire Go autonome. Sur GKE, il est planifié en tant que **StatefulSet** avec un Persistent Volume en mode bloc afin que sa base de données SQLite intégrée bénéficie d'un verrouillage de fichiers POSIX fiable. Le déploiement assemble un ensemble de services délibérément minimal :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Binaire Go unique sous forme de pod **StatefulSet**, 1 vCPU / 1 Go par défaut, port **8090** |
| Base de données | **SQLite intégrée** | Pas de Cloud SQL — la base de données réside sur un PVC en mode bloc à l'emplacement `/pb_data` |
| Stockage persistant | Persistent Disk (PVC en mode bloc) | Un PVC ReadWriteOnce par pod (20 Go par défaut) monté à l'emplacement `/pb_data` |
| Cache & file d'attente | **Aucun** | PocketBase n'utilise pas Redis ; `enable_redis = false` |
| Secrets | Secret Manager | Le mot de passe du premier administrateur ; toute autre authentification réside à l'intérieur de SQLite |
| Ingress | Cloud Load Balancing | `LoadBalancer` par défaut (externe) ; PocketBase est un Backend-as-a-Service public, et non une charge de travail interne |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **La base de données est une SQLite intégrée — il n'y a pas de Cloud SQL.** PocketBase stocke chaque enregistrement, jeton d'authentification et fichier importé sous `/pb_data`, qui correspond à un **PVC en mode bloc** sur GKE.
- **StatefulSet + PVC en mode bloc par défaut.** `stateful_pvc_enabled = true` — en l'absence de `workload_type` explicite, cela se résout automatiquement en `StatefulSet`. Le stockage en mode bloc offre à SQLite le verrouillage de fichiers fiable dont elle a besoin (SQLite sur GCS FUSE n'est pas fiable pour le verrouillage, c'est pourquoi GKE utilise un PVC tandis que Cloud Run utilise FUSE).
- **Le PVC se monte à l'emplacement `/pb_data`** (20 Go par défaut). La couche Common définit `enable_gcs_storage_volume = false` lorsque le PVC est activé, il n'y a donc pas de double montage au même chemin.
- **Réplica unique.** SQLite gère un seul écritureur (single-writer) et le PVC est en mode ReadWriteOnce, de sorte que `min_instance_count` et `max_instance_count` ont pour valeur par défaut `1`. N'augmentez pas `max_instance_count`.
- **`service_type = LoadBalancer` par défaut** (accès externe). PocketBase est un Backend-as-a-Service public doté d'un tableau de bord d'administration et d'une API REST, il est donc accessible depuis l'extérieur du cluster dès le premier déploiement ; définissez `service_type = "ClusterIP"` et `enable_custom_domain = false` si vous souhaitez qu'il soit exclusivement interne, ou ajoutez un domaine personnalisé avec un certificat géré.
- **Mot de passe administrateur généré.** Le conteneur crée l'administrateur `admin@example.com` à son démarrage, avant que le site ne soit public. La sortie `admin_password_secret` nomme le secret Secret Manager qui détient le mot de passe. PocketBase émet et stocke lui-même toutes les autres authentifications.
- **Pas de Redis, pas de NFS.** Tout l'état réside dans l'unique PVC `/pb_data`.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail PocketBase {#a-gke-autopilot--the-pocketbase-workload}

PocketBase s'exécute sous la forme d'un pod **StatefulSet** sur Autopilot, qui facture le CPU et la mémoire demandés par le pod. Le StatefulSet confère au pod une identité stable et le lie à son PVC `/pb_data` lors des redémarrages.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez le StatefulSet PocketBase pour afficher le pod, les révisions et les événements. Kubernetes Engine → Services & Ingress indique la manière dont il est exposé.
- **CLI :**
  ```bash
  kubectl get statefulset,pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" -l app=<application-name>
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, l'autoscaling et le type de charge de travail (Deployment ou StatefulSet) sont gérés.

### B. Database — embedded SQLite (no Cloud SQL) {#b-database--embedded-sqlite-no-cloud-sql}

Il n'y a **aucune instance Cloud SQL**. La base de données de PocketBase est constituée d'un ensemble de fichiers SQLite sur le PVC en mode bloc à l'emplacement `/pb_data`. Pour inspecter ou sauvegarder la base de données, vous travaillez avec le contenu du PVC et non avec un point de terminaison SQL.

- **Console :** Kubernetes Engine → Storage (Stockage) → Persistent Volume Claims (Demandes de volume persistant) → le PVC de PocketBase.
- **CLI :**
  ```bash
  # List the PVC bound to the PocketBase pod:
  kubectl get pvc -n "$NAMESPACE"
  # Inspect / copy the SQLite database out of the running pod for backup:
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- ls -la /pb_data
  kubectl cp "$NAMESPACE"/<pod-name>:/pb_data/data.db ./pb_data-backup.db
  ```

### C. Cloud Storage / Persistent storage — the `/pb_data` volume {#c-cloud-storage--persistent-storage--the-pb_data-volume}

Sur GKE, le répertoire `/pb_data` — la base de données SQLite, les fichiers importés et les paramètres — est un **PVC en mode bloc** (ReadWriteOnce, 20 Go par défaut) et non un bucket GCS. Un bucket de données Cloud Storage est tout de même déclaré par la couche Common, mais sur GKE le PVC fait autorité et le montage FUSE est désactivé pour éviter un double montage.

- **Console :** Kubernetes Engine → Storage (Stockage) ; Compute Engine → Disks (Disques) (le PD sous-jacent).
- **CLI :**
  ```bash
  kubectl get pvc,pv -n "$NAMESPACE"
  kubectl describe pvc -n "$NAMESPACE" <pvc-name>          # size, StorageClass, bound PV
  ```

Consultez [App_GKE](App_GKE.md) pour les modèles de PVC StatefulSet, les StorageClasses et les options CMEK.

### D. Secret Manager {#d-secret-manager}

Secret Manager détient le **mot de passe du premier administrateur** (sortie `admin_password_secret`) ; toute autre authentification PocketBase est stockée au sein de SQLite. Vous pouvez injecter vos propres secrets (par exemple, des identifiants SMTP ou des clés de sauvegarde externes) via `secret_environment_variables`.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~pocketbase"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour l'intégration de Secret Store CSI.

### E. Réseau et ingress {#e-networking--ingress}

Par défaut, la charge de travail est exposée via un service `LoadBalancer` (externe), reflétant le rôle de PocketBase en tant que Backend-as-a-Service public. Pour le rendre exclusivement interne, définissez `service_type = ClusterIP` et `enable_custom_domain = false` ; un domaine personnalisé avec un certificat géré par Google est également disponible, et une adresse IP statique peut être réservée afin que l'adresse persiste après les redéploiements.

- **Console :** Network services (Services réseau) → Load balancing (Équilibrage de charge) ; VPC network (Réseau VPC) → IP addresses (Adresses IP).
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails sur les adresses IP statiques.

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les flux stdout/stderr des pods sont acheminés vers Cloud Logging ; les métriques GKE sont acheminées vers Cloud Monitoring. Des tests de disponibilité (uptime checks) et des politiques d'alerte facultatifs sont disponibles.

- **Console :** Logging (Journalisation) → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards / Alerting (Tableaux de bord / Alertes).
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application PocketBase {#3-pocketbase-application-behaviour}

- **Pas de job de base de données au premier déploiement.** PocketBase crée sa propre base de données SQLite, ses collections système et son schéma lors du premier démarrage sous `/pb_data`. Il n'y a aucun `db-init` job à exécuter ou à surveiller.
- **Les migrations s'appliquent automatiquement au démarrage.** PocketBase exécute lui-même toutes les migrations de schéma en attente à chaque démarrage, de sorte qu'une mise à niveau de `application_version` applique les modifications de schéma sans étape de migration séparée. Sauvegardez toujours le PVC avant une mise à jour de version.
- **De 0.22 à 0.43 : lisez ceci avant de mettre à jour.** `latest` était 0.22.21 auparavant et passe à 0.43.3 maintenant, la prochaine mise à jour d'un site existant l'effectue donc.
  - **Ce qui est transféré automatiquement :** les enregistrements, fichiers, utilisateurs et administrateurs avec leurs mots de passe. Avant le premier démarrage de la nouvelle version, le conteneur copie l'ancienne base de données dans un dossier `before-0.23-<time>` situé dans `/pb_data`.
  - **Ce qui ne l'est pas :** les applications et scripts écrits pour la version 0.22. Les administrateurs correspondent désormais à des enregistrements de la collection `_superusers` : `/api/admins/...` n'existe plus, la connexion s'effectue via `/api/collections/_superusers/auth-with-password`. La bibliothèque JavaScript doit être en version 0.22 ou ultérieure, et vos propres hooks et migrations doivent être adaptés ([la liste des créateurs](https://pocketbase.io/v023upgrade/jsvm/)).
  - **Pour rester en version 0.22 pendant un certain temps,** définissez `application_version` sur `0.22.32` avant d'effectuer la mise à jour. Il s'agit de la version 0.22 la plus récente proposée par cette image. Elle ne bénéficie pas des correctifs de sécurité ultérieurs : les comptes compromis via une connexion avec un autre fournisseur (corrigé en 0.22.42) et un plantage pouvant être provoqué par un visiteur (0.22.48). Planifiez donc cette migration.
  - **La marche arrière :** la version 0.22 ne peut pas utiliser une base de données modifiée par la version 0.43, et le conteneur refuse alors de démarrer. Tout ce qui a été écrit depuis la mise à jour est perdu. `NAME` est le StatefulSet.
    1. `kubectl scale statefulset NAME -n "$NAMESPACE" --replicas=0`, et attendez que le pod ait disparu.
    2. Démarrez un pod d'assistance doté de la propre image du site, de la commande `sleep 1800`, de requêtes de 250m et 512Mo, et de la revendication de volume `data-NAME-0` à l'emplacement `/pb_data`. À l'intérieur, prenez le dossier `before-0.23-*` le plus récent qui contient `complete.txt`, supprimez `data.db*` et `auxiliary.db*` dans `/pb_data`, et copiez `data.db*` du dossier vers leur emplacement. Supprimez le pod.
    3. Mettez à jour avec `application_version = "0.22.32"`. L'opération se termine avec succès, mais **le site reste éteint** : une mise à jour ne modifie pas le nombre de pods.
    4. `kubectl scale statefulset NAME -n "$NAMESPACE" --replicas=1`. Le site est de retour après environ 2 minutes.
  - La copie peut être supprimée une fois que vous êtes satisfait. Elle contient l'ensemble de vos enregistrements.
  - **Provenance du programme :** en octobre 2026, le projet a quitté GitHub pour [son propre site](https://ganigeorgiev.com/pocketbase/pocketbase). L'image récupère le programme depuis cet emplacement. Pour la version 0.43.3, le build le compare à une somme de contrôle (checksum) écrite dans ce module et s'arrête en cas de différence.
- **Premier administrateur.** Connectez-vous en tant que `admin@example.com` avec le mot de passe lu par `gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"`. Le conteneur crée le compte à son démarrage, avant que le site ne soit public. Un site qui possède déjà des utilisateurs n'est pas modifié : sur un site existant, vérifiez la liste des utilisateurs pour y déceler les comptes que vous ne connaissez pas. Le tableau de bord se trouve à l'emplacement `/_/`.
- **Le PVC `/pb_data` constitue le seul état durable.** La base de données SQLite, les fichiers importés et les paramètres résident tous sur le PVC en mode bloc. Il survit aux redémarrages de pods et aux replanifications ; protégez-le et sauvegardez-le selon un calendrier régulier.
- **StatefulSet à réplica unique.** SQLite sérialise les écritures via un fichier unique et le PVC est en mode ReadWriteOnce. `min_instance_count` et `max_instance_count` ont tous deux pour valeur par défaut `1` ; n'augmentez pas `max_instance_count`.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent `/api/health`, qui est le point de terminaison public et non authentifié de PocketBase (renvoie HTTP `200` / `{"code":200,"message":"API is healthy."}`). Le premier démarrage est rapide car il n'y a pas de base de données externe à attendre.
- **Vérifier l'état d'exécution :**
  ```bash
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- \
    wget -qO- http://127.0.0.1:8090/api/health
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- env | sort
  ```

**Liens dans les e-mails.** PocketBase insère l'URL de son application dans ses e-mails. Le conteneur y stocke l'adresse du site à chaque démarrage, tant qu'aucun utilisateur n'en a saisi une autre dans **Settings → Application** (Paramètres → Application). Si vous disposez de votre propre nom de domaine, saisissez-le à cet endroit ; il sera alors conservé. Le serveur de messagerie se configure dans **Settings → Mail settings** (Paramètres → Paramètres de messagerie).

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement de la même manière que sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour PocketBase sont répertoriés ; toutes les autres entrées sont héritées de [App_GKE](App_GKE.md) avec leur comportement et valeurs par défaut standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région de la charge de travail et des ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court permettant de rendre les noms de ressources uniques par environnement. |
| `support_users` | `[]` | Adresses e-mail disposant d'un accès au projet et recevant les alertes de surveillance. |
| `resource_labels` | `{}` | Libellés appliqués à l'ensemble des ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `pocketbase` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Tag d'image ; `latest` se résout en l'argument de build (build ARG) épinglé `0.43.3`. Épinglez une version (release) explicite en production. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `1000m` | CPU par pod ; 1 vCPU convient parfaitement pour l'unique binaire Go. |
| `memory_limit` | `1Gi` | Mémoire par pod ; PocketBase est léger. |
| `min_instance_count` | `1` | Maintenir à 1 — GKE exige un minimum de 1 et SQLite gère un seul écritureur. |
| `max_instance_count` | `1` | **Ne pas augmenter.** SQLite + PVC ReadWriteOnce impliquent un écritureur unique ; une valeur >1 corrompt les données. |
| `container_port` | `8090` | PocketBase écoute sur le port 8090 (API HTTP + interface d'administration). |
| `enable_cloudsql_volume` | `false` | Pas de Cloud SQL Auth Proxy — PocketBase n'utilise pas de base de données externe. |
| `enable_image_mirroring` | `true` | Met en miroir / build l'image PocketBase dans Artifact Registry. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Externe par défaut (PocketBase est public) ; utilisez `ClusterIP` et `enable_custom_domain = false` pour un accès exclusivement interne. |
| `workload_type` | `null` → `StatefulSet` | Se résout automatiquement en StatefulSet car `stateful_pvc_enabled = true`. |
| `session_affinity` | `None` | Réplica unique, l'affinité de session (stickiness) est donc superflue. |

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | **Fortement recommandé** — dote la base de données SQLite d'un stockage persistant en mode bloc doté d'un verrouillage fiable. |
| `stateful_pvc_size` | `20Gi` | Dimensionnez le PVC pour la base de données SQLite ainsi que pour les fichiers importés et la marge. |
| `stateful_pvc_mount_path` | `/pb_data` | Doit correspondre au répertoire de données de PocketBase — ne pas modifier. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/api/health`, délai de 15s | Sonde de démarrage ; rapide car il n'y a pas de base de données externe à attendre. |
| `liveness_probe` | HTTP `/api/health`, délai de 30s | Sonde de vivacité pointant vers le point de terminaison de santé public. |
| `uptime_check_config` | désactivé, chemin `/api/health` | Test de disponibilité (uptime check) Cloud Monitoring facultatif. |

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | NFS est désactivé — PocketBase conserve toutes ses données sur le PVC `/pb_data`. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `db_name` / `db_user` | _(vide)_ | Inactif — PocketBase utilise une base de données SQLite intégrée ; aucun rôle/base de données Cloud SQL n'est créé. |

### Groupe 19 — Domaine personnalisé, adresse IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionne un Ingress pour les noms d'hôtes personnalisés + un certificat géré (fonctionne uniquement lorsque `application_domains` est défini). |
| `reserve_static_ip` | `true` | IP externe stable en cas de redéploiements. |

Toutes les autres entrées respectent le comportement standard de [App_GKE](App_GKE.md).

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms (namespace) dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Table de correspondances des ClusterIP pour les services spécifiques aux environnements (stages). |
| `service_external_ip` | IP externe du LoadBalancer (lorsqu'une IP statique est réservée). |
| `service_url` | URL pour accéder à PocketBase. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | État de la surveillance et canaux. |
| `initialization_jobs` | Noms de d'éventuels jobs de configuration personnalisée (aucun par défaut). |
| `statefulset_name` | Nom du StatefulSet PocketBase. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `cicd_configuration` | État et détails de la CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e) (faux lors du premier apply d'un nouveau cluster intégré). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État de VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et état CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe de `admin@example.com`. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation au plan héritée.** Ce module transmet sa configuration au moteur du socle [App_GKE](App_GKE.md), qui valide les valeurs *ainsi que leurs combinaisons* au moment du plan — par exemple un type de charge de travail `Deployment` associé à `stateful_pvc_enabled = true`, des valeurs de mémoire ResourceQuota sous forme d'entiers bruts, IAP sans identités autorisées, ou des valeurs de sonde ou de rétention hors limites. Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée ; la plupart des erreurs ci-dessous sont ainsi détectées en amont plutôt qu'au moment de l'apply ou à l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `max_instance_count` | `1` (ne jamais augmenter) | Critique | SQLite gère un seul écritureur et le PVC est en mode ReadWriteOnce ; un second réplica ne peut pas monter le volume et des écritures concurrentes corrompent la base de données. |
| `stateful_pvc_enabled` | `true` | Critique | En l'absence de PVC en mode bloc, SQLite bascule sur un stockage de type GCS FUSE doté d'un verrouillage non fiable → corruption de la base de données. |
| Le PVC `/pb_data` | Ne jamais supprimer ; sauvegarder | Critique | Le PVC **est** la base de données et le stockage de fichiers — le supprimer détruit toutes les données. |
| `stateful_pvc_mount_path` | `/pb_data` (fixe) | Critique | Monter le PVC ailleurs amène PocketBase à écrire sa base de données sur le stockage éphémère du pod, qui sera perdu en cas de redémarrage. |
| Mot de passe du premier administrateur (`admin@example.com`) | Généré (`admin_password_secret`) | Moyen | Le secret conserve uniquement le premier mot de passe ; il ne prend pas en compte un mot de passe que vous choisissez dans PocketBase. |
| Mise à niveau de `application_version` | Sauvegarder le PVC au préalable | Élevé | PocketBase migre automatiquement le schéma au démarrage ; une mise à niveau interrompue peut laisser la base SQLite au milieu d'une migration. |
| `workload_type` | conserver `null` (StatefulSet automatique) | Élevé | Forcer `Deployment` avec `stateful_pvc_enabled = true` fait échouer la validation au moment du plan. |
| `service_type` | `LoadBalancer` (externe, la valeur par défaut) ou `ClusterIP` (interne) | Élevé | Basculer sur `ClusterIP` alors qu'un accès externe est nécessaire rend l'application inaccessible depuis l'extérieur du cluster. |
| `enable_iap` | Uniquement pour les déploiements privés | Élevé | IAP bloque toutes les requêtes non authentifiées, y compris les clients d'API publics et l'interface d'administration. |
| `stateful_pvc_size` | `20Gi` (à augmenter en cas d'imports de fichiers volumineux) | Moyen | Un PVC trop petit s'ature à mesure que les fichiers importés s'accumulent, et il n'est pas toujours possible de réduire la taille des PVC. |
| `memory_limit` | `1Gi` | Faible | PocketBase est léger ; le surdimensionnement ne fait qu'alourdir les coûts sur Autopilot. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, autoscaling, Ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_GKE](App_GKE.md)**. La configuration de l'application spécifique à PocketBase partagée avec la variante Cloud Run est décrite dans **[PocketBase_Common](PocketBase_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : PocketBase sur GKE Autopilot](../labs/PocketBase_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [PocketBase sur Google Cloud Run](PocketBase_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [PocketBase Common — Configuration d'application partagée](PocketBase_Common.md) — la configuration partagée par les deux cibles de déploiement.
