---
title: "Grafana sur GKE Autopilot"
description: "Référence de configuration pour déployer Grafana sur GKE Autopilot avec le module RAD — variables, architecture, réseau et exploitation."
---

<!-- translated-from: docs/modules/Grafana_GKE.md @ 3ab7d334 sha256:248177875eab -->

# Grafana sur GKE Autopilot {#grafana-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Grafana_GKE.png" alt="Grafana sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Grafana est la plateforme open-source d'observabilité et d'analyse de référence, utilisée par plus de 10 millions d'utilisateurs au sein d'organisations telles que la NASA, le CERN et Goldman Sachs. Elle fournit des tableaux de bord unifiés, des alertes et de la visualisation pour les métriques, les logs et les traces provenant de plus de 100 sources de données. Ce module déploie Grafana sur **GKE Autopilot** au-dessus du socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Grafana et sur la manière de les explorer et de les exploiter depuis la Google Cloud Console et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Grafana sur RAD, et comparaison {#what-grafana-costs-on-rad-and-how-that-compares}

**L'exécution d'un pod Grafana sur GKE Autopilot dans votre propre projet Google Cloud coûte environ 96,70 $/mois en frais Google Cloud**, en plus de frais de module RAD uniques de 75 crédits facturés une fois au moment du déploiement. Grafana est inhabituel dans cette liste car il dispose de son propre SaaS hébergé officiel, géré par Grafana Labs elle-même, ce qui permet une comparaison directe plutôt qu'une comparaison générique. Dans un projet géré par RAD, les frais de module tombent à 67,5 crédits (10 % de moins) et le coût d'exécution est mesuré à l'heure en crédits au lieu d'être facturé directement par Google — voir [Mettez-le en pause gratuitement](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous pour le seul avantage géré par RAD qu'un VPS auto-hébergé ne peut égaler — ou voir le [guide Cloud Run](Grafana_CloudRun.md) pour l'option à moindre coût.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module (une seule fois) | 75 crédits | 67,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | 96,70 $/mois, facturé par Google au prix catalogue | ~121 crédits/jour, mesuré au prix catalogue plus la marge de RAD |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | US$/mois (prix catalogue Google, us-central1) |
|---|---|
| Pod GKE Autopilot, 1x vCPU / 2 Gio | 39,68 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ |
| Frais de gestion de cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ si c'est votre seul cluster, sinon ~73 $ |
| **Total** | **96,70 $** |

*Les frais de gestion de cluster GKE sont exclus du total ci-dessus car ils sont partagés entre toutes les applications GKE du projet — 0 $ si c'est la seule, sinon environ 73 $/mois répartis entre le nombre d'applications que vous exécutez.*

### Comparaison {#how-it-compares}

- **Le niveau gratuit de Grafana Cloud est de 0 $/mois** (limité en utilisation, rétention de 14 jours), et son niveau payant le plus bas, **Pro, commence à 19 $/mois en tant que frais de plateforme** plus des frais basés sur l'utilisation (par exemple, les métriques facturées à partir de 6,50 $ par 1 000 séries au-delà de l'allocation incluse) — vérifié sur la page de tarification de Grafana, le 8 octobre 2026.
- Le coût d'exécution du projet propre à RAD ici comprend les tableaux de bord plus une base de données Postgres dédiée pour l'état propre de Grafana, que les niveaux hébergés de Grafana Cloud intègrent dans leur tarification d'utilisation au lieu de les facturer comme une instance Cloud SQL distincte.
- Une alternative VPS autogérée, dimensionnée à ce module : Hetzner CPX22 (2 vCPU/4 Go) coûte environ 24 $/mois, un Droplet DigitalOcean 2 vCPU/4 Go coûte le même prix de 24 $/mois, et un GCP Compute Engine e2-standard-2 (2 vCPU/8 Go) coûte environ 49 $/mois — moins cher que le niveau Pro de Grafana Cloud ou la pile gérée de RAD en prix affiché, mais sans sauvegardes gérées ni correctifs inclus.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

