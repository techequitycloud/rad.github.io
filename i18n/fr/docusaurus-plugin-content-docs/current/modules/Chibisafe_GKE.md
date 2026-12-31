---
title: "Chibisafe on GKE Autopilot"
description: "Configuration reference for deploying Chibisafe on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/Chibisafe_GKE.md @ 3ab7d334 sha256:4184e8d9b706 -->

# Chibisafe on GKE Autopilot {#chibisafe-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Chibisafe_GKE.png" alt="Chibisafe on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Chibisafe est un hébergeur de fichiers et d'images auto-hébergé doté d'un tableau de bord moderne, de transferts par glisser-déposer, d'albums et d'une API publique. Ce module déploie la **pile Chibisafe complète** — l'interface web sur `/`, l'API REST sous `/api`, la référence OpenAPI sur `/docs` et les fichiers importés servis par leur nom — sous forme d'une charge de travail unique sur **GKE Autopilot**, par-dessus le socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes. L'amont distribue Chibisafe sous forme de trois conteneurs (le backend chibisafe-server, un frontend Next.js et un proxy inverse Caddy) ; ce module les combine en une seule image personnalisée.

> **Statut :** l'image full-stack n'a pas encore été construite ou déployée, le comportement décrit ci-dessous est donc déduit du code source du module et de la version `v6.7.0` de l'amont, et n'a pas été vérifié en direct.

Ce guide se concentre sur les services cloud utilisés par Chibisafe et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, mise à l'échelle automatique, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que Chibisafe coûte sur RAD, et comparaison {#what-chibisafe-costs-on-rad-and-how-that-compares}

**Chibisafe sur le module GKE Autopilot de RAD coûte environ 42 $US par mois dans votre propre projet Google Cloud, sans frais de licence supplémentaires** — Chibisafe est open source. Dans un projet géré par RAD pour vous, le même déploiement est facturé **75 crédits par jour** (environ 2 250 par mois, soit environ 225 $US au prix des recharges). Ou consultez le [guide Cloud Run](Chibisafe_CloudRun.md) pour découvrir l'option la moins coûteuse. Si vous n'avez besoin de Chibisafe que de manière occasionnelle — étude, démo, projet de courte durée —, un projet géré par RAD peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires, ce qui ramène ce montant mensuel à quelques dollars. Voir **Pause it for free**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

Chibisafe étant open source, il n'y a pas de frais de licence. Vous payez pour trois éléments :

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, par déploiement | 75 crédits (7,50 $US au prix de la recharge) | 67,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build à la création, 5 mises à jour par mois (mois civils UTC) gratuites, puis 2 crédits chacune, et rien en cas de suppression ou de build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **42 $US par mois** pour la configuration par défaut (tableau ci-dessous) | Facturé à l'heure en crédits ; RAD publie **75 crédits par jour**, soit environ 2 250 par mois (environ 225 $US au prix des recharges ; estimé à partir des prix publics de Google, frais de cluster inclus) |
| Propriété | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous obtenez l'accès à la console et un solde minimum acheté est maintenu en réserve |

**Pourquoi les deux colonnes diffèrent.** Le montant pour les projets gérés par RAD inclut les frais de gestion du cluster GKE (environ 73 $US par mois) et le socle partagé du projet. Dans votre propre projet, le niveau gratuit de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre du projet personnel. Ce montant est estimé à partir des prix publics de Google, car l'historique GKE géré par RAD est encore insuffisant pour le mesurer, de sorte que la confirmation du déploiement ne l'affiche pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exempt de frais de module, quels qu'ils soient : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $US lors d'une recharge ponctuelle, et moins dans le cadre d'un abonnement mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas de deuxième base de données.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 1x vCPU / 1 Go | 36,08 $US |
| Cloud NAT et réseau | 5 $US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $US |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre seul cluster, sinon ~73 |
| **Total (hors frais de cluster GKE partagés)** | **environ 42 $US** |

Ces prix sont identiques dans la région africa-south1 (Johannesburg).

- **GKE Autopilot ne s'adapte pas à zéro.** Au moins un pod s'exécute en permanence, le coût ci-dessus s'applique donc que l'application soit utilisée ou non ; des pods supplémentaires ne sont ajoutés qu'en cas de charge.

### How it compares, for a personal or small-team file host {#how-it-compares-for-a-personal-or-small-team-file-host}

