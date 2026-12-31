---
title: "Appsmith sur GKE Autopilot"
description: "Référence de configuration pour déployer Appsmith sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Appsmith_GKE.md @ 3ab7d334 sha256:6c0bbb6f76ea -->

# Appsmith sur GKE Autopilot {#appsmith-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Appsmith_GKE.png" alt="Appsmith sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Appsmith est une plateforme low-code open-source permettant de créer des outils internes, des panneaux d'administration et des tableaux de bord — une alternative auto-hébergée à Retool. L'édition Community est livrée sous la forme d'un conteneur unique et lourd qui regroupe une base de données MongoDB intégrée, Redis, le backend Java et le client React derrière Caddy, en persistant l'ensemble de l'état de l'application sous `/appsmith-stacks`. Ce module déploie Appsmith sur **GKE Autopilot** au-dessus de la fondation [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Appsmith et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, Ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, référez-vous au [guide de la fondation App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Appsmith sur RAD, et comment cela se compare {#what-appsmith-costs-on-rad-and-how-that-compares}

**Le module GKE Autopilot d'Appsmith sur RAD coûte environ 78 $ par mois dans un projet qui vous appartient, sans frais de licence pour le logiciel lui-même.** RAD facture des frais de module uniques de 75 crédits (7,50 $ au prix de la recharge) dans un projet qui vous appartient, et de 67,5 crédits (10 % de moins) dans un projet géré par RAD. Les chiffres sont valables au 8 octobre 2026 ; les sources sont répertoriées à la fin de cette section.

Si vous n'en avez besoin que de manière occasionnelle — préparation d'une certification, démo, besoin saisonnier —, un projet géré par RAD peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires, ce qui fait que les 78 $ par mois se réduisent presque à néant. Voir **Mettre en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

Vous payez pour trois éléments :

| | Dans un projet Google Cloud qui vous appartient | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 75 crédits (7,50 $ au prix de la recharge) | 67,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients constituent l'exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, environ 78 $ par mois pour la configuration par défaut (tableau ci-dessous) | Comptabilisé à l'heure en crédits ; RAD publie **87 crédits par jour**, soit environ 2 610 par mois (environ 261 $ au prix de la recharge ; estimé à partir des prix publics de Google, et incluant les frais de cluster) |
| Propriété | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous obtenez l'accès à la console, et un solde minimum acheté est maintenu en réserve |

**Pourquoi les deux colonnes diffèrent.** Le chiffre géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ par mois) et la fondation partagée du projet. Dans votre propre projet, le niveau gratuit de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre du projet personnel. Il est estimé à partir des prix publics de Google, car il n'y a pas encore assez d'historique GKE géré par RAD pour le mesurer, de sorte que la confirmation de déploiement ne l'affiche pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins dans le cadre d'un abonnement mensuel.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 2x vCPU / 2 Go | 72,16 $ |
| Cloud NAT et réseau | 5 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ |
| Frais de gestion du cluster GKE | 0 $ s'il s'agit de votre seul cluster Autopilot/zonal sur le compte de facturation, sinon environ 73 $ (partagé entre toutes les applications GKE du projet) |
| **Total** | **environ 78 $** |

### Comment cela se compare {#how-it-compares}

- Retool, l'outil low-code qu'Appsmith remplace, facture par utilisateur : sa formule Team est à **10 £/développeur/mois** plus **6 £/utilisateur interne/mois** (facturation mensuelle), et sa formule Business à **52 £/développeur/mois** plus **14 £/utilisateur interne/mois** — une facture qui augmente avec chaque personne qui utilise l'outil, là où le coût d'Appsmith ne varie pas.
- **RAD exécute le projet open-source lui-même, et non l'infrastructure hébergée d'un éditeur.** Vous obtenez le même logiciel, sous votre propre infrastructure (ou celle de RAD), au lieu d'un abonnement par utilisateur ou par volume qui augmente indépendamment de votre utilisation réelle.
- **Par rapport à un serveur nu autogéré :** En faisant tourner vous-même le même logiciel open-source, un Hetzner CPX22 (2 vCPU / 4 Go, environ 24 $/mois) ou un Droplet DigitalOcean de 2 vCPU / 4 Go (également 24 $/mois) présente un profil similaire ; un GCP Compute Engine e2-standard-2 (2 vCPU / 8 Go) coûte environ 49 $/mois. RAD n'est pas moins cher en termes financiers bruts — la différence réside dans la base de données gérée, Secret Manager et la surveillance qui accompagnent le module au lieu de constituer votre propre charge de travail.