C'est l'avantage principal d'un projet géré par RAD, et cela ne coûte rien lorsqu'il est en pause.
Supprimer un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer
directement le projet — il s'agit de la suppression logique (soft delete) récupérable de 30 jours propre à Google. Contrairement à la suppression d'un seul module, cela ne supprime **pas** Cloud SQL, une quelconque machine virtuelle ou la ressource de calcul une par une : l'ensemble du projet s'arrête simplement, et rien n'est facturé pendant cette période d'attente, la facturation étant déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; il ne faut donc pas compter sur la restauration comme méthode de récupération d'un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, dans un délai de 30 jours et réalisable uniquement par le propriétaire du projet, demande à Google de rétablir le projet et rattache son compte de facturation, puis vous demande d'exécuter Update sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucun élément n'a été détruit individuellement, cet Update détecte que les mêmes ressources sont déjà présentes — il s'agit d'une vérification, non d'une reconstruction, et un Update ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Ce que cela implique : vous devez être propriétaire du projet (et non un projet pour lequel RAD gère seulement la facturation), vous devez effectuer vous-même la restauration dans les 30 jours — passé ce délai, Google supprime définitivement le projet — et la restauration est assimilée à la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours atteindre le seuil minimal du palier (100 crédits pour le palier sandbox utilisé pour la plupart des études et démos suffisent). Google indique que la plupart des services fonctionnent de nouveau pleinement dans les 36 heures suivant une restauration.

