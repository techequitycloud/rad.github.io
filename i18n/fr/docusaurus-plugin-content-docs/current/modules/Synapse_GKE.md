---
title: "Synapse sur GKE Autopilot"
description: "Référence de configuration pour déployer Synapse sur GKE Autopilot avec le module RAD — variables, architecture, mise en réseau et exploitation."
---

<!-- translated-from: docs/modules/Synapse_GKE.md @ cd6b5825 sha256:0539250b357d -->

# Synapse sur GKE Autopilot {#synapse-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Synapse_GKE.png" alt="Synapse on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Synapse est le serveur d'accueil [Matrix](https://matrix.org/) de référence : le serveur Python open source sous licence Apache 2.0 pour le protocole Matrix, un standard ouvert pour la communication en temps réel fédérée et décentralisée (chat sécurisé et VoIP). Ce module déploie Synapse sur **GKE Autopilot** au-dessus du socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure Google Cloud et Kubernetes partagée. Les utilisateurs se connectent au serveur d'accueil à l'aide d'un client Matrix tel que l'application web [Element](https://element.io/).

Ce guide se concentre sur les services cloud utilisés par Synapse ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, trafic entrant, mise à l'échelle automatique, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — veuillez vous reporter au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Synapse sur RAD, et comment cela se compare {#what-synapse-costs-on-rad-and-how-that-compares}

**Le module Synapse sur GKE Autopilot de RAD coûte environ 149,81 $ US par mois dans un projet Google Cloud personnel, avec des frais de module uniques de 175 crédits (17,50 $ US, ou 157,5 crédits dans un projet géré par RAD, soit 10 % de moins).** Il s'agit de l'option la plus économique des deux façons d'exécuter Synapse sur RAD — le [module Cloud Run](Synapse_CloudRun.md) fait tourner le même homeserver pour environ 180,87 $ US par mois, maintenu en permanence en service avec des frais de module proportionnellement plus élevés. GKE se justifie ici car un homeserver de messagerie fédéré doit rester joignable en continu, et les pods Autopilot remplissent cette fonction à moindre coût qu'une instance Cloud Run toujours active. Si vous n'avez besoin d'un homeserver qu'occasionnellement — pour une communauté éphémère ou une fédération de test —, un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires au lieu d'en payer l'inactivité. Voir **Pause it for free**, ci-dessous. Les chiffres sont arrêtés au 8 octobre 2026 ; les sources sont répertoriées à la fin de cette section.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 175 crédits (17,50 $ US au prix de la recharge) | 157,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation, environ **149,81 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **141 crédits par jour**, environ 4 230 par mois (environ 423 $ US au prix de la recharge ; estimé à partir des prix catalogue Google, et incluant les frais de cluster) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

10 crédits coûtent 1 $ US pour une recharge unique, et moins pour un plan mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas un deuxième ensemble de ces éléments.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 2x vCPU / 4 Gio | 79,35 $ US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5,00 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ US |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ si c'est votre seul cluster, sinon ~73 $ |
| **Total** | **149,81 $ US** |

### Comment cela se compare {#how-it-compares}

- L'offre hébergée d'Element pour Matrix (Element Server Suite) ne publie pas de prix — les niveaux Enterprise et Sovereign sont sur devis uniquement — donc aucun chiffre vérifié n'est mentionné ici.
- Une comparaison autogérée, dimensionnée pour un serveur de messagerie fédéré toujours joignable : une machine GCP Compute Engine e2-standard-2 (2 vCPU / 8 Go) coûte environ 49 $/mois, tandis qu'une instance 2 vCPU / 4 Go chez Hetzner ou DigitalOcean coûte environ 24 $/mois — avant d'ajouter une base de données managée, des sauvegardes, TLS et le travail continu de maintenance et de surveillance 24h/24 d'un service exposé à la fédération, que Cloud SQL, Secret Manager et la surveillance de RAD prennent en charge pour vous.
- Synapse est l'un des modules les plus lourds de cette famille car il doit rester joignable en continu pour la fédération ; les pods GKE Autopilot y gèrent cette charge de manière plus économique que la variante Cloud Run toujours active, ce qui explique entièrement pourquoi ce guide coûte moins cher que son équivalent.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Synapse s'exécute dans un projet géré par RAD pour vous, la suppression de l'ensemble du projet délie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet — la suppression logicielle récupérable de 30 jours de Google. Contrairement à la suppression d'un module, cela ne supprime pas Cloud SQL, la VM NFS ou la ressource de calcul une par une : l'ensemble du projet s'arrête simplement, et rien n'est facturé pendant qu'il attend, car la facturation est déjà déliée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, dans les 30 jours et uniquement par le propriétaire du projet, demande à Google de récupérer le projet et de rattacher son compte de facturation, puis vous demande d'exécuter une mise à jour sur chaque déploiement pour confirmer que tout est revenu. Comme rien n'a été détruit individuellement, cette mise à jour trouve les mêmes ressources déjà présentes — c'est une vérification, pas une reconstruction, et une mise à jour ne facture jamais les frais de module à nouveau. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), donc une restauration ne coûte normalement aucun crédit.