Chibisafe ne propose pas d'offre hébergée officielle — il est fourni sous forme de pile auto-hébergée, la comparaison réaliste est donc un serveur nu :

- Un droplet Hetzner CPX22 ou DigitalOcean (2 vCPU / 4 Go, environ 24 $US/mois) ou un e2-standard-2 GCP (2 vCPU / 8 Go, environ 49 $US/mois) l'exécuterait confortablement — surdimensionné pour l'empreinte de 1 vCPU / 1 Go de Chibisafe ici, une instance plus petite et moins chère conviendrait donc tout aussi bien.
- Sur un VPS nu, vous gérez vous-même le système d'exploitation, les correctifs de sécurité et votre stratégie de sauvegarde. Le module de RAD vous fournit la puissance de calcul, Secret Manager et Cloud Monitoring déjà configurés, pour le prix du module plus l'utilisation de Google Cloud ci-dessus.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Chibisafe s'exécute dans **un projet géré par RAD pour vous**, la suppression de l'ensemble du projet — plutôt que la suppression de ce seul module — dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet. Google le conserve, récupérable, pendant 30 jours, et comme la facturation est déjà dissociée, aucun frais n'est appliqué pendant cette attente. Contrairement à la suppression d'un module unique, cela ne détruit pas Cloud SQL, une machine virtuelle ou une ressource de calcul une par une : l'ensemble du projet s'arrête tout simplement.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après leur restauration. Par conséquent, la restauration ne peut pas être considérée comme une méthode fiable pour récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de secours consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **La restauration est une vérification, pas un re-build.** Dans un délai de 30 jours, le propriétaire du projet peut demander à Google d'annuler la suppression du projet et de rattacher son compte de facturation, puis d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucun élément n'a été détruit individuellement, cette opération Update retrouve les mêmes ressources déjà présentes, et un Update ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ce que cela nécessite.** Vous devez posséder le projet (et non un projet dont RAD gère uniquement la facturation), le restaurer vous-même dans les 30 jours (après quoi Google le supprime définitivement) et respecter de nouveau le seuil d'admission du palier (les 100 crédits du palier sandbox utilisé pour la plupart des études/démos conviennent). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Une réelle lacune : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression différée Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois le projet supprimé — même si le projet lui-même reste récupérable pendant 30 jours. Copiez une sauvegarde (vers Google Drive ou vers un bucket hors du projet) avant la suppression s'il s'y trouve des éléments précieux à conserver ; pour une installation par défaut sans données irremplaçables, cela n'a pas d'importance.

Source : [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects).

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois la période de restauration de 30 jours écoulée, la solution pour arrêter de payer consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 75 crédits (7,50 $) au tarif de recharge. La suppression permet de faire des économies uniquement si Chibisafe serait resté inutilisé pendant environ **3 jours ou plus** — dans votre propre projet, cela représente environ 1,40 $ par jour, et dans un projet géré par RAD, cela coûte 75 crédits par jour.
- La majeure partie des coûts de fonctionnement provient généralement de la base de données et/ou de la machine virtuelle ou du cluster de fichiers/cache partagé. Ceux-ci ne s'arrêtent que lorsque plus rien d'autre dans le projet ne les utilise ; par conséquent, supprimer Chibisafe alors qu'une autre application partage le projet ne permet d'économiser que la partie calcul propre à Chibisafe.
- **Sécurisez vos données en premier.** Les sauvegardes nocturnes sont envoyées vers un bucket situé à l'intérieur du déploiement et sont supprimées avec lui. Pensez donc à copier la dernière sauvegarde avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur lance une session pour une classe. Chaque participant dispose de l'application dans son propre projet Google Cloud pendant une durée allant de 15 minutes à 24 heures, dans la limite d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application ainsi que ses données. Soit le formateur finance l'ensemble des accès, soit chaque participant paie pour sa part. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il alimente, et règle les comptes directement avec le client. Si le solde du portefeuille devient trop bas, la facturation s'interrompt et les données sont conservées, de sorte que personne ne reçoit de facture inattendue. À la fin, le partenaire transmet le projet et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou mobile money.

**Sources (8 octobre 2026) :** Tarifs publics de Google Cloud issus de l'API Cloud Billing Catalog ; frais RAD et estimation des crédits journaliers sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de suspension/restaurations et la mise en garde concernant le bucket de sauvegarde ; les prix sont susceptibles d'évoluer, veuillez consulter chaque source avant de vous fier à un montant.

