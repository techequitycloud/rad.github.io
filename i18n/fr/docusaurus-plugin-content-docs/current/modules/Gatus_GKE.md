---
title: "Gatus sur GKE Autopilot"
description: "Référence de configuration pour le déploiement de Gatus sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Gatus_GKE.md @ 3ab7d334 sha256:730aa7085ccd -->

# Gatus sur GKE Autopilot {#gatus-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Gatus_GKE.png" alt="Gatus sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Gatus est une page de statut et un moniteur de santé orienté développeur open-source,
sous licence Apache 2.0 et écrit en Go. Il interroge des points de terminaison HTTP,
TCP, DNS, ICMP et autres configurés selon des plannings indépendants par point de
terminaison, évalue des conditions de résultat simples (code d'état, temps de
réponse, contenu du corps de la réponse, expiration du certificat TLS) et sert une
page de statut publique en direct ainsi que des alertes — aucune base de données
externe requise. Ce module déploie Gatus sur **GKE Autopilot** au-dessus du socle
[App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google
Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Gatus et sur la manière
de les explorer et de les exploiter depuis la Google Cloud Console et la ligne de
commande. Pour les mécanismes communs à toute application GKE — Workload Identity,
ingress, mise à l'échelle automatique, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —
référez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Gatus sur RAD, et comment cela se compare {#what-gatus-costs-on-rad-and-how-that-compares}

**L'exécution de Gatus dans votre propre projet Google Cloud coûte environ 40,29 $ US/mois en frais Google Cloud, en plus d'un frais de module RAD unique de 40 crédits** (36 crédits — 10 % de moins — dans un projet géré par RAD). Gatus est une page de statut et un moniteur de contrôle de santé auto-hébergés, orientés développeur (Go). Si vous déployez dans un projet géré par RAD, vous pouvez tout mettre en pause gratuitement et le reprendre plus tard — voir "Mettez-le en pause gratuitement" ci-dessous.

*Gatus est également disponible sur Cloud Run — voir le [guide Cloud Run](Gatus_CloudRun.md) pour l'option moins chère ; ce guide couvre la variante GKE.*

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | **40 crédits** (une seule fois) | **36 crédits** (une seule fois, 10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | ~40,29 $ US/mois, facturé à votre propre compte de facturation Google au prix catalogue | ~70 crédits/jour (~7,00 $ US/jour), mesuré à l'heure au prix catalogue plus la marge de RAD |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | US$/mois (prix catalogue Google, us-central1) |
|---|---|
| Pod GKE Autopilot, 1x vCPU / 0,5 Gio | 34,29 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| Frais de gestion de cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ si c'est votre seul cluster, sinon ~73 |
| **Total** | **40,29 $ US** |

### Comment cela se compare {#how-it-compares}

- Il n'existe pas de version officiellement hébergée/cloud de Gatus à comparer, donc la comparaison honnête se fait avec une infrastructure autogérée, et non avec un SaaS concurrent.
- Un VPS nu dimensionné à environ 1 vCPU / 0,5 Gio — un Hetzner CPX22 (2 vCPU/4 Go, ~24 $ US/mois), un DigitalOcean 2 vCPU/4 Go Droplet (24 $ US/mois), ou le propre Compute Engine e2-standard-2 de GCP (2 vCPU/8 Go, ~49 $ US/mois) — est généralement moins cher que le prix affiché de RAD ; un VPS d'une ou deux tailles inférieures le serait encore plus.
- Ce prix inférieur n'inclut pas le temps de l'administrateur : patcher le système d'exploitation, faire tourner les sauvegardes de base de données, renouveler les certificats TLS et surveiller les temps d'arrêt. Les services Cloud SQL, Secret Manager et de surveillance gérés par RAD le font pour vous, ce qui est le véritable compromis, et non le prix affiché.
- RAD ne prétend pas être moins cher qu'un VPS nu en termes d'argent — ce n'est généralement pas le cas. L'intérêt de RAD est ce qui est géré pour vous.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Gatus s'exécute dans un **projet géré par RAD**, vous pouvez cesser totalement de payer pour celui-ci sans pour autant le détruire. La suppression de ce projet dissocie d'abord sa facturation, puis demande à Google de supprimer définitivement le projet — via la suppression logique récupérable de 30 jours propre à Google. Contrairement à la suppression du module Gatus seul, cette opération ne supprime pas Cloud SQL, les machines virtuelles ni les ressources de calcul une par une : l'ensemble du projet s'arrête simplement et aucun frais n'est facturé pendant cette période, la facturation étant déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions d'utilisation de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, sera opérationnel après sa restauration. Par conséquent, la restauration ne peut pas être considérée comme un moyen fiable de récupérer un projet supprimé. Avant de procéder à la suppression, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application, et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration ainsi que ses données à partir de ces sauvegardes.

La restauration, réalisable dans un délai de 30 jours et uniquement par le propriétaire du projet, consiste à demander à Google d'annuler la suppression du projet et de rattacher son compte de facturation, puis à vous inviter à exécuter un Update sur chaque déploiement pour confirmer que tout est revenu en ordre. Étant donné qu'aucun élément n'a été détruit individuellement, cet Update détecte que les ressources sont déjà présentes : il s'agit d'une vérification et non d'une reconstruction, et un Update ne refacture jamais les frais de module. Les updates sont inclus dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit. Les frais de module de 36 crédits ne sont pas prélevés une seconde fois.

Prérequis : vous devez être propriétaire du projet (et non d'un projet dont RAD gère seulement la facturation), vous devez effectuer vous-même la restauration dans les 30 jours (passé ce délai, Google supprime définitivement le projet), et la restauration est traitée comme la création d'un nouveau projet. Par conséquent, le solde de vos crédits achetés doit toujours respecter le seuil minimal du palier (100 crédits pour le palier sandbox utilisé pour la plupart des études et démos suffisent). Google indique que la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.

Une limite importante : les sauvegardes nocturnes sont écrites dans un bucket situé à l'intérieur du projet, et ce bucket conserve les objets supprimés pendant seulement 7 jours (conformément à la suppression logique Cloud Storage configurée par le module). Ne comptez donc pas sur ces sauvegardes une fois le projet supprimé, même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Gatus et que vous souhaitez conserver ce travail, copiez une sauvegarde en dehors du projet (sur Google Drive ou dans un autre bucket) avant de procéder à la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Si Gatus se trouve dans votre propre projet (ou si plus de 30 jours se sont écoulés sur un projet géré par RAD), la façon d'arrêter
de payer est de supprimer le déploiement et de le redéployer plus tard lorsque vous en aurez à nouveau besoin.

Un redéploiement coûte à nouveau les frais de module (les builds sont inclus) : 40 crédits (4,00 $ US)
dans votre propre projet, ou **36 crédits** sur un projet géré par RAD.

La suppression ne permet d'économiser de l'argent que si Gatus reste inutilisé suffisamment longtemps pour que le coût de redéploiement
soit inférieur à son propre coût d'exécution : environ **4 jours ou plus** d'inactivité dans votre propre projet (par rapport à sa
facture Google Cloud d'environ 40,29 $ US/mois), ou **environ 1 jour ou plus** d'inactivité dans un projet géré par RAD
(par rapport à ses ~70 crédits/jour).

Conservez d'abord les données : les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la
dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur anime une session pour une classe. Chaque participant obtient l'application dans son
  propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur
  finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et
  les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il
  finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que
  personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements
  deviennent la propriété du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire
  ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing Catalog ; radmodules.dev/pricing pour les frais propres à RAD et les estimations de crédits quotidiens ; [documentation de Google sur la suppression/restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restauration.

## 1. Vue d'ensemble {#1-overview}

Gatus s'exécute en tant que charge de travail web Go unique. Le déploiement associe un ensemble délibérément restreint de services Google Cloud — Gatus n'a aucune dépendance propre envers une base de données, un cache ou un stockage d'objets :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Déploiement Go unique, 1 vCPU / 512 MiB par défaut |
| Base de données | **Aucune** | `database_type = "NONE"` ; le magasin d'historique optionnel est un fichier SQLite local, aucun Cloud SQL provisionné |
| Persistance | Disque dédié (par défaut) | Historique SQLite sur `/data/data.db` ; NFS est possible mais déconseillé pour le mode WAL de SQLite de Gatus (voir ci-dessous) |
| Stockage d'objets | **Aucun** | Gatus ne stocke rien dans Cloud Storage |
| Cache / file d'attente | **Aucun** | Pas de Redis ; Gatus n'a aucune dépendance envers un cache ou une file d'attente |
| Secrets | Secret Manager | Aucun secret généré automatiquement ; uniquement `secret_environment_variables` fournis par l'utilisateur |
| Ingress | Cloud Load Balancing | Service LoadBalancer externe ; domaine personnalisé optionnel + certificat géré |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Aucune base de données n'est provisionnée.** `database_type = "NONE"` — Le magasin d'historique optionnel de Gatus est un fichier SQLite local. Les variables liées aux bases de données existent par souci d'exhaustivité, mais restent inactives sauf si vous optez délibérément pour une base de données externe.
- **La configuration est entièrement basée sur des fichiers.** Chaque point de terminaison surveillé, intégration d'alerte et paramètre de stockage réside dans un fichier YAML unique intégré à l'image au moment du build — il n'existe aucune convention de variable d'environnement par paramètre ni d'API de rechargement de configuration à chaud. Modifiez les points de terminaison surveillés en éditant `modules/Gatus_Common/scripts/config.yaml` et en redéployant.
- **Un disque dédié par défaut.** L'historique SQLite sur `/data/data.db` repose sur un disque de 10 GiB et persiste après un redémarrage. Gatus impose en dur le mode de journalisation WAL de SQLite (confirmé en conditions réelles : aucune option de configuration ne le désactive), et la documentation officielle de SQLite indique que le mode WAL n'est pas pris en charge sur les systèmes de fichiers réseau — le NFS comporte donc un réel risque de corruption ici. Le composant `stateful_pvc_enabled = true` de GKE (un véritable périphérique de bloc, et non gcsfuse) constitue par conséquent le choix par défaut, avec `stateful_pvc_storage_class = "rad-hdd-rwo"` (HDD ; l'historique de Gatus ne nécessite pas les IOPS d'un SSD, et le HDD évite le quota régional strict de `SSD_TOTAL_GB`).
- **Réplica unique par défaut** (`min_instance_count = 1`, `max_instance_count = 1`). Plusieurs réplicas interrogeraient chacun indépendamment chaque point de terminaison et dupliqueraient les alertes — il n'existe aucune coordination partagée entre les instances Gatus.
- **Exposé via un Service LoadBalancer** (`service_type = "LoadBalancer"`) afin que la page d'état soit accessible depuis l'extérieur du cluster ; `reserve_static_ip` et `enable_custom_domain` ont tous deux pour valeur par défaut `false`, dans la mesure où Gatus n'intègre aucune URL auto-réféérente dans sa configuration au démarrage — n'activez l'un ou l'autre que si vous avez besoin d'une IP fixe ou d'un nom d'hôte personnalisé.
- **Le point de terminaison de santé est `/health`**, qui renvoie le code HTTP 200 dès que le serveur lie son port.
- **Pour l'exécuter aux côtés de `Gatus_CloudRun` sur le même locataire**, définissez `tenant_id = "gke"` (ainsi que `"cr"` sur la variante Cloud Run) — consultez la recommandation dans `config/deploy.tfvars`. Cela évite les conflits de nommage sur les noms de secrets partagés, les noms de buckets GCS et les topics de rotation.
- **Le contrôle d'accès, le cas échéant, est configuré dans `config.yaml`.** Gatus est livré par défaut avec une page d'état ouverte ; la protection optionnelle par authentification de base (basic-auth) ou OIDC est configurée dans le bloc `security` de `config.yaml` et nécessite un nouveau build.

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Gatus {#a-gke-autopilot--the-gatus-workload}

Les pods Gatus sont planifiés sur Autopilot, qui facture le CPU et la mémoire effectivement
demandés par les pods. Par défaut, la charge de travail est un `StatefulSet` avec un seul réplica et
un disque dédié de 10 Gio pour l'historique des tests.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Gatus pour afficher les pods et les événements. Kubernetes Engine → Services & Ingress affiche l'IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  kubectl get statefulset -n "$NAMESPACE"          # when stateful_pvc_enabled = true
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment sont gérés Autopilot, la mise à l'échelle et
le type de charge de travail (Deployment vs StatefulSet).

### B. Persistence — the SQLite history store {#b-persistence--the-sqlite-history-store}

Gatus n'a **aucune instance Cloud SQL**. Son magasin d'historique optionnel est un fichier
SQLite local situé à l'emplacement `/data/data.db`, intégré à la structure de répertoires de l'image.
Il repose par défaut sur un disque qui lui est propre. Avec `stateful_pvc_enabled = false`, l'historique recommence à
zéro à chaque redémarrage de pod.

- **Bloc PVC du StatefulSet (par défaut) :**
  `stateful_pvc_enabled = true` avec `stateful_pvc_mount_path = "/data"` et
  `stateful_pvc_storage_class = "rad-hdd-rwo"` — un véritable périphérique de bloc par pod héberge
  la base de données d'historique. C'est la seule option de persistance de ce catalogue vérifiée
  et sûre pour le fichier SQLite en mode WAL de Gatus.
- **NFS (Filestore) — à utiliser avec précaution :** `enable_nfs = true` se monte à l'emplacement `/data`,
  mais comporte le risque lié à l'utilisation du mode WAL sur un système de fichiers réseau
  décrit au §1.

- **Console :** Filestore → Instances (NFS) ; Kubernetes Engine → Storage (Stockage) →
  PersistentVolumeClaims (PVC de bloc).
- **CLI :**
  ```bash
  kubectl get pvc -n "$NAMESPACE"                             # StatefulSet PVCs
  kubectl exec -n "$NAMESPACE" <pod> -- ls -l /data           # history store location
  ```

Consultez [App_GKE](App_GKE.md) pour en savoir plus sur les modèles NFS et PVC StatefulSet.

### C. Secret Manager {#c-secret-manager}

Gatus ne génère **aucun** secret au moment du déploiement — il n'y a pas de mot de passe de base de données ou
de clé de chiffrement à gérer. Secret Manager n'est utilisé que si vous fournissez les vôtres via
`secret_environment_variables` (par exemple un `${VAR}` référencé dans
la configuration d'alerte de `config.yaml`).

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Voir [App_GKE](App_GKE.md) pour l'intégration et la rotation de Secret Store CSI.

### D. Réseau et ingress {#d-networking--ingress}

Par défaut, la charge de travail est exposée via une adresse IP externe Cloud Load Balancing par le biais d'un Service de type LoadBalancer. Un domaine personnalisé doté d'un certificat géré par Google et d'une adresse IP statique réservée peuvent tous deux être activés si nécessaire, mais aucun n'est requis pour le bon fonctionnement, car la configuration de Gatus n'intègre aucune URL d'auto-référence.

- **Console :** Network services → Load balancing ; VPC network → IP addresses.
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour plus de détails sur les domaines personnalisés, Cloud CDN et les adresses IP statiques.

### E. Cloud Logging et Monitoring {#e-cloud-logging--monitoring}

Les sorties stdout/stderr des pods sont acheminées vers Cloud Logging ; les métriques GKE sont acheminées vers Cloud Monitoring.
Des tests de disponibilité et des stratégies d'alerte optionnels sont disponibles. Gatus enregistre le résultat de chaque vérification de point de terminaison
(succès/échec, durée) au fur et à mesure de son exécution.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Gatus {#3-gatus-application-behaviour}

- **Pas de configuration de base de données au premier déploiement.** Gatus ne possède pas de base de données externe ni d'étape de migration. Il lit `config.yaml`, initialise son magasin d'historique SQLite (s'il est configuré) et commence à servir immédiatement. Il n'y a pas de job d'initialisation par défaut.
- **L'historique survit à un redémarrage** sur le disque que le module crée par défaut.
- **`imagePullPolicy = Always` pour l'image personnalisée.** App_GKE configure ceci pour les images personnalisées ou mises en miroir, de sorte qu'un re-build et re-déploiement sous un tag inchangé récupère les nouvelles couches plutôt que de servir le cache obsolète d'un nœud.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent `/health`, qui renvoie un code HTTP 200 dès que le serveur écoute sur le port 8080. Vérifiez depuis l'intérieur du cluster :
  ```bash
  kubectl run curl --rm -it --image=curlimages/curl -n "$NAMESPACE" -- \
    curl -s -o /dev/null -w '%{http_code}\n' http://<service-name>.$NAMESPACE.svc.cluster.local/health
  ```
- **Afficher la page d'état** (via l'IP externe) :
  ```bash
  EXTERNAL_IP=$(kubectl get svc <service-name> -n "$NAMESPACE" \
    -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
  curl -s "http://$EXTERNAL_IP/" | head -20
  ```
- **Les modifications de configuration nécessitent un build.** Gatus ne dispose d'aucune interface d'administration ni d'API pour modifier les points de terminaison surveillés. Modifiez `modules/Gatus_Common/scripts/config.yaml` (ajoutez, supprimez ou modifiez les entrées `endpoints`) et redéployez pour appliquer les changements.
- **L'accès est ouvert tant que vous ne le configurez pas.** Par défaut, la page d'état n'a pas d'authentification. Configurez l'authentification de base (basic-auth) ou l'OIDC dans le bloc `security` de `config.yaml` et redéployez pour restreindre l'affichage.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Gatus sont listés ; toutes les autres entrées sont héritées de [App_GKE](App_GKE.md) avec son comportement et ses valeurs par défaut standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(obligatoire)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

### Groupe 2 / 3 — Environnement de déploiement et identité de l'application {#group-2--3--deployment-environment--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court ; définissez `"gke"` pour coexister avec un déploiement `Gatus_CloudRun` sur le même locataire (voir `config/deploy.tfvars`). |
| `application_name` | `gatus` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Tag de version de l'image ; `latest` correspond à une base `v5.36.0` épinglée. Épinglez `v5.x.y` en production. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définir sur `false` pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `custom` | `custom` build l'image enveloppe via Cloud Build ; `prebuilt` déploie une image directement. |
| `min_instance_count` | `1` | Nombre minimal de réplicas (GKE ne prend pas en charge la mise à l'échelle à zéro). |
| `max_instance_count` | `1` | **Maintenir à 1** — chaque réplica interrogerait indépendamment chaque point de terminaison et dupliquerait les alertes. |
| `container_resources` | `{ cpu_limit="1000m", memory_limit="512Mi" }` | CPU/mémoire par pod. |
| `container_port` | `8080` | Gatus écoute sur le port 8080. |
| `container_protocol` | `http1` | HTTP/1.1 par défaut. |
| `workload_type` | `Deployment` | Avec le disque (par défaut), le module utilise un `StatefulSet`, quelle que soit la valeur définie ici. |
| `enable_cloudsql_volume` | `false` | Désactivé — Gatus n'a pas de base de données. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image Gatus dans Artifact Registry. |

### Groupe 5 — Identity-Aware Proxy (IAP) {#group-5--identity-aware-proxy-iap}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Exiger la connexion Google. **Bloque la consultation sans authentification.** Nécessite `iap_oauth_client_id` / `_secret`. |

> Une personne autorisée à accéder à une application via IAP passe également la connexion Google des autres applications protégées par IAP dans le même projet :
> n'en prévoyez qu'une par projet, ou les mêmes personnes pour toutes. Plus d'informations dans [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Substitutions pour les références de style `${VAR}` dans `config.yaml`, pas des remplacements par paramètre. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager (facultatif ; aucun requis). |

### Groupe 6 — Cluster GKE {#group-6--gke-cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `gke_cluster_name` | `""` | Laisser vide pour découvrir automatiquement le cluster Services_GCP. |
| `service_type` | `LoadBalancer` | Gatus est une page de statut publique, donc cela est par défaut à `LoadBalancer`. |
| `session_affinity` | `None` | Définissez `ClientIP` si vous mettez à l'échelle les réplicas et que vous souhaitez un client épinglé. |

### Group 7 — StatefulSet (durable check history) {#group-7--statefulset-durable-check-history}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | Un disque dédié pour l'historique des tests, activé par défaut. Le seul choix durable qui convient à la façon dont Gatus écrit son fichier SQLite. |
| `stateful_pvc_size` | `10Gi` | Taille du stockage PVC par pod. |
| `stateful_pvc_mount_path` | `/data` | Chemin de montage ; correspond au répertoire `storage.path` intégré dans `config.yaml`. |
| `stateful_pvc_storage_class` | `rad-hdd-rwo` | Disque dur (HDD) par défaut, d'une classe compatible avec les instantanés (snapshots) nécessaires à la sauvegarde nocturne (le type `standard` natif de GKE ne l'est pas) — le stockage d'historique de Gatus n'a pas besoin des IOPS d'un SSD, ce qui évite d'épuiser le quota strict `SSD_TOTAL_GB`. |

### Groupe 9 — Politiques de fiabilité {#group-9--reliability-policies}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protéger la disponibilité pendant les mises à niveau de nœuds. |
| `pdb_min_available` | `1` | Nombre minimum de pods disponibles pendant les perturbations volontaires. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe_config` | HTTP `/health` | Sonde de démarrage. Gatus devient sain en quelques secondes. |
| `health_check_config` | HTTP `/health` | Sonde de vivacité. |
| `uptime_check_config` | désactivé | Test de disponibilité Cloud Monitoring facultatif. |

### Groupe 13 / 14 — Système de fichiers et Cloud Storage {#group-13--14--filesystem--cloud-storage}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | Montage d'historique durable facultatif. **Attention :** comporte un risque WAL-sur-système-de-fichiers-réseau — préférez `stateful_pvc_enabled`. |
| `nfs_mount_path` | `/data` | Chemin de montage NFS ; correspond au `storage.path` intégré de Gatus. |
| `storage_buckets` | `[]` | Non requis — Gatus n'utilise pas de stockage d'objets. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Gatus n'a pas de base de données externe ; laissez `NONE`. |
| `application_database_name` / `application_database_user` | `gatus` | Inerte à moins qu'une base de données externe ne soit délibérément activée. |

### Groupe 15 — Cache Redis {#group-15--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Non requis — Gatus n'a pas de dépendance Redis. |

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `false` | Provisionner un Ingress pour un nom d'hôte personnalisé + certificat géré. Désactivé par défaut — le service `LoadBalancer` offre déjà une accessibilité externe. |
| `application_domains` | `[]` | Noms d'hôtes à servir. |
| `reserve_static_ip` | `false` | Désactivé par défaut — Gatus n'intègre aucune URL auto-référente, il n'y a donc aucune raison de réserver une IP stable pour le bon fonctionnement. |

Toutes les autres entrées suivent le comportement standard de [App_GKE](App_GKE.md).

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de
localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel la charge de travail s'exécute. |
| `service_cluster_ip` | ClusterIP intra-cluster. |
| `stage_service_cluster_ips` | Mappage des ClusterIP pour les services spécifiques à chaque étape. |
| `service_external_ip` | IP externe du LoadBalancer. |
| `service_url` | URL pour atteindre Gatus. |
| `database_instance_name` / `database_name` / `database_user` | Identifiants de base de données — vides pour le moteur `NONE` par défaut. |
| `database_password_secret` / `database_host` / `database_port` | Champs de point de terminaison de base de données — inutilisés pour `NONE`. |
| `storage_buckets` | Buckets Cloud Storage créés (aucun par défaut). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut et canaux de surveillance. |
| `initialization_jobs` / `db_import_job` | Noms des jobs de configuration et d'importation (aucun par défaut). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster/la charge de travail est prêt. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et statut CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au plan.** Ce module transmet sa configuration au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* lors du plan — IAP sans identifiants OAuth, `enable_cloudsql_volume = true` avec `database_type = "NONE"`, `min_instance_count > max_instance_count`, `quota_memory_*` sans unités binaires. La variante GKE applique elle-même ces garde-fous via `validation.tf`. Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée. La plupart des erreurs ci-dessous sont donc détectées en amont plutôt que lors du apply ou à l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `enable_nfs` (pour un historique durable) | Préférer plutôt `stateful_pvc_enabled` | Critique | Gatus intègre en dur le mode journal SQLite WAL, que la documentation officielle de SQLite indique comme non pris en charge sur les systèmes de fichiers réseau ; un historique sur NFS risque une corruption silencieuse avec le temps. |
| `stateful_pvc_mount_path` | `/data` | Élevé | Monter le PVC ailleurs que dans le répertoire `storage.path` intégré de Gatus entraîne la persistance du mauvais chemin et l'historique reste éphémère. |
| `stateful_pvc_storage_class` | `rad-hdd-rwo` (HDD) | Moyen | La valeur par défaut basée sur SSD (`standard-rwo`) consomme le quota `SSD_TOTAL_GB` régional, qui est restreint, pour une charge de travail qui n'a pas besoin d'IOPS SSD. |
| `max_instance_count` | `1` | Élevé | Un passage à une échelle supérieure à 1 amène chaque réplica à interroger indépendamment chaque point de terminaison, ce qui duplique les notifications d'alerte sans aucune coordination entre les instances. |
| `enable_cloudsql_volume` | `false` | Élevé | Configurer `true` avec `database_type = "NONE"` lance un sidecar Auth Proxy sans aucune instance à joindre — rejeté par le garde-fous au plan. |
| `enable_iap` | uniquement si authentification obligatoire | Élevé | IAP exige une connexion Google pour chaque requête, ce qui empêche de consulter la page de statut sans être authentifié. |
| `min_instance_count` | `1` | Élevé | GKE exige un min ≥ 1 ; le garde-fous de validation rejette les valeurs invalides, et 0 ne laisserait aucun pod pour servir la page de statut. |
| Bloc Gatus `security` dans `config.yaml` | À configurer si la page comporte des noms de points de terminaison sensibles | Moyen | Si laissé par défaut, la page de statut (y compris tous les noms de points de terminaison configurés et leur historique de disponibilité) est visible publiquement par quiconque dispose de l'IP externe. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Des entiers bruts sont interprétés comme des octets et bloquent la planification de tous les pods dans l'espace de noms. |
| `enable_pod_disruption_budget` | `true` | Moyen | La désactivation permet à GKE d'expulser tous les pods simultanément pendant la maintenance. |
| `application_version` | Épingler `v5.x.y` en prod | Faible | `latest` pointe vers une base épinglée (`v5.36.0`) ; épinglez explicitement pour contrôler les mises à niveau. |

---

Pour le comportement du socle référencé tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, Ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_GKE](App_GKE.md)**. La configuration d'application spécifique à Gatus partagée avec la variante Cloud Run est décrite dans **[Gatus_Common](Gatus_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Gatus sur GKE Autopilot](../labs/Gatus_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Gatus sur Google Cloud Run](Gatus_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Gatus Common — Configuration d'application partagée](Gatus_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Headscale sur GKE Autopilot](Headscale_GKE.md), [TechnitiumDNS sur GKE Autopilot](TechnitiumDNS_GKE.md), [AdGuard Home sur GKE Autopilot](AdGuardHome_GKE.md) dans la solution **Réseau Zero-trust et DNS**.