Une véritable lacune : les sauvegardes nocturnes sont écrites dans un bucket situé à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois le projet supprimé — même si le projet lui-même est récupérable pendant 30 jours. Si vous avez personnalisé Grafana et que vous souhaitez conserver ce travail, copiez une sauvegarde en dehors (sur Google Drive ou dans un bucket externe au projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois que 30 jours se sont écoulés sur un projet géré par RAD, il n'y a pas de pause gratuite —
la suppression supprime les ressources définitivement, et ramener Grafana signifie redéployer à partir de
zéro. Cela coûte 75 crédits (les frais de module ; les builds sont inclus).

La suppression ne permet d'économiser de l'argent que si Grafana reste inutilisé assez longtemps pour compenser ce
coût de redéploiement par rapport à son propre coût d'exécution — pour Grafana, c'est environ 3 jours ou
plus. La majeure partie de ce coût d'exécution est généralement la base de données (et, lorsque ce module en utilise une, la VM de serveur de fichiers partagé ou le cluster GKE) — ceux-ci ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, donc la suppression de cette application alors que quelque chose d'autre partage le projet n'économise que sa propre part de calcul.

Conservez d'abord les données : les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui,
donc copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

Sessions de lab, pour la formation : un formateur anime une session pour une classe. Chaque participant obtient
l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation
définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne.
Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.

Environnements gérés, pour les sociétés de conseil : un partenaire exécute l'application pour un client à partir d'un
portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible,
la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le
partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR,
par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les frais propres à RAD et les estimations de crédits quotidiens ; [documentation de Google sur la suppression/restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les affirmations de pause/restauration ; [https://grafana.com/pricing/](https://grafana.com/pricing/) pour les chiffres de Grafana Cloud cités ci-dessus, vérifiés le 8 octobre 2026.

## 1. Vue d'ensemble {#1-overview}

Grafana s'exécute comme une charge de travail web Go. Le déploiement relie un ensemble ciblé de
services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pods Go, 1 vCPU / 2 Gio par défaut, autoscaling horizontal |
| Base de données | Cloud SQL pour PostgreSQL 15 | Requis — Grafana nécessite une base de données relationnelle ; SQLite est dangereux pour les déploiements multi-pods |
| Stockage d'objets | Cloud Storage | Un bucket `grafana-data` provisionné automatiquement |
| Stockage partagé optionnel | Filestore (NFS) | Désactivé par défaut ; activer pour partager des tableaux de bord ou des plugins entre les réplicas |
| Cache optionnel | Redis | Désactivé par défaut ; peut être activé pour le stockage de session |
| Secrets | Secret Manager | Mot de passe de la base de données géré par le socle ; identifiants administrateur injectés via variable d'environnement |
| Ingress | Cloud Load Balancing | LoadBalancer externe, domaine personnalisé optionnel + certificat géré |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est requis.** Grafana persiste les tableaux de bord, les utilisateurs, les alertes et
  l'état des plugins dans une base de données relationnelle. SQLite utilise un verrouillage de fichiers qui échoue en cas
  d'écritures multi-pods concurrentes ; le module force PostgreSQL.
- **`GF_DATABASE_TYPE=postgres` est injecté automatiquement.** Sans cela, Grafana
  revient à SQLite même lorsque toutes les autres variables `GF_DATABASE_*` sont présentes.
- **Aucun job d'initialisation de base de données n'est nécessaire.** Grafana migre automatiquement son schéma au premier
  démarrage, donc aucun job Kubernetes `db-init` n'est requis.
- **`stateful_fs_group = 472`.** Grafana s'exécute en tant que UID/GID 472 ; cela garantit que le
  conteneur peut écrire sur les montages PVC de StatefulSet sans erreurs de permission.
- **NFS est désactivé par défaut.** Activez-le lorsque plusieurs réplicas doivent partager
  des plugins Grafana ou des tableaux de bord personnalisés sur un système de fichiers partagé.
- **Redis est désactivé par défaut.** Grafana ne nécessite pas Redis pour sa fonction principale ;
  activez-le uniquement lorsque la cohérence du stockage de session sur de nombreux réplicas est
  requise.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Grafana {#a-gke-autopilot--the-grafana-workload}

Les pods Grafana sont planifiés sur Autopilot, qui facture le CPU/la mémoire que les pods
demandent réellement. L'autoscaling horizontal des pods dimensionne le déploiement entre les
nombres minimum et maximum de réplicas.

- **Console :** Kubernetes Engine → Charges de travail → sélectionnez la charge de travail Grafana pour voir
  les pods, les révisions et les événements. Kubernetes Engine → Services et Ingress affiche l'IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

Voir [App_GKE](App_GKE.md) pour la gestion d'Autopilot, de la mise à l'échelle et du type de charge de travail
(Déploiement vs StatefulSet).

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Grafana stocke toutes les données applicatives (tableaux de bord, utilisateurs, organisations, règles d'alerte, état des plugins) dans une instance Cloud SQL pour PostgreSQL 15 gérée. Les pods y accèdent de manière privée via le sidecar **Cloud SQL Auth Proxy** sur un socket Unix, de sorte qu'aucune adresse IP publique n'est exposée. Grafana migre automatiquement son schéma au démarrage — aucun job d'initialisation distinct n'est requis.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les flags et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, le nom de la base de données, l'utilisateur et le secret Secret Manager contenant le mot de passe sont tous affichés dans les [Sorties](#5-outputs). Pour le modèle de connexion, les sauvegardes automatisées et la rotation des mots de passe, consultez [App_GKE](App_GKE.md).

### C. Cloud Storage {#c-cloud-storage}

Un bucket **Cloud Storage** `grafana-data` dédié est provisionné automatiquement par
Grafana_Common. Le compte de service de la charge de travail se voit accorder l'accès. Des buckets GCS
supplémentaires peuvent être déclarés via `storage_buckets`, et des volumes GCS Fuse peuvent être montés
dans les pods via `gcs_volumes`.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<grafana-data-bucket>/    # bucket name is in the Outputs
  ```

Voir [App_GKE](App_GKE.md) pour GCS Fuse, les options CMEK et les politiques de cycle de vie.

### D. Filestore (NFS) — optional {#d-filestore-nfs--optional}

Lorsque `enable_nfs = true`, un partage NFS **Filestore** est provisionné et monté dans les
pods. Cela s'avère utile lorsque plusieurs réplicas doivent partager des plugins Grafana ou des
modèles de tableau de bord personnalisés sur un système de fichiers partagé. Le NFS est désactivé par défaut car
l'état persistant de Grafana réside dans PostgreSQL et non sur le système de fichiers local.

- **Console :** Filestore → Instances.
- **CLI :**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  # Confirm the share is mounted inside a pod:
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- df -h | grep -i nfs
  ```

### E. Secret Manager {#e-secret-manager}

Le mot de passe de la base de données est stocké sous forme de secret Secret Manager et injecté dans les pods au
moment de l'exécution (runtime). Il en va de même pour le premier mot de passe administrateur de Grafana, que le module génère (voir la section 3 ci-dessous).

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Le nom du secret du mot de passe de la base de données se trouve dans les [Sorties](#5-outputs). Consultez
[App_GKE](App_GKE.md) pour en savoir plus sur l'intégration et la rotation de Secret Store CSI.

### F. Réseau et ingress {#f-networking--ingress}

La charge de travail est exposée via une adresse IP externe de Cloud Load Balancing. `enable_custom_domain`
utilise par défaut `true`, ce qui provisionne un Ingress Kubernetes avec un certificat géré par Google pour
les noms d'hôtes dans `application_domains` ; une IP statique est réservée par défaut afin que l'adresse
survive aux redéploiements.

- **Console :** Network services → Load balancing ; VPC network → IP addresses.
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et
les détails concernant les IP statiques.

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les sorties stdout/stderr des pods sont acheminées vers Cloud Logging ; les métriques GKE et Cloud SQL sont acheminées vers Cloud
Monitoring. Grafana expose `/api/health` comme point de terminaison de santé, ciblé par les sondes de
démarrage et de vivacité, et optionnellement par un contrôle de disponibilité de Cloud Monitoring.

- **Console :** Logging → Explorateur de logs ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Grafana {#3-grafana-application-behaviour}

- **Migration de schéma au démarrage.** Grafana se connecte à PostgreSQL et applique toutes les
  migrations de schéma en attente au premier démarrage. Aucun job d'initialisation de base de données
  séparé n'est nécessaire. La sonde de démarrage (startup) accorde une tolérance totale d'environ 150 secondes
  pour les migrations du premier démarrage (`initial_delay_seconds=30`, `failure_threshold=12`, `period_seconds=10`).
- **Identifiant administrateur.** Le module génère le mot de passe de l'utilisateur `admin`, le conserve dans Secret Manager et le
  transmet à Grafana, qui ne l'utilise que lors de la première création de l'utilisateur. Une nouvelle version du secret ne modifie pas le
  mot de passe d'un site existant : modifiez-le dans Grafana. Pour lire le premier mot de passe :
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~admin-password"
  gcloud secrets versions access latest --secret=<name from the list> --project "$PROJECT"
  ```
- **La clé pour les mots de passe enregistrés dans les sources de données.** Grafana les chiffre dans sa base de données.
  - **Un nouveau site** utilise sa propre clé. Le module la génère et la conserve dans le secret nommé par la sortie
    `data_key_secrets`. Elle ne figure pas dans une sauvegarde. Conservez sa valeur là où vous conservez des copies de vos sauvegardes, et fournissez-la
    à un site que vous restaurez lors de son premier déploiement : `restore_data_keys = { GRAFANA_OWN_KEY = "..." }`. Avec une autre
    clé, Grafana ne démarre pas et ses journaux indiquent quelle clé est manquante.
  - **Un site créé avant cette version** conserve la clé intégrée à l'image publique de Grafana, identique sur chaque
    installation, car ses mots de passe y étaient stockés. Quiconque peut lire sa base de données ou une sauvegarde de celle-ci peut y
    accéder. Limitez donc les personnes autorisées à lire la base de données, le bucket de sauvegardes et chaque copie de sauvegarde, et attribuez
    à chaque source de données un compte disposant uniquement de droits de lecture. Une sauvegarde d'un tel site peut être restaurée sur n'importe quel site.
  - Les journaux du conteneur indiquent à chaque démarrage laquelle des deux est utilisée (`[grafana-key]`). Le choix est
    enregistré une seule fois dans la base de données (table `rad_grafana_key`) : ne le modifiez pas manuellement.
  - À partir de la version 12.4, Grafana dispose d'une seconde clé, pour les jetons tels que ceux de Git Sync, également dotée d'une valeur intégrée à
    l'image publique. Un site disposant de sa propre clé utilise également celle-ci ici, sauf si un élément était déjà stocké sous la clé intégrée ;
    les journaux l'indiquent alors. Un site qui a conservé la clé intégrée la conserve également ici : ne stockez pas de jeton Git Sync
    sur un tel site.
  - Ne définissez pas `GF_SECURITY_SECRET_KEY` sur un site qui possède déjà des sources de données : leurs mots de passe ne pourront alors plus être lus
    et la page n'en indique pas la raison. Supprimer à nouveau ce paramètre rétablit la situation, **sauf** si quelqu'un a exécuté
    `grafana cli admin secrets-migration re-encrypt` ou `re-encrypt-data-keys` entre-temps. Ces commandes n'utilisent
    pas l'ancienne clé, les mots de passe sont alors perdus et doivent être saisis à nouveau.
- **`GF_DATABASE_TYPE` est injecté automatiquement.** Le module force
  `GF_DATABASE_TYPE=postgres` dans l'environnement. Ne surchargez pas cela dans
  `environment_variables`.
- **PVC StatefulSet.** Lorsque `stateful_pvc_enabled = true`, chaque pod obtient un
  PVC dédié monté sur `/var/lib/grafana`. `stateful_fs_group = 472` garantit que
  Grafana (UID/GID 472) peut écrire sur ce chemin. Inspecter l'état des PVC :
  ```bash
  kubectl get pvc -n "$NAMESPACE"
  kubectl describe pvc -n "$NAMESPACE"
  ```
- **Point de terminaison de santé.** Les sondes de démarrage et de vivacité ciblent toutes deux `/api/health`, qui
  renvoie HTTP 200 lorsque Grafana et sa connexion à la base de données sont opérationnels.
- **Aucun job planifié requis.** Contrairement aux applications axées sur des campagnes, Grafana n'a
  pas de CronJobs obligatoires. Des jobs cron optionnels (par ex. exportation d'instantanés, nettoyage) peuvent être
  ajoutés via `cron_jobs`.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls
les paramètres spécifiques ou notables pour Grafana sont listés ; toutes les autres entrées sont
héritées de [App_GKE](App_GKE.md) avec son comportement standard et ses valeurs par défaut.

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
| `application_name` | `grafana` | Nom de base des ressources. Ne le modifiez pas après le premier déploiement. |
| `application_display_name` | `Grafana Dashboards` | Nom convivial affiché dans la console. |
| `application_description` | `Grafana observability platform on GKE Autopilot` | Annotation décrivant la charge de travail. |
| `application_version` | `13.4.1` | Tag de version de l'image Grafana ; incrémentez-le pour déployer une nouvelle version. Le premier démarrage d'une version plus récente migre la base de données (le passage de 11.4.0 à 13.4.1 est testé) ; le retour en arrière s'effectue via une sauvegarde réalisée au préalable. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définir `false` pour provisionner uniquement l'infrastructure. |
| `container_resources` | `{ cpu_limit="1000m", memory_limit="2Gi" }` | Limites CPU/mémoire et requêtes optionnelles pour le conteneur Grafana. |
| `min_instance_count` | `1` | Nombre minimum de réplicas. Garder ≥ 1 pour éviter les démarrages à froid pour l'évaluation des alertes. |
| `max_instance_count` | `5` | Nombre maximum de réplicas (plafond de l'autoscaler). |
| `container_port` | `3000` | Grafana écoute sur le port 3000. |
| `enable_cloudsql_volume` | `true` | Sidecar Cloud SQL Auth Proxy pour les connexions socket. |
| `enable_vertical_pod_autoscaling` | `false` | Laisser Autopilot ajuster automatiquement les requêtes de ressources. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image Grafana dans Artifact Registry avant le déploiement. |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres `GF_*` supplémentaires non secrets. `GF_DATABASE_TYPE=postgres` est injecté automatiquement — ne le surchargez pas. |
| `secret_environment_variables` | `{}` | Correspondance variable d'env → nom du secret Secret Manager. Le mot de passe administrateur s'y trouve déjà. Ne définissez pas `GF_SECURITY_SECRET_KEY` sur un site doté de sources de données, voir la section 3. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Mode d'exposition du Service. |
| `session_affinity` | `None` | Tourniquet (round-robin) par défaut — Grafana est sans état avec PostgreSQL. |
| `workload_type` | `null` | Se résout automatiquement en `StatefulSet` lorsque `stateful_pvc_enabled = true`. |
| `network_tags` | `['nfsserver']` | Balises de nœud/pod ; `nfsserver` est requis pour la connectivité NFS si le NFS est activé. Non affiché dans le formulaire : ce paramètre n'a aucun effet, le cluster détermine lui-même les balises de ses machines. |

### Groupe 7 — Configuration du StatefulSet {#group-7--statefulset-configuration}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Activer les modèles PVC pour la persistance des données locales. La définition de `true` sélectionne automatiquement `StatefulSet`. |
| `stateful_pvc_size` | `10Gi` | Taille de stockage par PVC. |
| `stateful_pvc_mount_path` | `/var/lib/grafana` | Répertoire de données par défaut de Grafana — monter les PVC ici. |
| `stateful_pvc_storage_class` | `standard-rwo` | Kubernetes StorageClass pour les PVC. |
| `stateful_fs_group` | `472` | `fsGroup` au niveau du pod — doit être `472` pour que Grafana (UID/GID 472) puisse écrire sur les montages PVC. |
| `stateful_headless_service` | `null` | Créer un Service headless pour des entrées DNS de pod stables. |
| `stateful_pod_management_policy` | `null` | Ordre de création des pods `OrderedReady` ou `Parallel`. |
| `stateful_update_strategy` | `null` | `RollingUpdate` ou `OnDelete`. |

### Groupe 8 — Quota de ressources {#group-8--resource-quota}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_resource_quota` | `false` | Limiter les nombres de CPU/mémoire/objets de l'espace de noms. |
| `quota_memory_requests` / `quota_memory_limits` | `""` | **Doit utiliser des unités binaires (`4Gi`, `8192Mi`)** — les entiers nus sont lus comme des octets et bloquent la planification. |

### Groupe 9 — Politiques de fiabilité {#group-9--reliability-policies}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protéger la disponibilité pendant les mises à niveau de nœuds. |
| `pdb_min_available` | `1` | Nombre minimum de pods disponibles pendant les interruptions volontaires. |
| `enable_topology_spread` | `false` | Répartir les pods sur plusieurs zones pour une haute disponibilité. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe_config` | `/api/health`, délai de 15s, 12 échecs | Sonde HTTP vers le point de terminaison de santé de Grafana. |
| `health_check_config` | `/api/health`, délai de 30s, 3 échecs | Sonde de vivacité Kubernetes. |
| `uptime_check_config` | désactivé | Contrôle de disponibilité Cloud Monitoring optionnel ciblant `/api/health`. |
| `alert_policies` | `[]` | Politiques d'alerte métrique optionnelles. |

### Groupe 11 — Jobs et tâches planifiées {#group-11--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide — Grafana migre automatiquement son schéma au démarrage. |
| `cron_jobs` | `[]` | CronJobs Kubernetes planifiés optionnels (par exemple, exportation de snapshots). |
| `additional_services` | `[]` | Services sidecar ou auxiliaires déployés aux côtés de Grafana. |

### Groupe 12 — CI/CD et intégration GitHub {#group-12--cicd--github-integration}

Intégration standard Cloud Build / Cloud Deploy pour App_GKE — voir [App_GKE](App_GKE.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape dispose de sa propre base de données, de ses propres buckets et fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | Volume Filestore partagé — activer lorsque plusieurs réplicas doivent partager des plugins ou des modèles de tableau de bord. |
| `nfs_mount_path` | `/mnt/nfs` | Chemin de montage à l'intérieur du conteneur. |

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provisionner les buckets GCS déclarés dans `storage_buckets`. |
| `storage_buckets` | `[]` | Buckets supplémentaires à provisionner (le bucket `grafana-data` est toujours créé par Grafana_Common). |
| `gcs_volumes` | `[]` | Montages de volume GCS Fuse via CSI. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 15 — Cache Redis {#group-15--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Activer Redis pour le stockage de session. Désactivé par défaut — non requis pour la fonction principale de Grafana. |
| `redis_host` | `""` | Point de terminaison Redis. Laisser vide pour utiliser l'IP du serveur NFS lorsque NFS est activé. |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis optionnel (sensible). |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixe — ne pas modifier ; PostgreSQL est requis. |
| `application_database_name` | `grafana` | Nom de la base de données. Immuable après le premier déploiement. |
| `application_database_user` | `grafana` | Utilisateur de l'application. Immuable après le premier déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `enable_postgres_extensions` | `false` | Activer l'installation des extensions PostgreSQL. |
| `postgres_extensions` | `[]` | Liste des extensions à installer (par exemple `['pg_trgm']`). |
| `enable_auto_password_rotation` | `false` | Rotation du mot de passe de la base de données sans interruption de service. |

### Groupe 17 — Sauvegarde et maintenance {#group-17--backup--maintenance}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisé (UTC). |
| `backup_retention_days` | `7` | Rétention ; augmentez à 30–90 pour la production ou la conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | restore options | Restaurer une sauvegarde pendant le déploiement, uniquement dans une base de données vide. Remettez à `false` ensuite. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site vers lequel vous restaurez : la clé du site qui a effectué la sauvegarde, voir la section 3. |

### Groupe 18 — Scripts SQL personnalisés {#group-18--custom-sql-scripts}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — exécuter du SQL à partir d'un bucket GCS après le provisionnement. Voir
[App_GKE](App_GKE.md).

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionner Ingress pour les noms d'hôtes personnalisés + certificat géré. |
| `application_domains` | `[]` | Noms d'hôtes à servir. |
| `reserve_static_ip` | `true` | IP externe stable sur les redéploiements. |

### Groupe 20 — Identity-Aware Proxy (IAP) {#group-20--identity-aware-proxy-iap}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Exiger une connexion Google devant Grafana. Fortement recommandé pour les déploiements internes. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Personnes autorisées à accéder. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Requis lorsque l'IAP est activé (sensible). |
| `iap_support_email` | `""` | Affiché sur l'écran de consentement OAuth. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

> Une personne autorisée à accéder à une application protégée par IAP passe également la connexion Google des autres applications protégées par IAP dans le même projet :
> n'en prévoyez qu'une par projet, ou les mêmes personnes pour toutes. Plus d'informations dans [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Groupe 21 — Cloud Armor {#group-21--cloud-armor}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attacher une politique Cloud Armor (WAF) au backend Ingress. |
| `admin_ip_ranges` | `[]` | CIDR autorisés à un accès privilégié. |
| `cloud_armor_policy_name` | `default-waf-policy` | Nom de la politique. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend Ingress GKE. |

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
| `service_external_ip` | IP LoadBalancer externe (quand une IP statique est réservée). |
| `service_url` | URL pour accéder à Grafana. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` | Nom de la base de données de l'application. |
| `database_user` | Utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (127.0.0.1 via l'Auth Proxy) / port. |
| `storage_buckets` | Buckets Cloud Storage créés (inclut le bucket `grafana-data`). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut et canaux de surveillance. |
| `initialization_jobs` / `db_import_job` | Noms du job de configuration et du job d'import (optionnel). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails de la CI/CD. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut du VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation des audits et statut CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (nom d'utilisateur : admin). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur par défaut judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| Admin password | généré par le module | Info | Dans Secret Manager ; lisez-le là-bas pour la première connexion, puis modifiez-le dans Grafana. |
| `GF_AUTH_ANONYMOUS_ENABLED` (via `environment_variables`) | `false` (default) | Critique | Définir sur `"true"` expose tous les tableaux de bord sans authentification. |
| `database_type` | `POSTGRES_15` | Critique | PostgreSQL est requis ; remplacer par SQLite entraîne une perte de données à chaque redémarrage de pod. |
| `application_database_name` / `_user` | défini une fois | Critique | Immuable après le premier apply ; le renommage recrée la base de données / l'utilisateur et détruit les données. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | Activer sans un `backup_file` valide fait échouer le job d'import. |
| `quota_memory_requests` / `_limits` | unités binaires | Critique | Des entiers bruts sont des octets et bloquent toute planification. |
| `GF_SERVER_ROOT_URL` (via `environment_variables`) | laisser non défini | Moyen | Le module fournit à Grafana l'adresse du site pour les liens dans les alertes, les invitations et la connexion via un fournisseur, et marque le cookie de session Secure sur https. Ne la définissez que lorsque les utilisateurs accèdent au site à une autre adresse que la sortie `service_url`. Le journal indique laquelle est utilisée (`[grafana-address]`). |
| `enable_iap` | `true` pour l'interne | Élevé | Sans IAP, la page de connexion de Grafana est accessible publiquement depuis Internet. |
| `stateful_fs_group` | `472` | Élevé | Toute autre valeur empêche Grafana d'écrire dans les montages PVC, provoquant des échecs au démarrage. |
| `memory_limit` (dans `container_resources`) | `2Gi` | Élevé | En dessous de 512Mi, Grafana subit une erreur OOM au démarrage avec de grands ensembles de tableaux de bord. |
| `min_instance_count` | `1` | Élevé | La mise à l'échelle à zéro (scale-to-zero) provoque des lacunes d'évaluation des alertes lors des démarrages à froid. |
| `max_instance_count` | `1`–`3` | Moyen | Plusieurs réplicas partagent PostgreSQL mais pas l'état des alertes en mémoire — les alertes peuvent se déclencher en double. |
| `pdb_min_available` vs `min_instance_count` | préserver une marge | Moyen | `1`/`1` peuvent bloquer les mises à niveau des nœuds (le pod unique ne peut pas être évincé). |
| `enable_redis` | `false` (default) | Faible | L'activer sans un `redis_host` valide génère une erreur de validation au moment du plan. |
| `backup_retention_days` | `7` (augmenter pour la prod) | Moyen | Trop court pour la rétention de conformité. |

---

Pour le comportement du socle référencé tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, trafic entrant et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_GKE](App_GKE.md)**. La configuration de l'application spécifique à Grafana partagée avec la variante Cloud Run est décrite dans **[Grafana_Common](Grafana_Common.md)**.

<!-- related-guides -->

## Guides connexes {#related-guides}

- [Lab pratique : Grafana sur GKE Autopilot](../labs/Grafana_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Grafana sur Google Cloud Run](Grafana_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Grafana Common — Configuration d'application partagée](Grafana_Common.md) — la configuration partagée par les deux cibles de déploiement.