## 1. Vue d'ensemble {#1-overview}

Chibisafe s'exécute sous la forme d'une charge de travail unique — un conteneur avec Caddy en amont de deux processus Node.js (backend et front-end) — sans base de données externe. Le déploiement assemble un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pod full-stack (Caddy sur le port 8000 → backend + front-end Next.js sur loopback), StatefulSet par défaut, 1 vCPU / 1 Go par défaut |
| Base de données | Aucun | Chibisafe conserve sa base de données SQLite, ses fichiers téléchargés et ses logs sur le volume persistant — aucune instance Cloud SQL n'est créée |
| Stockage par blocs | GKE StatefulSet PVC | PVC `standard-rwo` par défaut de 20 Go monté à `/data`, hébergeant la base de données SQLite, les uploads et les logs |
| Stockage objet | Cloud Storage | Un bucket `storage` est systématiquement provisionné ; il n'est monté en tant que volume GCS FUSE que lorsque le PVC StatefulSet est désactivé |
| Secrets | Secret Manager | `ADMIN_PASSWORD`, le premier mot de passe de `admin` (contrôlé par `enable_api_key`, activé par défaut) |
| Ingress | Kubernetes Gateway / Cloud Load Balancing | Domaine personnalisé + certificat géré activés **par défaut** (`enable_custom_domain = true`) |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **SQLite est la seule « base de données ».** `database_type` est fixé à `NONE` par `Chibisafe_Common` ; les nombreuses variables `database_*`/`db_*` répliquées dans `variables.tf` existent uniquement pour assurer la parité avec les conventions du module socle et n'ont aucun effet.
- **StatefulSet + PVC de blocs par défaut.** SQLite ne tolère pas les sémantiques de verrouillage de fichiers POSIX de GCS FUSE. Par conséquent, `stateful_pvc_enabled = true` par défaut, ce qui résout automatiquement `workload_type` en `StatefulSet` avec un PVC de 20 Go `standard-rwo` à `/data`.
- **Écrivain unique, réplica unique.** `min_instance_count = 1`, `max_instance_count
  = 1` — Chibisafe est une application SQLite à écrivain unique ; ne pas dimensionner à plus de 1 sans réarchitecturer le stockage.
- **Image de build personnalisée avec un verrouillage de version spécifique à l'application.** `image_source = "custom"` compile un Dockerfile basé sur `chibisafe/chibisafe-server` (backend sur `/app`) qui intègre le front-end Next.js `chibisafe/chibisafe` (`/opt/chibisafe-web`) et un binaire Caddy `2.11.4` statique. Le build lit son propre argument de build `CHIBISAFE_VERSION` (et non le paramètre générique `APP_VERSION` injecté par le socle ; un seul tag épingle le backend et le front-end) ; `application_version = "latest"` est fixé à `v6.7.0` au moment du build.
- **Jamais de Redis.** La variante réplique une variable `enable_redis` pour assurer la parité avec les conventions du socle, mais `main.tf` transmet toujours `enable_redis = false` à App_GKE quelle que soit sa valeur — Chibisafe n'a aucune dépendance envers Redis.
- **Domaine personnalisé activé par défaut.** Contrairement à la plupart des modules, `enable_custom_domain =
  true` est activé par défaut ; définissez `application_domains` pour que le certificat géré s'attache effectivement à un nom d'hôte.
- **Mot de passe administrateur généré.** `enable_api_key = true` par défaut — le compte propriétaire `admin` reçoit un mot de passe aléatoire généré par Secret Manager, nommé par la sortie `chibisafe_api_key_secret_id`. Avec `false`, il utilise le mot de passe amont bien connu `admin` ; ne le désactivez que pour un site inaccessible à quiconque d'autre.
- **Tout l'état réside sous un seul point de montage.** Le point d'entrée crée des liens symboliques pour les répertoires `/app/database`, `/app/uploads` et `/app/logs` de l'image vers des sous-répertoires de l'unique volume persistant (`/data`), migrant ainsi tout contenu pré-rempli par l'image lors du premier démarrage.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region "$REGION" --project "$PROJECT"` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres identifiants sont indiqués dans la section [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Chibisafe {#a-gke-autopilot--the-chibisafe-workload}