### Mettre en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Appsmith s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer l'ensemble du projet et le restaurer dans les 30 jours pour presque rien.** Cela convient beaucoup mieux à un usage occasionnel — préparation d'une certification, démo, besoin saisonnier — que de faire tourner Appsmith en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; par conséquent, la restauration ne peut pas être considérée comme une méthode fiable pour récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir pris des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet. Google ne le supprime pas immédiatement : il conserve le projet, récupérable, pendant 30 jours, et comme la facturation est déjà dissociée, aucun frais n'est facturé pendant cette attente. Contrairement à la suppression d'un module individuel, cela ne détruit pas la base de données, les machines virtuelles ou les ressources de calcul une par une — l'ensemble du projet s'arrête simplement, et rien n'est facturé entre-temps.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, seul le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Étant donné que rien n'a été individuellement détruit, cet Update retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification, pas d'un rebuild, et un Update ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ce que cela nécessite.** Vous devez posséder le projet (et non un projet dont RAD gère uniquement la facturation), vous devez le restaurer vous-même dans les 30 jours — après quoi Google le supprime définitivement —, et la restauration est admise comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours respecter le seuil minimal du palier (les 100 crédits du palier sandbox utilisé pour la plupart des études et des démos conviennent). Google indique que la plupart des services fonctionnent de nouveau pleinement dans les 36 heures suivant une restauration.
- **Une lacune réelle : les sauvegardes ne survivent pas.** Tout ce qu'Appsmith écrit dans un compartiment de sauvegarde (bucket) à l'intérieur du projet ne doit pas être considéré comme garanti une fois que vous supprimez le projet, même si le projet lui-même reste récupérable pendant 30 jours — ce compartiment ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module). Quiconque a personnalisé le déploiement et souhaite conserver ce travail doit copier une sauvegarde en dehors du projet (vers Google Drive ou un compartiment externe) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

C'est la solution de secours pour un projet dont vous êtes propriétaire, ou une fois la période de restauration de 30 jours ci-dessus écoulée : **supprimez le déploiement et redéployez-le lorsque vous en aurez à nouveau besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 75 crédits (7,50 $) sur votre propre projet, ou 67,5 crédits sur un projet géré par RAD, car RAD recrée les ressources à partir de zéro. La suppression permet de réaliser des économies dès lors qu'Appsmith resterait par ailleurs inutilisé assez longtemps pour que le coût du redéploiement soit compensé par ses propres frais de fonctionnement — soit environ 3 jours ou plus sur votre propre projet (2,61 $/jour) ou 1 jour ou plus sur un projet géré par RAD (87 crédits/jour).
- **Le cluster GKE lui-même est une infrastructure partagée.** Si une autre application utilise le même cluster Autopilot, la suppression d'Appsmith seul n'économise que son propre pod ; les frais de gestion du cluster ne baissent que lorsque plus rien d'autre dans le projet n'en a besoin.
- **Conservez d'abord vos données.** Tout ce qu'Appsmith écrit dans un bucket de sauvegarde à l'intérieur du déploiement est supprimé avec lui — exportez la dernière sauvegarde (vers Google Drive ou vers un bucket que vous conservez) avant la suppression si vous souhaitez la garder.
- **RAD ne recrée pas un déploiement supprimé à votre place.** Vous devez saisir à nouveau les paramètres lors du redéploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant dispose d'Appsmith dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application ainsi que ses données. Soit le formateur finance chaque emplacement, soit chaque participant paie pour le sien. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute Appsmith pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle les comptes directement avec le client. Si le portefeuille s'épuise, la facturation est suspendue et les données sont conservées, afin que personne ne reçoive de facture inattendue. À la fin, le partenaire transfère le projet et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou mobile money.