Ce qu'il faut : vous devez être propriétaire du projet (pas un projet dont RAD gère uniquement la facturation), vous devez le restaurer vous-même dans les 30 jours — après cela, Google le supprime définitivement — et la restauration est admise comme la création d'un nouveau projet, donc votre solde de crédits achetés doit toujours dépasser le seuil du palier (100 crédits pour le palier sandbox qui convient à la plupart des utilisations d'étude/démo). Google indique que la plupart des services sont de nouveau pleinement fonctionnels dans les 36 heures suivant une restauration.

Une réelle lacune : les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression douce Cloud Storage, telle que configurée par le module). Ne comptez donc pas dessus une fois le projet supprimé, même si le projet lui-même reste récupérable pendant 30 jours. Si vos salons et votre historique de messages vous importent, copiez une sauvegarde en dehors (vers Google Drive ou un bucket extérieur au projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois la fenêtre de restauration de 30 jours expirée, l'alternative consiste à supprimer purement et simplement Synapse pour le redéployer ultérieurement. Un nouveau redéploiement entraîne à nouveau des frais de module (les builds sont inclus) — 175 crédits (17,50 $ US) dans votre propre projet, ou 157,5 crédits dans un projet géré par RAD.

La suppression ne permet de faire des économies que si Synapse serait autrement resté inutilisé assez longtemps pour amortir ce coût de redéploiement par rapport à son propre coût de fonctionnement journalier — par rapport au total personnel ci-dessus (environ 4,99 $ US par jour), cela représente environ 4 jours ou plus, ou environ 2 jours ou plus dans un projet géré par RAD (141 crédits par jour). L'essentiel du coût de fonctionnement provient ici du pod GKE, de la base de données et du serveur de fichiers NFS ; ils ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, de sorte que supprimer Synapse alors qu'un autre élément partage le projet n'économise que la part de calcul propre à cette application.

Conservez d'abord les données : les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde avant de la supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les propres frais de RAD et les estimations de crédits quotidiens ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restauration. La page de tarification d'Element Server Suite liste les niveaux mais pas de chiffres publiés, donc aucun prix concurrent n'est mentionné.

## 1. Vue d'ensemble {#1-overview}

Synapse s'exécute sous la forme d'une charge de travail Web Python. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pods Python, 2 vCPU / 4 GiB par défaut, au moins 1 réplica |
| Base de données | Cloud SQL pour PostgreSQL 15 | Requis — Synapse ne prend pas en charge MySQL ; la base de données **doit** utiliser la collation `C` |
| Stockage d'objets | Cloud Storage | Un bucket de données dédié provisionné automatiquement |
| Fichiers persistants | NFS (Filestore) | Clé de signature + dépôt de médias sous le répertoire de données ; activé par défaut |
| Secrets | Secret Manager | Secret partagé d'enregistrement auto-généré ; mot de passe de la base de données |
| Ingress | Cloud Load Balancing | LoadBalancer externe, domaine personnalisé facultatif + certificat géré |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire, avec l'interclassement (collation) `C`.** Le moteur est figé par la couche applicative partagée, et le job `db-init` du premier apply crée la base de données avec `LC_COLLATE='C' LC_CTYPE='C'` — Synapse refuse de démarrer avec tout autre interclassement.
- **Synapse gère son propre schéma.** Il n'y a pas de job de migration séparé ; Synapse crée et met à jour son propre schéma automatiquement à chaque démarrage.
- **Le script de démarrage écrit `homeserver.yaml` et la clé de signature une seule fois**, sur le disque partagé `/data`.
  Il ne crée jamais de nouvelle clé pour un site comportant des comptes : si la clé est absente, ou si un site connu possède une
  base de données vide, Synapse ne démarre pas, rien n'est modifié et le journal indique quoi restaurer. Pour
  poursuivre intentionnellement avec une nouvelle clé, définissez `SYNAPSE_NEW_SIGNING_KEY = "true"` dans `environment_variables`.
- **Définissez `server_name` avant le premier déploiement.** C'est le domaine présent dans chaque ID utilisateur
  (`@user:server_name`) et dans la fédération. Le `matrix.local` par défaut ne fonctionne que comme un serveur
  privé. Un site avec des comptes conserve son nom ; une valeur différente est alors ignorée, avec une mention dans les logs.
- **Le port du conteneur et toutes les sondes doivent être configurés sur 8008.** L'écouteur client + fédération de Synapse est défini sur `8008` dans la configuration générée ; le port du conteneur et les sondes de démarrage/de vivacité/de disponibilité (readiness) Kubernetes doivent tous cibler `8008`, faute de quoi le pod ne devient jamais Ready, même si le homeserver est sain.
- **Au moins 1 réplica est maintenu.** GKE ne passe pas à l'échelle zéro, ce qui convient à un homeserver fédéré qui doit rester joignable. Un objet PodDisruptionBudget assure sa disponibilité lors des mises à niveau des nœuds.
- **L'affinité de session est définie sur `ClientIP` par défaut.** Elle maintient les requêtes d'un client sur le même pod.
- **Redis n'est pas utilisé.** Synapse exécute un seul processus principal entièrement soutenu par PostgreSQL.
- **L'administrateur est créé avant que le site ne soit public.** Sur un site sans aucun compte, le
  script de démarrage crée `admin` avec le mot de passe généré issu du secret Secret Manager se terminant par
  `-superuser-password`. Personne ne peut s'inscrire. Créez d'autres utilisateurs en tant qu'administrateur, ou avec
  `register_new_matrix_user` et le secret partagé d'inscription.
- **Une seule instance.** Plusieurs processus principaux Synapse sur une même base de données l'endommagent, le module n'en
  exécute donc toujours qu'un seul ; `max_instance_count` n'a aucun effet.
- **Adresses des visiteurs.** Les limites de connexion utilisent l'adresse enregistrée par Google, de sorte qu'un visiteur ne peut pas
  l'usurper pour bloquer d'autres personnes. Les logs de Synapse sont envoyés vers Cloud Logging.


---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Synapse {#a-gke-autopilot--the-synapse-workload}

Les pods Synapse sont planifiés sur Autopilot, qui facture le CPU et la mémoire effectivement demandés par les pods. L'autoscaling horizontal de pods (Horizontal Pod Autoscaling) dimensionne le déploiement entre les nombres minimal et maximal de réplicas.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Synapse pour afficher les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche l'IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail (Deployment ou StatefulSet) sont gérés.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Synapse stocke tout l'état du homeserver (comptes, salons, événements, clés d'appareils, état de la fédération) dans une instance gérée Cloud SQL for PostgreSQL 15. Les pods y accèdent de manière privée via le sidecar **Cloud SQL Auth Proxy** sur une boucle locale `127.0.0.1` ; aucune IP publique n'est exposée. Lors du premier déploiement, un Job `db-init` crée la base de données de l'application **avec l'interclassement `C`** et l'utilisateur applicatif.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  # Verify the mandatory collation:
  #   SELECT datname, datcollate, datctype FROM pg_database WHERE datname = '<db-name>';
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret Secret Manager contenant le mot de passe
sont tous affichés dans les [Sorties](#5-outputs). Pour le modèle de connexion, les sauvegardes automatisées et la rotation des mots de passe, voir [App_GKE](App_GKE.md).

### C. Cloud Storage et le répertoire de données persistant {#c-cloud-storage--the-persistent-data-directory}

Un bucket de données **Cloud Storage** dédié est provisionné automatiquement. L'état d'exécution propre de Synapse — `homeserver.yaml`, les substitutions `conf.d`, la **clé de signature** et le dépôt de médias — réside dans le répertoire de données (`SYNAPSE_DATA_DIR = /data`), adossé au volume NFS (Filestore) monté au chemin de montage configuré.

- **Console :** Cloud Storage → Buckets ; Filestore → Instances.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  kubectl get pvc -n "$NAMESPACE"          # if using a StatefulSet PVC
  ```

Voir [App_GKE](App_GKE.md) pour les options CMEK et les montages GCS Fuse.

### D. Secret Manager {#d-secret-manager}

Un **secret partagé d'enregistrement** est généré automatiquement et stocké dans Secret Manager ; il prend en charge `register_new_matrix_user` pour la création de comptes hors bande. Le mot de passe de la base de données est géré séparément par le socle. Les secrets sont matérialisés dans l'espace de noms via le pilote Secret Store CSI.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~synapse"
  kubectl get secrets -n "$NAMESPACE"
  ```

Voir [App_GKE](App_GKE.md) pour l'intégration et la rotation de Secret Store CSI.

### E. Réseau et ingress {#e-networking--ingress}

Par défaut, la charge de travail est exposée via une IP de Cloud Load Balancing externe. Le trafic des clients Matrix et de la fédération nécessite une accessibilité publique. Un domaine personnalisé avec un certificat géré par Google (le domaine doit correspondre à `server_name`) peut être activé, et une adresse IP statique peut être réservée pour que l'adresse survive aux redéploiements.

- **Console :** Services réseau → Équilibrage de charge ; Réseau VPC → Adresses IP.
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails des adresses IP statiques.

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les flux stdout/stderr des pods vers Cloud Logging ; les métriques GKE et Cloud
SQL vers Cloud Monitoring. Des tests de disponibilité et des politiques
d'alerte facultatifs sont disponibles.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Synapse {#3-synapse-application-behaviour}

- **Configuration de la base de données lors du premier apply.** Un Job `db-init` exécute `db-init.sh` en utilisant `postgres:15-alpine`. Il se connecte via le Cloud SQL Auth Proxy et crée de manière idempotente le rôle applicatif et la base de données **avec l'interclassement `C`** (`LC_COLLATE='C' LC_CTYPE='C' TEMPLATE template0`). Le job peut être relancé en toute sécurité.
- **Pas de job de migration — schéma autogéré.** Synapse crée et met à jour son schéma à chaque démarrage, de sorte que la mise à niveau de la version de l'application applique les modifications de schéma sans étape de migration séparée.
- **Le script de démarrage écrit `homeserver.yaml` et la clé de signature une seule fois**, sur le disque partagé `/data`.
  Il ne crée jamais de nouvelle clé pour un site comportant des comptes : si la clé est absente, ou si un site connu possède une
  base de données vide, Synapse ne démarre pas, rien n'est modifié et le journal indique quoi restaurer. Pour
  poursuivre intentionnellement avec une nouvelle clé, définissez `SYNAPSE_NEW_SIGNING_KEY = "true"` dans `environment_variables`.
- **Définissez `server_name` avant le premier déploiement.** C'est le domaine présent dans chaque ID utilisateur
  (`@user:server_name`) et dans la fédération. Le `matrix.local` par défaut ne fonctionne que comme un serveur
  privé. Un site avec des comptes conserve son nom ; une valeur différente est alors ignorée, avec une mention dans les logs.
- **Le port du conteneur et les sondes doivent être sur le port 8008.** Le port du conteneur du Deployment et les sondes de démarrage, de vivacité (liveness) et de disponibilité (readiness) ciblent tous `8008` ; une incohésion signifie que la sonde atteint un port inactif et que le pod ne passe jamais à l'état Ready.
- **Chemin de santé.** Les sondes utilisent par défaut `/` sur le port 8008 — Synapse y sert une page d'accueil non authentifiée ; `/health` (qui renvoie `OK`) fonctionne également comme chemin de sonde. Confirmez que l'API client est opérationnelle avec `GET /_matrix/client/versions` :
  ```bash
  EXTERNAL_IP=$(kubectl get svc -n "$NAMESPACE" \
    -o jsonpath='{.items[?(@.spec.type=="LoadBalancer")].status.loadBalancer.ingress[0].ip}')
  curl -s "http://${EXTERNAL_IP}/_matrix/client/versions"
  ```
- **L'administrateur est créé avant que le site ne soit public.** Sur un site sans aucun compte, le
  script de démarrage crée `admin` avec le mot de passe généré issu du secret Secret Manager se terminant par
  `-superuser-password`. Personne ne peut s'inscrire. Créez d'autres utilisateurs en tant qu'administrateur, ou avec
  `register_new_matrix_user` et le secret partagé d'inscription.
- **Créer d'autres utilisateurs** avec le même outil depuis l'intérieur d'un pod :
  ```bash
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- \
    register_new_matrix_user -c /data/homeserver.yaml -u alice -a http://localhost:8008
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement de la même manière que sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Synapse sont répertoriés ; tous les autres paramètres d'entrée sont hérités de [App_GKE](App_GKE.md) avec son comportement et ses valeurs par défaut standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | E-mails ayant accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources pour le suivi des coûts/propriétés. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `synapse` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_display_name` | `Synapse Helpdesk` | Nom explicite. |
| `application_version` | `latest` | Tag d'image Synapse ; épinglez une version spécifique (ex. : `v1.167.1`) en production. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_port` | `8008` | Écouteur client + fédération de Synapse. Les sondes doivent correspondre à cette valeur. |
| `min_instance_count` | `1` | Nombre minimal de réplicas ; maintenir à 1 pour que le homeserver reste toujours joignable pour la fédération. |
| `max_instance_count` | `5` | Aucun effet : le module n'exécute toujours qu'une seule instance. |
| `server_name` | `matrix.local` | Domaine présent dans chaque ID utilisateur. Définissez-le avant le premier déploiement. |
| `enable_cloudsql_volume` | `true` | Sidecar Cloud SQL Auth Proxy pour les connexions. |
| `container_image_source` | `custom` | Build personnalisé léger `FROM matrixdotorg/synapse`. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image de base Synapse dans Artifact Registry. |
| `enable_vertical_pod_autoscaling` | `false` | VPA pour l'ajustement automatique des requêtes. |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres supplémentaires non secrets. Les valeurs de base `SYNAPSE_*` sont définies automatiquement. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence de notification de rotation de Secret Manager. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | IP externe pour le trafic client Matrix + fédération. |
| `workload_type` | `null` (auto) | `Deployment` ou `StatefulSet` ; lorsqu'il n'est pas défini, résout vers `Deployment` sauf si `stateful_pvc_enabled = true` (auquel cas `StatefulSet`). |
| `session_affinity` | `ClientIP` | Le routage persistant (sticky) maintient un client sur le même pod. |
| `network_tags` | `["nfsserver"]` | Requis lorsque `enable_nfs = true`. Non affiché dans le formulaire : ce paramètre n'a aucun effet, le cluster détermine lui-même les tags de ses machines. |
| `termination_grace_period_seconds` | `60` | Secondes à attendre après SIGTERM avant SIGKILL. |
| `enable_network_segmentation` | `false` | Créer des ressources Kubernetes NetworkPolicy. |

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` (off) | Activer les modèles de PVC (PVC templates) — utile pour donner une persistance par pod à la clé de signature et aux médias. |
| `stateful_pvc_size` | `10Gi` | Taille de stockage du PVC par pod. |
| `stateful_pvc_mount_path` | `/data` | Chemin de montage du conteneur pour le PVC (le répertoire de données de Synapse). |
| `stateful_pvc_storage_class` | `standard-rwo` | Kubernetes StorageClass pour les PVC. |
| `stateful_headless_service` | `null` (auto) | Créer un service sans tête pour des noms DNS de pod stables. |
| `stateful_pod_management_policy` | `null` (→ `OrderedReady`) | Ordre de création des pods. |
| `stateful_update_strategy` | `null` (auto) | Stratégie de mise à jour (`RollingUpdate` ou `OnDelete`). |

### Groupe 9 — Politiques de fiabilité {#group-9--reliability-policies}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protéger la disponibilité pendant les mises à niveau de nœuds. |
| `pdb_min_available` | `1` | Nombre minimal de pods disponibles pendant les perturbations volontaires. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/health` sur 8008, délai initial de 60 s | Sonde de démarrage (startup). Laissez le temps au schéma de premier démarrage de s'initialiser. |
| `liveness_probe` | HTTP `/health` sur 8008, délai initial de 60 s | Sonde de vivacité (liveness). |
| `uptime_check_config` | désactivé | Test de disponibilité Cloud Monitoring facultatif. |
| `alert_policies` | `[]` | Politiques d'alerte métrique facultatives. |

### Groupe 11 — Jobs et tâches planifiées {#group-11--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laissez vide pour utiliser le job intégré : `db-init` (base de données avec collation C + rôle). |
| `cron_jobs` | `[]` | CronJobs Kubernetes planifiés. |
| `additional_services` | `[]` | Services sidecar ou auxiliaires déployés aux côtés de Synapse. |

### Groupe 12 — CI/CD et intégration GitHub {#group-12--cicd--github-integration}

Intégration standard App_GKE Cloud Build / Cloud Deploy — voir [App_GKE](App_GKE.md).
Entrées clés : `enable_cicd_trigger`, `github_repository_url`, `github_token`,
`enable_cloud_deploy`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | NFS persistant pour le répertoire de données (clé de signature + médias). |
| `nfs_mount_path` | `/data` | Chemin de montage à l'intérieur du conteneur. |

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Créer les buckets GCS configurés. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Buckets à provisionner — la valeur par défaut crée le bucket de données dédié. |
| `gcs_volumes` | `[]` | Montages de volume GCS Fuse via le pilote CSI. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(défini)_ | Politique de nettoyage d'Artifact Registry. |

### Groupe 15 — Redis {#group-15--redis}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Synapse utilise une file d'attente/cache basée sur PostgreSQL — laisser `false` à moins d'externaliser. |
| `redis_host` / `redis_port` / `redis_auth` | `""` / `6379` / `""` | Point de terminaison Redis (uniquement en cas d'externalisation). |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_database_name` | `synapse` | Nom de la base de données PostgreSQL. Immuable après le premier déploiement. |
| `application_database_user` | `synapse` | Utilisateur de la base de données de l'application. Immuable après le premier déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `enable_auto_password_rotation` | `false` | Rotation du mot de passe de la base de données sans interruption de service. |
| `rotation_propagation_delay_sec` | `90` | Secondes à attendre après la rotation avant de redémarrer les pods. |

### Groupe 17 — Sauvegarde et maintenance {#group-17--backup--maintenance}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; augmenter à 30–90 pour la production/conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | restore options | Restaurer une sauvegarde lors du déploiement, uniquement dans une base de données vide. Remettez à `false` par la suite. |
| `backup_uri` | `""` | Inutilisé. L'importation lit `backup_file`, un nom de fichier dans le bucket de sauvegardes. |

### Groupe 18 — Scripts SQL personnalisés {#group-18--custom-sql-scripts}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — exécuter du SQL à partir d'un bucket GCS après le provisionnement. Voir
[App_GKE](App_GKE.md).

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionner un Ingress pour les noms d'hôtes personnalisés + certificat géré (doit correspondre à `server_name`). |
| `application_domains` | `[]` | Noms d'hôtes à servir. |
| `reserve_static_ip` | `true` | IP externe stable sur les redéploiements. |
| `network_tags` | `["nfsserver"]` | Tags de pare-feu ; `nfsserver` requis pour NFS. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les tags de ses machines. |

### Groupe 20 — Identity-Aware Proxy (IAP) {#group-20--identity-aware-proxy-iap}

> **Avertissement :** L'activation d'IAP nécessite une authentification d'identité Google pour **toutes** les requêtes entrantes, y compris la fédération Matrix et les clients externes. N'activez IAP que pour les homeservers privés réservés aux administrateurs qui ne se fédèrent pas.

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Exiger une connexion Google en amont de Synapse. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Requis lorsque IAP est activé (sensible). |

> Une personne autorisée à accéder à une application protégée par IAP réussit également la connexion Google des autres applications protégées par IAP dans le même projet :
> n'en prévoyez qu'une par projet, ou les mêmes personnes pour toutes. Plus de détails dans [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Groupe 21 — Cloud Armor {#group-21--cloud-armor}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attacher une politique Cloud Armor (WAF) au backend Ingress. |
| `admin_ip_ranges` | `[]` | CIDR autorisés à un accès privilégié. |
| `cloud_armor_policy_name` | `default-waf-policy` | Nom de la politique. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend GKE Ingress (utile pour les médias). |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées en cas de déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel la charge de travail s'exécute. |
| `service_cluster_ip` | ClusterIP intra-cluster. |
| `stage_service_cluster_ips` | Mappage des ClusterIP pour les services spécifiques à l'étape. |
| `service_external_ip` | IP externe du LoadBalancer (lorsqu'une IP statique est réservée). |
| `api_url` | URL pour joindre Synapse. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` | Nom de la base de données de l'application. |
| `database_user` | Utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (127.0.0.1 via le proxy d'authentification) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | État et canaux de surveillance. |
| `initialization_jobs` / `db_import_job` | Noms des jobs de configuration et d'importation (facultatif). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `cicd_configuration` | État et détails CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et état CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (nom d'utilisateur : admin). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment du plan (plan-time) — une réplique de lecture sans sa base principale, IAP sans identités autorisées, un runtime `gen1` avec des montages NFS/GCS, un intervalle `redis_port`/`backup_retention_days` hors limites, ou une mémoire ResourceQuota sans suffixe d'unité binaire. Une configuration non valide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `server_name` | Votre domaine, avant le premier déploiement | Critique | Il est présent dans chaque ID utilisateur et ne peut pas être modifié sur un site comportant des comptes. `matrix.local` ne peut pas se fédérer. |
| Persistance de la clé de signature (`enable_nfs`) | `true` | Critique | Sans un `/data` persistant, les imports sont perdus et Synapse ne redémarre pas après un redémarrage. |
| Collation de la base de données (`db-init`) | `C` (automatique) | Critique | Synapse refuse de démarrer avec toute collation non-`C` ; ne pas contourner le job `db-init`. |
| `application_database_name` / `application_database_user` | Définir une fois | Critique | Immuable après le premier déploiement ; le renommage recrée la base de données/l'utilisateur et détruit toutes les données. |
| `enable_backup_import` | `false` sauf restauration | Critique | L'activation sans un `backup_file` valide fait échouer le job d'importation. |
| `container_port` / port de sonde | `8008` | Critique | Les sondes sur tout autre port atteignent un port inactif et le pod ne passe jamais à l'état Ready, même si Synapse est sain. |
| Chemin de sonde | `/` (par défaut) ou `/health` | Critique | Pointer une sonde vers un chemin d'API Matrix authentifié renvoie 401/403 et le pod ne passe jamais à l'état Ready. |
| `container_resources.memory_limit` | `4Gi` (≥ 2 GiB) | Critique | En deçà de 2 GiB, Synapse subit des plantages OOM sous une charge réelle de salons et de fédération. |
| `min_instance_count` | `1` | Critique | GKE exige un minimum de 1 ; maintenir à 1 garantit que le homeserver est toujours joignable pour la fédération. |
| `session_affinity` | `ClientIP` | Critique | Sans persistance des connexions, les requêtes d'un client se dispersent entre les pods, ce qui perturbe les connexions de synchronisation longue durée. |
| `enable_cloudsql_volume` | `true` | Élevé | Le sidecar Auth Proxy est requis pour la connectivité PostgreSQL ; sa désactivation est bloquée par une règle de validation au moment du plan. |
| `enable_iap` | uniquement pour les serveurs privés | Élevé | IAP bloque la fédération et les clients externes ; à utiliser uniquement pour les déploiements réservés aux administrateurs. |
| Mise à jour progressive sur les pods adossés à NFS | `Recreate` (automatique) | Critique | Deux pods utilisant le même répertoire de données et la même base de données peuvent entrer en conflit ; le socle utilise `Recreate` pour les applications adossées à NFS. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Les entiers bruts sont des octets et bloquent toute planification de pod dans l'espace de noms. |
| `enable_pod_disruption_budget` | `true` | Moyen | La désactivation permet à GKE d'expulser tous les pods simultanément pendant la maintenance. |
| `backup_retention_days` | `7` (augmenter pour la production) | Moyen | Trop court pour la rétention de conformité. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, Ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_GKE](App_GKE.md)**. La configuration d'application spécifique à Synapse partagée avec la variante Cloud Run est décrite dans **[Synapse_Common](Synapse_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Synapse sur GKE Autopilot](../labs/Synapse_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase.
- [Synapse sur Google Cloud Run](Synapse_CloudRun.md) — la même application sur Cloud Run, si vous avez besoin de l'autre cible de déploiement.
- [Synapse Common — Configuration d'application partagée](Synapse_Common.md) — la configuration partagée par les deux cibles de déploiement.