Les pods Chibisafe sont planifiés sur Autopilot, qui facture le processeur et la mémoire réellement demandés par les pods. Avec la valeur par défaut `stateful_pvc_enabled = true`, la charge de travail est un **StatefulSet** doté d'une gestion des pods `OrderedReady` et d'un PVC stable par pod — une option plus adaptée qu'un Deployment pour une application SQLite à écrivain unique.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Chibisafe pour accéder aux pods, révisions et événements. Kubernetes Engine → Services & Ingress affiche l'IP externe (le cas échéant).
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" -l app=<application-name>
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment sont gérés Autopilot, la mise à l'échelle et le type de charge de travail (Deployment ou StatefulSet).

### B. Persistent storage — block PVC and Cloud Storage {#b-persistent-storage--block-pvc-and-cloud-storage}

Chibisafe ne possède pas de service de base de données à inspecter — son état (base de données SQLite, fichiers téléchargés et logs) réside entièrement sur le volume persistant monté à `/data`. Par défaut, ce volume est un **PersistentVolumeClaim de blocs** par pod (`stateful_pvc_enabled = true`, 20 Go `standard-rwo`), ce qui garantit aux fichiers SQLite les performances d'E/S à faible latence et conformes à la norme POSIX dont ils ont besoin. Un bucket `storage` **Cloud Storage** est toujours provisionné par `Chibisafe_Common`, mais il n'est monté en tant que volume GCS FUSE que lorsque le PVC StatefulSet est désactivé (`enable_gcs_storage_volume` est évalué à `!stateful_pvc_enabled` dans `main.tf`), évitant ainsi un double montage sur le même chemin.

- **Console :** Kubernetes Engine → Storage (Stockage) → PersistentVolumeClaims pour le PVC ; Cloud Storage → Buckets pour le bucket `storage` toujours créé.
- **CLI :**
  ```bash
  kubectl get pvc -n "$NAMESPACE"
  kubectl exec -n "$NAMESPACE" <pod-name> -- df -h /data
  gcloud storage buckets list --project "$PROJECT" --filter="name~chibisafe"
  ```

Consultez [App_GKE](App_GKE.md) pour en savoir plus sur le cycle de vie des PVC StatefulSet, les options de StorageClass et les détails du montage GCS FUSE.

### C. Secret Manager {#c-secret-manager}

Chibisafe possède un secret généré, un mot de passe administrateur aléatoire, contrôlé par `enable_api_key` (valeur par défaut `true`) : une valeur aléatoire de 24 caractères est stockée dans Secret Manager (suffixe de nom `api-key`) et transmise au pod sous forme de **secret Kubernetes natif** (via `explicit_secret_values`, et non le chemin habituel Secret Manager → SecretSync) injecté en tant que variable d'environnement `ADMIN_PASSWORD`. Le backend de Chibisafe l'utilise pour le compte propriétaire `admin` au lieu de la valeur par défaut amont bien connue. La sortie `chibisafe_api_key_secret_id` nomme le secret.

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~chibisafe"
  gcloud secrets versions access latest --secret=<api-key-secret-name> --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour le modèle d'injection Secret Store CSI / secret natif et la rotation.

### D. Réseau et ingress {#d-networking--ingress}

`enable_custom_domain = true` par défaut, exposant Chibisafe via une passerelle Kubernetes (Gateway) avec un certificat géré par Google une fois que `application_domains` est renseigné. Tant que la passerelle est active, le Service sous-jacent est `ClusterIP`. Avec `enable_custom_domain = false`, `service_type = "LoadBalancer"` fournit une IP externe directe.

- **Console :** Network services → Gateways, ou Load balancing (si `service_type =
  LoadBalancer`) ; VPC network → IP addresses pour l'IP statique réservée.