**Sources (8 octobre 2026) :** Prix publics de Google Cloud issus de l'API Cloud Billing Catalog ; frais de RAD et estimation des crédits quotidiens sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de suspension/restauration ; [Tarifs Retool](https://retool.com/pricing). Les prix changent ; consultez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Appsmith s'exécute sous la forme d'une unique charge de travail en conteneur « monolithique » ("fat" container) regroupant l'ensemble de l'état — MongoDB intégré, Redis, assets importés et configuration — sur un seul volume persistant. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Pod StatefulSet à conteneur unique sur le port 80, 2 vCPU / 2Gi par défaut |
| État persistant | PersistentVolumeClaim (`stateful_pvc_enabled`) | PVC de 20Gi monté sur `/appsmith-stacks`, hébergeant MongoDB intégré, Redis, les uploads et la configuration |
| Image de conteneur | Cloud Build + Artifact Registry | Build personnalisé léger basé sur le conteneur officiel `appsmith/appsmith-ce` |
| Secrets | Secret Manager | `APPSMITH_ENCRYPTION_PASSWORD`, `APPSMITH_ENCRYPTION_SALT`, `APPSMITH_SUPERVISOR_PASSWORD` générés automatiquement, ainsi que le mot de passe du premier administrateur |
| Ingress | Cloud Load Balancing | LoadBalancer externe doté d'une IP statique réservée ; domaine personnalisé avec certificat géré par Google activé par défaut |

**Valeurs par défaut judicieuses à connaître dès le départ :**