- **CLI :**
  ```bash
  kubectl get svc,gateway,httproute -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails sur l'IP statique.

### E. Cloud Logging et Monitoring {#e-cloud-logging--monitoring}

Les flux stdout/stderr des pods sont envoyés vers Cloud Logging ; les métriques GKE vont vers Cloud Monitoring. Des tests de disponibilité et des règles d'alerte optionnels sont disponibles mais désactivés par défaut (`uptime_check_config.enabled = false`).

- **Console :** Logging → Logs Explorer ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

Consultez [App_GKE](App_GKE.md) pour les prérequis de joignabilité des tests de disponibilité (uptime-check) et la configuration des alertes.

---

## 3. Comportement de l'application Chibisafe {#3-chibisafe-application-behaviour}

- **Pas de job d'init ou de migration.** Chibisafe gère son propre stockage SQLite ; `Chibisafe_Common` n'injecte aucun job `db-init`/de migration par défaut. La variable `initialization_jobs` est disponible uniquement pour les tâches de chargement de données personnalisées.
- **Déplacement de l'état au premier démarrage.** L'image conserve l'état mutable sous trois répertoires frères dans son WORKDIR — `/app/database` (SQLite), `/app/uploads` (fichiers/miniatures) et `/app/logs`. Le point d'entrée (`entrypoint.sh`) crée un lien symbolique pour chacun d'eux vers un sous-répertoire du montage persistant unique (`/data` par défaut), migrant tout contenu pré-intégré dans l'image vers le volume vide lors du premier démarrage. Cette opération est idempotente lors des redémarrages — les répertoires déjà liés par un lien symbolique ne sont pas modifiés.
- **Compte administrateur.** Au premier démarrage, le backend crée le compte propriétaire `admin`. Avec `enable_api_key = true` (la valeur par défaut), son mot de passe est le `ADMIN_PASSWORD` généré ; avec `false`, il s'agit de la valeur par défaut amont bien connue (`admin`), modifiez-le donc immédiatement. Sur un site existant, le mot de passe est remplacé au démarrage du conteneur uniquement tant que `admin` fonctionne encore ; un mot de passe que vous avez choisi n'est jamais modifié. `ADMIN_PASSWORD` est transmis uniquement au processus backend — le point d'entrée le supprime des environnements du frontal et de Caddy.
- **Pas d'alias de variable d'env pour la BDD.** `database_type = NONE` — il n'y a pas d'injection ou d'alias `DB_HOST`/`DB_USER` à gérer ; SQLite réside entièrement sur le volume `/data`.
- **Processus et ports.** `tini` est le PID 1 ; le point d'entrée (après le déplacement de l'état décrit ci-dessus) démarre trois processus :

  | Processus | Écoute sur | Sert |
  |---|---|---|
  | Caddy | `0.0.0.0:8000` (`container_port`) | Le seul écouteur vers lequel le Service route |
  | Backend chibisafe-server | `127.0.0.1:18000` (boucle locale uniquement) | `/api/*`, `/docs*` |
  | Frontal Next.js | `127.0.0.1:18001` (boucle locale uniquement) | L'interface utilisateur Web |

  Ils sont supervisés en mode **échec rapide (fail-fast)** : si l'un d'eux s'arrête, les autres sont arrêtés et le conteneur s'arrête avec le statut 1, ce qui amène Kubernetes à le redémarrer (préféré à supervisord, qui garderait un conteneur apparemment sain avec un frontal mort).
- **Routage** (Caddyfile `v6.7.0` de l'amont, dans le même ordre) : tout chemin désignant un fichier sous `/data/uploads` est servi directement par Caddy (le backend ne sert pas les uploads en production) ; `/api/*` → backend (l'API REST — voir la sortie `api_url`) ; `/docs*` → backend (la référence OpenAPI Scalar) ; tout le reste → frontal (l'interface Web sur `/`, ex. `/dashboard`, `/login`). Deux écarts par rapport à l'amont : l'en-tête `Host` est préservé, de sorte que les liens de fichiers générés par le backend sont corrects sans définir "Serve uploads from" ; et `X-Forwarded-For`/`X-Real-IP` sont définis sur l'IP client que Caddy résout lui-même (plages de l'équilibreur de charge Google de confiance, sélection stricte la plus à droite), afin qu'un client ne puisse pas les usurper.
- **Frontal → backend.** Le rendu côté serveur du frontal appelle le backend directement sur `BASE_API_URL=http://127.0.0.1:18000`, défini par le point d'entrée ; le navigateur appelle le même origine `/api`.
- **Environnement du conteneur.** `NODE_ENV=production` est la seule valeur par défaut à l'échelle du conteneur ; `HOST`/`HOSTNAME`/`PORT` pour les deux processus Node sont définis par processus par le point d'entrée (`HOSTNAME` doit être surchargé car Kubernetes le définit sur le nom du pod). `PORT` est délibérément laissé non défini par `Chibisafe_Common` ; Caddy revient à `8000`, ce qui correspond à `container_port`.
- **Uploads.** Un service LoadBalancer n'impose aucune limite de taille de corps de requête, de sorte que la taille par défaut des blocs d'upload de Chibisafe (environ 81 Mo) fonctionne telle quelle — contrairement à `Chibisafe_CloudRun`, où la limite de 32 Mio de Cloud Run oblige à la réduire.
- **Mémoire.** Le paramètre `1Gi` par défaut héberge désormais deux processus Node plus Caddy ; cela n'a pas encore été mesuré en conditions réelles — augmentez `memory_limit` si le pod est victime d'une erreur OOM (OOM-killed).
- **Mise à jour d'un déploiement existant.** Une MISE À JOUR d'un déploiement effectué avec la version précédente réservée au backend reconstruit l'image automatiquement (le hachage du contenu du répertoire des scripts change), conserve le port `8000`, supprime la variable d'env `HOST=0.0.0.0` à l'échelle du conteneur (désormais définie par processus) et laisse les données sur le PVC `/data` intactes. `/` passe d'une réponse JSON 404 à l'interface Web.
- **Chemin de santé.** Les sondes de démarrage (startup) et de vivacité (liveness) sont toutes deux des requêtes **HTTP** `GET /api/health` (`startup_probe`/`liveness_probe` par défaut `path = "/api/health"`, correspondant à `Chibisafe_CloudRun`), envoyées via Caddy au backend, qui renvoie un `200 {"status":"yes"}` littéral une fois en service, sans authentification requise — ce dont a également besoin la sonde de santé de la passerelle (reflétant la sonde de vivacité) : exactement 200. `/` est l'interface Web, dont le code d'état relève du choix du frontal plutôt que d'un signal de santé. Les variables de remplacement `health_check_config`/`startup_probe_config` ont désormais également `path = "/api/health"` par défaut mais sont supplantées — le socle récupère les sondes depuis `startup_probe`/`liveness_probe`.
- **Contrainte de mise à l'échelle à écriture unique (single-writer).** `min_instance_count = max_instance_count =
  1` par défaut ; chaque pod StatefulSet possède son propre PVC, de sorte qu'une mise à l'échelle au-delà de 1 sans ré-architecturer le stockage risque de corrompre l'écriture SQLite (split writers).
- **Inspecter la configuration en cours d'exécution :**
  ```bash
  kubectl get pods,pvc -n "$NAMESPACE"
  kubectl exec -n "$NAMESPACE" <pod-name> -- ls -la /app/database /app/uploads /app/logs
  kubectl exec -n "$NAMESPACE" <pod-name> -- env | grep -E 'HOST|NODE_ENV|PORT'
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Chibisafe sont listés ; tous les autres intrants sont hérités de [App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `chibisafe` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Tag d'image `chibisafe/chibisafe-server` ; `latest` est épinglé à `v6.7.0` au moment du build via l'argument de build `CHIBISAFE_VERSION` spécifique à l'application. |
| `enable_api_key` | `true` | Génère une valeur aléatoire dans Secret Manager, injectée sous forme de `ADMIN_PASSWORD` via un secret Kubernetes natif : le premier mot de passe de `admin` au lieu de la valeur par défaut amont. Sur un site existant, il remplace le mot de passe uniquement tant que la valeur par défaut amont fonctionne toujours. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `cpu_limit` | `1000m` | 1 vCPU par défaut. |
| `memory_limit` | `1Gi` | 1 Gio par défaut, partagé par deux processus Node et Caddy ; pas encore mesuré en conditions réelles. |
| `min_instance_count` / `max_instance_count` | `1` / `1` | Maintenir à 1 — Chibisafe est une application SQLite à écriture unique. |
| `container_port` | `8000` | Le port du proxy Caddy. Fixé par `Chibisafe_Common` ; cette variable n'est pas transmise à App_GKE et sa modification n'a aucun effet. |
| `enable_cloudsql_volume` | `false` | Chibisafe n'a pas de base de données Cloud SQL — laissez `false`. |
| `enable_image_mirroring` | `true` | Met en miroir l'image construite dans Artifact Registry. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Interne par défaut ; le chemin Gateway (Groupe 19) constitue la route par défaut vers le trafic externe. |
| `workload_type` | `null` → `StatefulSet` | Résolution automatique, car `stateful_pvc_enabled = true` par défaut. |
| `session_affinity` | `None` | Aucune affinité de client configurée par défaut. |

### Group 7 — StatefulSet / PVC {#group-7--statefulset--pvc}

| Variable | Par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | Obligatoire — SQLite ne tolère pas le verrouillage de fichiers POSIX de GCS FUSE. Résout automatiquement `workload_type` en `StatefulSet`. |
| `stateful_pvc_size` | `20Gi` | Dimensionnez le PVC pour qu'il puisse contenir la base de données SQLite ainsi que l'ensemble des fichiers importés. |
| `stateful_pvc_mount_path` | `/data` | Le point d'entrée crée des liens symboliques pour `/app/database`, `/app/uploads` et `/app/logs` dans ce point de montage. |
| `stateful_pvc_storage_class` | `standard-rwo` | Disque persistant équilibré (Balanced PD) sur SSD ; consomme le quota `SSD_TOTAL_GB` — remplacez-le par `rad-hdd-rwo` (HDD) sur les projets dont le quota est restreint. |
| `stateful_fs_group` | `3000` | Respecte la convention UID 1000 / GID 2000 du chart Helm Chibisafe afin que le PVC dispose des droits d'écriture pour le groupe. |

### Groupe 10 — Observabilité {#group-10--observability}

| Variable | Par défaut | Description |
|---|---|---|
| `startup_probe` / `liveness_probe` | `path = "/api/health"` | Les sondes actives et effectives (transférées vers `App_GKE` dans `main.tf`). Envoyées via le proxy Caddy vers le backend — un chemin littéral `200 {"status":"yes"}`, sans authentification requise. |
| `health_check_config` / `startup_probe_config` | `path = "/api/health"` | Inactives — déclarées uniquement pour la mise en miroir des variables du socle, jamais transférées vers `App_GKE`. Ne comptez pas sur elles pour modifier la sonde déployée. |
| `uptime_check_config` | `enabled = false`, `path = "/api/health"` | Activez-les pour ajouter un test de disponibilité public et une alerte dès que l'endpoint est accessible publiquement. |

### Groupe 14 — Cloud Storage {#group-14--cloud-storage}

| Variable | Par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provisionne le bucket `storage` toujours présent (suffixe `storage`). |
| `gcs_volumes` | `[]` | Points de montage GCS FUSE supplémentaires. Le bucket de stockage Chibisafe est monté automatiquement sur `/data` uniquement lorsque `stateful_pvc_enabled = false` ; avec la valeur par défaut du StatefulSet, il est créé mais laissé non monté pour éviter un double montage sur `/data`. |

### Groupe 15 — Cache Redis {#group-15--redis-cache}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_redis` | `true` (mis en miroir, **inerte**) | Déclaré uniquement pour assurer la parité avec les conventions du socle — `Chibisafe_GKE/main.tf` transmet toujours `enable_redis = false` à App_GKE, quelle que soit cette valeur. Chibisafe n'a aucune dépendance envers Redis. |

### Groupe 19 — Domaine personnalisé, adresse IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Activé par défaut (ce qui est inhabituel parmi les modules) — Gateway Kubernetes + certificat géré. |
| `application_domains` | `[]` | Doit être renseigné pour que le certificat géré puisse se rattacher à un nom d'hôte réel. |
| `reserve_static_ip` | `true` | Adresse IP externe stable lors des redéploiements. |

Tous les autres inputs suivent le comportement standard de [App_GKE](App_GKE.md).

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées en cas de déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Table de correspondances (map) des ClusterIPs pour les services spécifiques aux environnements (stage). |
| `service_external_ip` | IP externe du LoadBalancer (lorsque `service_type = LoadBalancer` et qu'une IP statique est réservée). |
| `service_url` | URL de l'interface web Chibisafe (servie sur `/`). La même adresse sert l'API REST sous `/api`, la référence OpenAPI sur `/docs` ainsi que les fichiers importés par leur nom. Externe si une IP de LoadBalancer est réservée, sinon URL interne au cluster. |
| `api_url` | URL de base de l'API REST (`<service_url>/api`), destinée aux clients d'import et aux scripts ; `GET <api_url>/health` renvoie `200 {"status":"yes"}`. |
| `chibisafe_api_key_secret_id` | ID du secret Secret Manager contenant le premier mot de passe de `admin`. Vide lorsque `enable_api_key = false`. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | État de la surveillance et canaux. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `initialization_jobs` | Noms de tous les jobs d'initialisation personnalisés. |
| `statefulset_name` | Nom du StatefulSet. |
| `cicd_enabled` / `cicd_configuration` | État et détails de la CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build (build trigger). |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État du VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit (audit logging) et état CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et leurs combinaisons* au moment du plan — association de `workload_type = "Deployment"` avec `stateful_pvc_enabled = true`, `quota_memory_*` fournis sous forme d'entiers bruts, `container_port`/`backup_retention_days` hors limites. Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | Critique | Sa désactivation bascule sur un montage GCS FUSE sur `/data`, dont le comportement de verrouillage de fichiers POSIX n'est pas sûr pour SQLite et risque de corrompre la base de données. |
| `stateful_pvc_mount_path` | `/data` | Critique | Les liens symboliques de relocalisation du point d'entrée (`/app/database`, `/app/uploads`, `/app/logs`) sont codés en dur vers ce point de montage ; le modifier sans mettre également à jour l'image rompt la persistance de l'état. |
| `workload_type` | `null` (→ `StatefulSet`) | Critique | Forcer `Deployment` en même temps que `stateful_pvc_enabled = true` échoue au moment du plan ; le forcer via `stateful_pvc_enabled = false` à la place troque l'intégrité de SQLite contre les risques liés à GCS FUSE (voir ci-dessus). |
| `max_instance_count` | `1` | Élevé | Chibisafe est une application SQLite à auteur unique ; un passage à l'échelle au-delà d'1 pod risque de multiplier les auteurs et de corrompre l'état, même si chaque réplica du StatefulSet obtient son propre PVC. |
| `stateful_fs_group` | `3000` | Élevé | Un `fsGroup` non défini ou incorrect laisse le montage du PVC sans accès en écriture pour le groupe correspondant à l'UID du conteneur, provoquant des échecs d'écriture pour la base de données SQLite et les imports. |
| `stateful_pvc_storage_class` | `standard-rwo` (remplacer par `rad-hdd-rwo` en cas de contrainte) | Moyen | Le `standard-rwo` sur SSD consomme le quota strict `SSD_TOTAL_GB` ; une campagne d'applications avec état (stateful) peut l'épuiser. La mise à l'échelle à zéro (scale-to-zero) ne libère **pas** le PVC — seule sa suppression le fait. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Les entiers bruts sont traités comme des octets et bloquent toute planification de pods dans l'espace de noms (uniquement pertinent si `enable_resource_quota = true`). |
| `enable_custom_domain` | `true` avec `application_domains` défini | Moyen | Laissé activé avec un `application_domains` vide, le chemin Gateway/certificat géré n'a aucun nom d'hôte auquel se rattacher. |
| `enable_redis` | n'importe quelle valeur (inerte) | Faible | `main.tf` transmet toujours `enable_redis = false` — la modification de cette variable n'a aucun effet ; ne comptez pas sur elle pour ajouter une connectivité Redis. |
| `container_port` | `8000` (fixe) | Faible | La variable est déclarée pour des raisons de parité de convention mais n'est pas transmise à App_GKE ; sa modification ne change pas le port d'écoute effectif du proxy Caddy. |
| `database_type` / `db_*` variables | `NONE` / inerte | Faible | Chibisafe n'a pas de base de données SQL ; celles-ci n'existent que pour la mise en miroir des variables du socle et sont ignorées silencieusement. |
| `enable_api_key` | `true` | Élevé | Lorsqu'il est désactivé, le compte `admin` démarre avec le mot de passe amont bien connu `admin`, que quiconque peut atteindre le service est en mesure d'utiliser. Des clés d'API par requête sont générées au sein de l'application. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique (autoscaling), ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir d'images — consultez **[App_GKE](App_GKE.md)**. La configuration d'application spécifique à Chibisafe partagée avec la variante Cloud Run est décrite dans le module Chibisafe_Common (`modules/Chibisafe_Common/README.md`).

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Chibisafe sur GKE Autopilot](../labs/Chibisafe_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase.
- [Chibisafe sur Google Cloud Run](Chibisafe_CloudRun.md) — la même application sur Cloud Run, pour les cas où vous avez besoin de l'autre cible de déploiement.
- [Chibisafe Common — Configuration d'application partagée](Chibisafe_Common.md) — la configuration partagée par les deux cibles de déploiement.