- **Pas de base de données externe.** Appsmith CE exécute sa propre instance MongoDB intégrée à l'intérieur du conteneur monolithique ; `database_type` est figé sur `NONE` et `enable_cloudsql_volume` a pour valeur par défaut `false`. Il n'y a pas de sidecar Cloud SQL Auth Proxy pour ce module — tout est conservé sur le PVC propre au pod.
- **La persistance repose sur un PVC par pod, et non sur NFS.** `stateful_pvc_enabled = true` par défaut, ce qui résout automatiquement `workload_type` en `StatefulSet` et monte un PVC de 20Gi sur `/appsmith-stacks`. `enable_nfs` a pour valeur par défaut `false` — NFS n'est proposé qu'aux utilisateurs qui préfèrent un volume Filestore partagé plutôt qu'un PVC bloc, mais MongoDB intégré gère lui-même le verrouillage des fichiers, le PVC constitue donc le choix idéal (et NFS est plus sujet aux problèmes de verrouillage en écriture pour les bases de données embarquées ; consultez les recommandations générales du dépôt concernant NFS/SQLite).
- **Réplica unique, contrainte forte.** `min_instance_count = 1`, `max_instance_count = 1`. Des répliques multiples obtiendraient chacune un PVC **vide** (les PVC StatefulSet sont propres à chaque pod et non partagés) et exécuteraient des instances MongoDB intégrées indépendantes et divergentes — il n'y a pas de mise en cluster. `max_instance_count` n'est pas bloqué au-delà de 1 lors de la conception (seul `min ≤ max` est appliqué), l'augmenter constitue donc un réel piège.
- **L'image est un build léger basé sur l'image officielle.** `container_image_source` a pour valeur par défaut `"custom"` : Cloud Build ajoute un point d'entrée à `appsmith/appsmith-ce` qui crée l'administrateur avant qu'un nouveau site ne soit ouvert. Avec `"prebuilt"`, l'image officielle s'exécute sans modification, et le premier visiteur d'un nouveau site en devient l'administrateur. Un déploiement qui stocke déjà `prebuilt` conserve l'image officielle.
- **L'administrateur existe avant que le site ne soit ouvert.** Un nouveau site démarre avec l'administrateur `admin_email` et un mot de passe généré dans Secret Manager (sortie `admin_password_secret`). Un site configuré au préalable conserve ses comptes ; pour celui-ci, ce secret n'est pas utilisé.
- **Trois secrets sont générés automatiquement et requis pour la continuité des données.** `APPSMITH_ENCRYPTION_PASSWORD` / `APPSMITH_ENCRYPTION_SALT` sécurisent le chiffrement AES-256 des identifiants de source de données et des clés SSH Git au repos — modifier l'un ou l'autre après le premier démarrage rend illisible les données chiffrées précédemment. `APPSMITH_SUPERVISOR_PASSWORD` protège le panneau de contrôle de processus interne `/supervisor` du conteneur.
- **`enable_redis` et `database_type` sont des leurres pour cette application.** Appsmith CE intègre en interne ses propres instances Redis et Mongo ; il ne lit pas les variables d'environnement génériques `REDIS_HOST`/`REDIS_URL` que le socle App_GKE injecterait si `enable_redis` était activé, et `database_type` est fixé à `NONE`. Laissez ces deux éléments sur leurs valeurs par défaut.
- **Le routage par domaine personnalisé est activé par défaut.** Contrairement à la plupart des modules, `enable_custom_domain = true` dès le départ (bien que `application_domains` soit vide tant que vous n'avez pas ajouté de nom d'hôte).
- **L'installation au premier démarrage est autonome.** L'image monolithique initialise sa propre instance MongoDB intégrée et Redis au premier démarrage ; il n'y a pas de `db-init` séparé ni de job de migration pour ce module (`initialization_jobs` a pour valeur par défaut `[]`).

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Appsmith {#a-gke-autopilot--the-appsmith-workload}

Appsmith s'exécute en tant que `StatefulSet` (sélectionné automatiquement car `stateful_pvc_enabled
= true`), offrant au pod unique une identité stable et son propre PVC lors des replanifications. Le conteneur monolithique est lent à démarrer (backend Java + Mongo + Redis intégrés), prévoyez donc plusieurs minutes avant qu'il ne passe à l'état Ready.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Appsmith pour afficher les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche l'adresse IP externe.
- **CLI :**
  ```bash
  kubectl get statefulset,pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" -l app=<application-name>
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment sont gérés Autopilot, la mise à l'échelle et le type de charge de travail StatefulSet par rapport à Deployment.

### B. Persistent storage — PersistentVolumeClaim {#b-persistent-storage--persistentvolumeclaim}

L'ensemble de l'état d'Appsmith — fichiers de données MongoDB intégrés, vidage Redis, assets importés, données de plugins et configuration d'application connectée à Git — réside sur un unique PVC bloc de 20Gi monté sur `/appsmith-stacks`. S'agissant d'un PVC StatefulSet propre à chaque pod (et non d'un montage NFS partagé), il survit aux redémarrages/replanifications des pods mais n'est **pas** partagé entre les répliques.

- **Console :** Kubernetes Engine → Storage (Stockage) → PersistentVolumeClaims / PersistentVolumes.
- **CLI :**
  ```bash
  kubectl get pvc -n "$NAMESPACE"
  kubectl describe pvc -n "$NAMESPACE" -l app=<application-name>
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- du -sh /appsmith-stacks
  ```

Consultez [App_GKE](App_GKE.md) Groupe 7 pour la sélection de la StorageClass (SSD `standard-rwo` par défaut ; remplacez par HDD `rad-hdd-rwo` si le quota de SSD régionaux est restreint).

### C. Container image & Artifact Registry {#c-container-image--artifact-registry}

L'image déployée est un build léger `FROM appsmith/appsmith-ce`, réalisé par Cloud
Build et stocké dans Artifact Registry. Elle ajoute uniquement le point d'entrée qui crée
le premier administrateur. Avec `container_image_source = "prebuilt"`, l'image officielle
est utilisée à la place, après avoir été copiée dans Artifact Registry au préalable lorsque
`enable_image_mirroring = true` (par défaut).

- **Console :** Artifact Registry → Repositories.
- **CLI :**
  ```bash
  gcloud artifacts repositories list --project "$PROJECT" --filter="name~appsmith"
  gcloud artifacts docker images list "$REGION-docker.pkg.dev/$PROJECT/<repo-name>" --project "$PROJECT"
  ```

### D. Secret Manager {#d-secret-manager}

Trois secrets Appsmith sont générés automatiquement et stockés dans Secret
Manager : `APPSMITH_ENCRYPTION_PASSWORD`, `APPSMITH_ENCRYPTION_SALT` (tous deux
assurent le chiffrement au repos des identifiants de sources de données et des clés SSH Git), et
`APPSMITH_SUPERVISOR_PASSWORD` (contrôle l'accès au panneau de supervision interne
du conteneur). Un quatrième secret, nommé par la sortie `admin_password_secret`, contient le
mot de passe du premier administrateur ; il n'est lu que tant que le site n'a pas
d'administrateur. Sur GKE, les secrets sont injectés dans le pod via le pilote Secret Store CSI.

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~appsmith"
  gcloud secrets versions access latest --secret=<encryption-password-secret-name> --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour l'intégration et la rotation de Secret Store CSI.

### E. Réseau et ingress {#e-networking--ingress}

Par défaut, la charge de travail est exposée via une adresse IP externe Cloud Load Balancing
(`service_type = LoadBalancer`, `reserve_static_ip = true` afin que l'adresse
persiste lors des redéploiements). `enable_custom_domain = true` par défaut — ajoutez un
nom d'hôte à `application_domains` pour provisionner un certificat géré par Google.

- **Console :** Network services → Load balancing ; VPC network → IP addresses.
- **CLI :**
  ```bash
  kubectl get svc,gateway -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les détails concernant les domaines personnalisés, Cloud CDN et l'adresse IP statique.

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les flux stdout/stderr des pods sont acheminés vers Cloud Logging ; les métriques GKE vont vers Cloud
Monitoring. Des tests de disponibilité (uptime checks) et des politiques d'alerte facultatifs sont disponibles
(`uptime_check_config`, `alert_policies`).

- **Console :** Logging → Logs Explorer ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Appsmith {#3-appsmith-application-behaviour}

- **Premier démarrage autonome — pas de job d'initialisation.** L'image lourde (fat image) initialise sa
  base de données MongoDB et Redis intégrées, et crée les données applicatives initiales au
  premier démarrage. `initialization_jobs` a pour valeur par défaut `[]` ; seuls les jobs
  fournis par l'appelant sont pris en compte.
- **Première connexion.** Connectez-vous avec `admin_email` et le mot de passe provenant du secret
  nommé par la sortie `admin_password_secret`, puis modifiez le mot de passe. Un
  mot de passe modifié dans Appsmith n'est pas réécrit dans Secret Manager.
- **Le site reste fermé tant qu'il n'y a pas d'administrateur.** À chaque démarrage,
  `/api/*` renvoie `503` jusqu'à ce que le serveur confirme l'existence d'un administrateur ;
  sur un nouveau site, le point d'entrée en crée un en premier. La vérification de santé s'effectue également sous
  `/api/`, de sorte que le pod n'est pas Ready avant cela.
- **L'état persistant réside entièrement sur le PVC.** `/appsmith-stacks` contient le
  répertoire de données Mongo, le dump Redis, les assets téléchargés ou de plugins, ainsi que les données d'application connectées à Git.
  La perte du PVC entraîne la perte de tout — il n'y a pas de base de données séparée
  sur laquelle basculer.
- **Les clés de chiffrement ne doivent pas changer après le premier démarrage.** `APPSMITH_ENCRYPTION_PASSWORD`
  et `APPSMITH_ENCRYPTION_SALT` sont générées une seule fois et stockées dans Secret
  Manager ; les faire pivoter indépendamment d'une réinitialisation complète des données rendrait les identifiants de sources de données et les clés SSH Git précédemment enregistrés indéchiffrables.
  `APPSMITH_DISABLE_TELEMETRY = "true"` est activé par défaut pour désactiver la télémétrie d'utilisation
  anonyme.
- **Ne configurez pas `APPSMITH_DB_URL` / `APPSMITH_REDIS_URL`.** La configuration propre
  au module Common évite délibérément de les injecter — les valeurs par défaut du Mongo/Redis interne du conteneur lourd
  sont définies sur `localhost`, et les pointer vers un
  magasin de données externe interrompt le démarrage.
- **Chemin de santé (Health path).** La sonde de démarrage (startup probe) est **HTTP** `GET /api/v1/health` sur le port 80,
  avec une large tolérance (~10 minutes : `initial_delay_seconds = 120`,
  `period_seconds = 15`, `failure_threshold = 40`) pour s'adapter au démarrage lent
  du backend Java, MongoDB et Redis groupés. La sonde de vivacité (liveness probe) utilise le même chemin avec des seuils plus stricts
  (`initial_delay_seconds = 60`,
  `period_seconds = 30`, `failure_threshold = 3`) une fois l'application démarrée.
- **StatefulSet à réplica unique, stratégie `RollingUpdate`.** Avec
  `max_instance_count = 1`, il n'y a jamais qu'un seul pod, de sorte que la stratégie
  par défaut `stateful_update_strategy = "RollingUpdate"` se contente de recréer ce pod unique
  lors des modifications de modèle — il n'y a aucun risque de surcapacité ou de blocage (surge/deadlock) pour un nombre de réplicas de 1,
  mais augmenter `max_instance_count` au-delà de 1 n'est pas pris en charge (voir la section Vue d'ensemble).
- **Inspecter le pod en cours d'exécution et ses données persistantes :**
  ```bash
  kubectl get statefulset -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=200
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- env | grep APPSMITH
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées par leur tag `{{UIMeta group=N}}` tel qu'il est déclaré dans le fichier
`variables.tf` de ce module (ce qui détermine la disposition
du formulaire UI de la plateforme de déploiement). Seuls les paramètres spécifiques ou notables pour Appsmith sont répertoriés ; tous les
autres paramètres sont hérités de [App_GKE](App_GKE.md) avec leur comportement
et leurs valeurs par défaut standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `appsmith` | Nom de base pour la charge de travail Kubernetes, le dépôt Artifact Registry et les secrets Secret Manager. |
| `application_version` | `latest` | Tag de l'image de base `appsmith/appsmith-ce`, transmis au build en tant que `APPSMITH_VERSION` ; `latest` est le tag `latest` de Docker Hub. |
| `admin_email` | `admin@example.com` | E-mail de connexion du premier administrateur. Utilisé uniquement tant que le site n'a aucun utilisateur. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `container_image_source` | `custom` | `custom` construit une image légère par-dessus `appsmith/appsmith-ce` qui crée l'administrateur avant qu'un nouveau site ne soit ouvert. `prebuilt` exécute l'image officielle sans modification, sans l'administrateur automatique. |
| `container_port` | `80` | Appsmith CE écoute sur le port 80 via son Caddy interne. |
| `container_resources` | `cpu_limit=2000m`, `memory_limit=2Gi` | L'image lourde regroupe MongoDB, Redis et un backend Java dans un seul conteneur ; 2 Gio ou plus sont donc recommandés. |
| `min_instance_count` / `max_instance_count` | `1` / `1` | **Maintenez les deux à 1.** Le MongoDB intégré et le PVC par pod ne gèrent pas le multi-réplica en toute sécurité ; `max_instance_count` n'est pas bloqué au-delà de 1 lors de la planification (plan time). |
| `enable_cloudsql_volume` | `false` | Toujours faux — Appsmith CE n'a pas de base de données Cloud SQL externe. |
| `enable_image_mirroring` | `true` | Met en miroir l'image de Docker Hub dans Artifact Registry avant le déploiement (utilisé avec `prebuilt`). |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Adresse IP externe pour l'interface utilisateur d'Appsmith. |
| `workload_type` | `null` → `StatefulSet` | Résolution automatique vers StatefulSet car `stateful_pvc_enabled = true`. |
| `session_affinity` | `None` | Routage round-robin ; sans objet pour un réplica unique, mais laissez-le inchangé puisque `max_instance_count` doit rester à 1. |

### Group 13 — Filesystem (NFS) & Scheduled Jobs {#group-13--filesystem-nfs--scheduled-jobs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | Désactivé par défaut — la persistance utilise le PVC du StatefulSet à la place. À n'activer que si un volume Filestore partagé est préféré au PVC par pod. |
| `nfs_mount_path` | `/appsmith-stacks` | Chemin de montage utilisé si NFS est activé à la place du PVC. |
| `initialization_jobs` / `cron_jobs` | `[]` | Aucun job par défaut — Appsmith CE s'initialise de manière autonome. |

### Groupe 15 — Backend de base de données {#group-15--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Fixe — Appsmith CE utilise un MongoDB intégré ; aucune instance Cloud SQL n'est provisionnée. |
| `application_database_name` / `application_database_user` | `appsmith` | Non utilisé par Appsmith CE ; conservé uniquement pour la compatibilité des wrappers. |

### Groupe 16 — Charge de travail avec état (PVC) {#group-16--stateful-workload-pvc}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | Provisionne le PVC par pod qui prend en charge `/appsmith-stacks` (Mongo intégré, Redis, fichiers téléchargés, configuration). Sélectionne automatiquement `StatefulSet`. |
| `stateful_pvc_size` | `20Gi` | Taille du PVC. À augmenter pour les bibliothèques d'applications ou de sources de données plus volumineuses. |
| `stateful_pvc_mount_path` | `/appsmith-stacks` | Emplacement où tout l'état d'Appsmith est persistant. |
| `stateful_pvc_storage_class` | `""` → valeur par défaut du cluster (SSD `standard-rwo`) | À remplacer par `rad-hdd-rwo` (HDD) si le quota SSD régional est limité. |

### Groupe 19 — Domaine personnalisé, adresse IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Activé par défaut (contrairement à la plupart des modules) — ajoutez un nom d'hôte à `application_domains` pour l'acheminer. |
| `application_domains` | `[]` | Noms d'hôtes personnalisés + certificat géré. |
| `reserve_static_ip` | `true` | IP externe stable entre les redéploiements. |

### Group 21 — Cloud Armor & Redis {#group-21--cloud-armor--redis}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Ne pas activer — Appsmith CE intègre son propre Redis en interne et ne lit pas les variables d'environnement génériques `REDIS_HOST`/`REDIS_URL` que cela injecterait. |

Tous les autres inputs suivent le comportement standard de [App_GKE](App_GKE.md).

**Clés après un restauration.** Une partie de ce que cette application conserve est stockée sous des clés que ce module génère et conserve dans les secrets du site (l'output `data_key_secrets` les nomme) — `APPSMITH_ENCRYPTION_PASSWORD` : les identifiants des sources de données et les clés Git enregistrées dans Appsmith (ainsi que APPSMITH_ENCRYPTION_SALT) ; `APPSMITH_ENCRYPTION_SALT` : les identifiants des sources de données et les clés Git enregistrées dans Appsmith (ainsi que APPSMITH_ENCRYPTION_PASSWORD). Elles ne figurent pas dans une sauvegarde. Chaque sauvegarde consigne une empreinte de chacune d'elles, et une restauration sur un site doté d'autres clés s'interrompt avant de modifier quoi que ce soit et indique la marche à suivre. Conservez les valeurs là où vous gardez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-les au site sur lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { APPSMITH_ENCRYPTION_PASSWORD = "...", APPSMITH_ENCRYPTION_SALT = "..." }`. Une clé n'est prise en compte que lors de la création du secret du site ; sur un site existant, le paramètre ne change rien. Détails : le guide App_GKE, « Clés après une restauration ».

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées en cas de déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel la charge de travail s'exécute. |
| `service_cluster_ip` | ClusterIP au sein du cluster. |
| `stage_service_cluster_ips` | Table de correspondance des ClusterIPs pour les services spécifiques à un stage. |
| `service_external_ip` | IP LoadBalancer externe (lorsqu'une IP statique est réservée). |
| `service_url` | URL pour accéder à Appsmith. |
| `database_instance_name` / `database_name` / `database_user` / `database_password_secret` / `database_host` / `database_port` | Vide / non applicable — Appsmith CE n'a pas de base de données Cloud SQL externe (`database_type = NONE`). |
| `storage_buckets` | Buckets Cloud Storage créés (vides sauf si `storage_buckets` est renseigné par l'appelant). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut de surveillance et canaux. |
| `initialization_jobs` / `db_import_job` | Noms de tous les jobs de configuration/import fournis par l'appelant (vides par défaut). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et statut CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du premier administrateur (`admin_email`). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment du plan — un `container_port` invalide, un conflit `StatefulSet`/`Deployment`, IAP activé sans identifiants OAuth, `quota_memory_*` fourni sous forme d'entiers bruts. Ce module déclare également sa propre règle de garde (`validation.tf`) : `min_instance_count ≤ max_instance_count`, IAP exigeant les deux identifiants OAuth, `enable_cloudsql_volume` rejeté lorsque `database_type = "NONE"`, et `enable_redis` exigeant un `redis_host` non vide. Une configuration non valide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée — mais notez que `max_instance_count > 1` ne fait **pas** partie des combinaisons protégées (voir ci-dessous).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `max_instance_count` | `1` | Critique | Non bloqué au moment du plan au-dessus de 1, mais chaque pod StatefulSet obtient son propre PVC **vide** — un deuxième réplica exécute une base de données MongoDB intégrée divergente et non synchronisée sans clustering, ce qui corrompt l'hypothèse d'une source de vérité unique. |
| `stateful_pvc_enabled` | `true` | Critique | La désactiver supprime le PVC — tout l'état (Mongo intégré, Redis, fichiers téléversés, configuration d'application connectée à Git) devient éphémère et est perdu lors du redémarrage ou du replanification d'un pod. |
| `APPSMITH_ENCRYPTION_PASSWORD` / `APPSMITH_ENCRYPTION_SALT` (généré automatiquement) | Ne jamais modifier après le premier démarrage | Critique | Faire pivoter l'une ou l'autre indépendamment d'une réinitialisation complète des données rend les identifiants de source de données et les clés SSH Git précédemment chiffrés définitivement illisibles. |
| `database_type` | `NONE` | Critique | Appsmith CE n'a pas d'intégration de base de données externe ; définir un moteur Cloud SQL provisionne une instance inutilisée et n'a aucun effet sur l'application. |
| `enable_cloudsql_volume` | `false` | Élevé | Bloqué au moment du plan lorsque `database_type = "NONE"` — il n'y a pas d'instance Cloud SQL vers laquelle établir un proxy. |
| `container_image_source` | `custom` | Élevé | Avec `prebuilt`, le premier visiteur d'un nouveau site en devient l'administrateur. |
| Premier administrateur | Connectez-vous en tant que `admin_email` et modifiez le mot de passe généré | Moyen | Le mot de passe reste lisible dans Secret Manager pour toute personne ayant accès aux secrets du projet tant qu'il n'est pas modifié dans Appsmith. |
| `enable_redis` | `false` | Moyen | Appsmith CE intègre Redis en interne et ne lit pas les variables d'environnement génériques `REDIS_HOST`/`REDIS_URL` que cela injecte — l'activer ajoute des variables d'environnement inertes et, si elles sont mal interprétées comme une réelle dépendance, une fausse assurance quant à un cache externe qui n'est pas utilisé. |
| `stateful_pvc_size` | `20Gi` (augmenter si nécessaire) | Moyen | Un disque plein arrête l'application. Une mise à jour avec une valeur plus élevée l'agrandit, et il ne peut pas rétrécir ; le Mongo intégré et les assets téléversés partagent ce même volume. |
| Durée de `startup_probe_config` | `initial_delay_seconds=120`, `failure_threshold=40` | Moyen | Le conteneur lourd (Mongo + Redis + Java) démarre lentement ; une fenêtre plus courte peut signaler qu'un pod sain mais encore en cours de démarrage a échoué et déclencher une boucle de redémarrage. |
| `reserve_static_ip` | `true` | Moyen | Sans cela, l'IP externe peut changer d'un redéploiement à l'autre, ce qui casse le DNS et tout domaine personnalisé configuré. |
| `stateful_pvc_storage_class` | `""` (SSD) ou `rad-hdd-rwo` (HDD) | Faible à Moyen | Le SSD (`standard-rwo`) consomme le quota régional `SSD_TOTAL_GB` plus strict ; passez au HDD `rad-hdd-rwo` sur les projets soumis à des restrictions de quota — une application à pod unique n'a pas d'exigence d'IOPS nécessitant du SSD. |
| `backup_retention_days` | `7` (augmenter pour la prod) | Moyen | Trop court pour la rétention exigée par la conformité. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration d'application spécifique à Appsmith (secrets, valeurs par défaut des environnements, câblage des sondes) partagée avec la variante Cloud Run réside dans le module `Appsmith_Common`.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Appsmith sur GKE Autopilot](../labs/Appsmith_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase.
- [Appsmith Common — Configuration d'application partagée](Appsmith_Common.md) — la configuration partagée par les deux cibles de déploiement.
