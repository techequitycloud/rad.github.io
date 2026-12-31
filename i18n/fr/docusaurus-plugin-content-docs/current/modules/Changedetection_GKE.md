---
title: "Changedetection sur GKE Autopilot"
description: "Référence de configuration pour le déploiement de Changedetection sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Changedetection_GKE.md @ 3ab7d334 sha256:de7219f3187b -->

# Changedetection sur GKE Autopilot {#changedetection-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Changedetection_GKE.png" alt="Changedetection sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

changedetection.io est un service auto-hébergé et open-source qui surveille les pages Web à la recherche de modifications et envoie des notifications lorsqu'elles se produisent. Ce module déploie changedetection.io sur **GKE Autopilot** au-dessus du socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par changedetection.io ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Coût de changedetection.io sur RAD et comparaison {#what-changedetectionio-costs-on-rad-and-how-that-compares}

**changedetection.io sur le module GKE Autopilot de RAD coûte environ 42 US$ par mois
dans votre propre projet Google Cloud, sans frais de licence supplémentaires** —
changedetection.io est open source. Dans un projet géré par RAD pour vous, le même
déploiement est facturé à **75 crédits par jour** (environ 2 250 par mois, soit environ
225 US$ au prix de la recharge). Ou consultez le [guide Cloud Run](Changedetection_CloudRun.md)
pour l'option moins chère. Si vous n'avez besoin de changedetection.io qu'occasionnellement
— études, démo, projet de courte durée — un projet géré par RAD peut être supprimé et
restauré dans les 30 jours sans frais supplémentaires, de sorte que ce chiffre mensuel
devient quelques dollars. Voir **Mettez-le en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

changedetection.io est open source, il n'y a donc pas de frais de licence. Vous payez
pour trois choses :

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 75 crédits (7,50 US$ au prix de la recharge) | 67,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation, environ **42 US$ par mois** pour la configuration par défaut (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **75 crédits par jour**, environ 2 250 par mois (environ 225 US$ au prix de la recharge ; estimé à partir des prix catalogue de Google, et incluant les frais de cluster) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est maintenu en réserve |

**Pourquoi les deux colonnes diffèrent.** Le chiffre géré par RAD inclut les frais de
gestion du cluster GKE (environ 73 US$ par mois) et la fondation partagée du projet.
Dans votre propre projet, le niveau gratuit de Google couvre les frais de gestion d'un
cluster par compte de facturation, ce que le chiffre du propre projet suppose. Il est
estimé à partir des prix catalogue de Google, car il n'y a pas encore assez
d'historique GKE géré par RAD pour le mesurer, de sorte que la confirmation de
déploiement ne le cite pas. Une deuxième application GKE dans le même projet géré par
RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit
le montant des frais : une fois par compte, pour un module que vous déployez et payez
vous-même (dans une solution, les frais d'une application : la première à réussir ;
jamais une session de lab ou un projet client).

10 crédits coûtent 1 US$ pour une recharge ponctuelle, et moins avec un forfait
mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le
réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième
application n'ajoute pas de deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 1x vCPU / 1 Gio | 36,08 US$ |
| Cloud NAT et réseau | 5 US$ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 US$ |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ si c'est votre seul cluster, sinon ~73 |
| **Total (hors frais de cluster GKE partagé)** | **environ 42 US$** |

Ces prix sont les mêmes en africa-south1 (Johannesburg).

- **GKE Autopilot ne se met pas à l'échelle zéro.** Au moins un pod est toujours en
  cours d'exécution, de sorte que le coût ci-dessus s'applique que quelqu'un utilise
  l'application ou non ; des pods supplémentaires ne sont ajoutés que sous charge.

### Comparaison pour la surveillance des pages pour les changements {#how-it-compares-for-monitoring-pages-for-changes}

L'équipe de changedetection.io vend un plan hébergé directement sur
changedetection.io : **8,99 US$ par mois**, incluant 5 000 surveillances d'URL,
annulable à tout moment. Ce plan unique est le moyen le plus simple de l'utiliser sans
rien à exécuter ; le module de RAD exécute le même changedetection.io open source sur
une infrastructure que vous pouvez voir, sans plafond de nombre de surveillances autre
que ce que la taille de l'instance supporte, pour les frais de module plus l'utilisation
de Google Cloud ci-dessus — environ 19 US$ par mois dans votre propre projet, un peu
plus que le plan hébergé mais avec les données résidant dans votre propre projet.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si changedetection.io s'exécute dans **un projet géré pour vous par RAD**, supprimer l'intégralité du projet — plutôt que de supprimer
uniquement ce module — dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet. Google
le conserve, récupérable, pendant 30 jours et, comme la facture est déjà dissociée, aucun frais n'est facturé pendant cette
période d'attente. Contrairement à la suppression d'un module unique, cela ne détruit pas Cloud SQL, les machines virtuelles ou les ressources de calcul une
par une : tout le projet s'arrête simplement.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; par conséquent, on ne peut pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir pris des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **La restauration est une vérification, pas une reconstruction.** Dans les 30 jours, le propriétaire du projet peut demander à Google d'annuler la suppression
  du projet et de rattacher son compte de facturation, puis d'exécuter **Update** (Mettre à jour) sur chaque déploiement pour confirmer
  que tout est bien revenu. Étant donné qu'aucun élément n'a été détruit individuellement, cette mise à jour constate que les mêmes ressources
  sont déjà présentes, et une mise à jour ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non pas d'un projet dont RAD gère uniquement la facturation), le restaurer
  vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement — et franchir à nouveau le seuil d'admission
  du palier (100 crédits pour le palier sandbox utilisé pour la plupart des études et démos suffisent). Selon Google, la plupart des services refonctionnent pleinement dans les 36 heures suivant une restauration.
- **Une lacune réelle : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un bucket à l'intérieur du
  projet, et ce bucket conserve les objets supprimés pendant seulement 7 jours (suppression douce Cloud Storage, telle que configurée par
  le module), ne comptez donc pas dessus une fois le projet supprimé — même si le projet
  lui-même est récupérable pendant 30 jours. Copiez une sauvegarde en dehors (vers Google Drive ou un bucket extérieur au
  projet) avant la suppression s'il s'y trouve des éléments qui valent la peine d'être conservés ; pour une installation par défaut sans
  rien d'irremplaçable, cela n'a pas d'importance.

Source : [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects).

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois que la fenêtre de restauration de 30 jours
ci-dessus est passée, la façon d'arrêter de payer est de supprimer le déploiement et de
le redéployer lorsque vous en avez besoin.

- **Ce que coûte un redéploiement.** Les frais de module à nouveau (les builds sont
  inclus) : 75 crédits (7,50 US$) au prix de la recharge. La suppression ne permet
  d'économiser de l'argent que si changedetection.io resterait inutilisé pendant
  environ **3 jours ou plus** — dans votre propre projet, cela représente environ 1,40
  US$ par jour, et dans un projet géré par RAD, c'est 75 crédits par jour.
- La majeure partie du coût d'exécution ici est généralement la base de données et/ou
  la VM ou le cluster de fichiers/cache partagé. Ils ne s'arrêtent que si rien d'autre
  dans le projet ne les utilise, donc la suppression de changedetection.io alors qu'une
  autre application partage le projet n'économise que la partie calcul de
  changedetection.io.
- **Conservez les données d'abord.** Les sauvegardes nocturnes vont dans un bucket à
  l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière
  sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une
  classe. Chaque participant obtient l'application dans son propre projet Google Cloud
  pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le
  formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie
  la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés
  retournent au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute
  l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et
  règle directement avec le client. Si le portefeuille est faible, la facturation est
  suspendue et les données sont conservées, de sorte que personne ne reçoit de frais
  inattendus. À la fin, le partenaire transfère le projet et les déploiements
  deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS,
KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing
Catalog ; frais RAD et estimation des crédits quotidiens de
[radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des
projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour
la fenêtre de pause/restauration et la mise en garde sur le bucket de sauvegarde ;
[plan hébergé changedetection.io](https://changedetection.io/) ; les prix changent,
vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

changedetection.io s'exécute sous la forme d'une unique charge de travail web Python/Flask. Le déploiement relie
un ensemble délibérément restreint de services Google Cloud — il n'y a ni base de données ni
cache :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Pod Python/Flask, 1 vCPU / 1 GiB par défaut, écoute sur le port 5000 |
| Base de données | _Aucune_ | changedetection.io stocke tout l'état sur disque, pas dans une base SQL |
| Magasin de données persistant | Block Persistent Disk (PVC) ou Cloud Storage (GCS FUSE) | Monté sur `/datastore` ; un PVC bloc via un StatefulSet est fortement recommandé |
| Cache et file d'attente | _Aucun_ | Redis n'est pas utilisé ; explicitement désactivé |
| Secrets | Secret Manager | Le premier mot de passe d'un nouveau site ; le jeton d'API REST est créé dans l'interface web |
| Ingress | Cloud Load Balancing | `ClusterIP` Service derrière un Ingress Kubernetes avec une IP statique réservée et un certificat géré (domaine personnalisé activé par défaut ; un hôte `nip.io` est utilisé lorsqu'aucun n'est défini) |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Pas de base de données, pas de Redis.** changedetection.io est entièrement autonome. Il n'y a
  aucune instance Cloud SQL, aucun job `db-init` et aucune étape de migration de schéma. Redis est désactivé
  (`enable_redis = false`) et `enable_cloudsql_volume = false`.
- **Le PVC bloc est la valeur par défaut pour le magasin de données.** changedetection.io écrit un magasin de données
  basé sur des fichiers (fichiers JSON de surveillance et d'historique) qui fonctionne de manière optimale sur un volume bloc POSIX,
  donc `stateful_pvc_enabled = true` par défaut, en montant un PVC bloc de 20Go (via un
  StatefulSet) sur `/datastore`. Cela **désactive automatiquement le volume GCS FUSE** au
  même emplacement (`enable_gcs_storage_volume = false`) pour éviter un double montage.
- **GCS FUSE constitue la solution de repli.** Avec `stateful_pvc_enabled = false`, le seau (bucket)
  GCS du magasin de données est monté sur `/datastore` via GCS FUSE à la place. Cela fonctionne
  mais s'avère moins adapté aux écritures de l'application basées sur des fichiers qu'un PVC bloc.
- **Réplica unique par défaut.** `min_instance_count = 1` et `max_instance_count = 1`.
  Le planificateur de récupération (fetch scheduler) s'exécute au sein du processus par rapport à un unique magasin de données ; l'exécution de plus d'un
  réplica sur le même magasin de données présente des risques de corruption liés à des écritures concurrentes. Conservez
  `max_instance_count = 1`.
- **Mot de passe.** Un nouveau site dispose d'un mot de passe généré (sortie `admin_password_secret`) ; IAP peut être ajouté en amont.
- **`BASE_URL` n'est pas défini automatiquement sur GKE.** Définissez `BASE_URL` (l'hôte
  du lien de notification) sur l'URL du LoadBalancer externe ou du domaine personnalisé via `environment_variables`
  une fois l'IP externe connue.
- **Épinglage de version.** Avec `application_version = "latest"`, le build de l'image épingle une
  étiquette (tag) stable connue (`0.71.5`) via l'argument de build `CHANGEDETECTION_VERSION` spécifique à l'application.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les
autres identifiants sont signalés dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail changedetection.io {#a-gke-autopilot--the-changedetectionio-workload}

Les pods changedetection.io sont planifiés sur Autopilot, qui facture le CPU/la mémoire
que les pods demandent réellement. Puisque `stateful_pvc_enabled = true` par défaut, `workload_type`
se résout automatiquement en un **StatefulSet** avec un PVC par pod ; définissez
`stateful_pvc_enabled =
false` pour un `Deployment` avec un volume GCS FUSE à la place.

- **Console :** Kubernetes Engine → Workloads → sélectionnez la charge de travail
  changedetection pour voir les pods et les événements. Kubernetes Engine → Services &
  Ingress affiche l'IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl get statefulset,pvc -n "$NAMESPACE"          # when stateful_pvc_enabled = true
  kubectl logs -n "$NAMESPACE" <pod-name> --tail=100
  ```

Voir [App_GKE](App_GKE.md) pour la gestion d'Autopilot, de la mise à l'échelle et du
type de charge de travail (Deployment vs StatefulSet).

### B. Base de données — non utilisée {#b-database--not-used}

changedetection.io n'utilise **aucune base de données SQL**. `database_type = NONE` est fixé par
[Changedetection_Common](Changedetection_Common.md) ; aucune instance Cloud SQL n'est
créée et il n'y a pas de job d'initialisation `db-init`. Les entrées
`db_name`/`db_user` n'existent que pour la compatibilité de la fondation et ne
provisionnent rien. Tout l'état persistant réside dans le volume de stockage de données
décrit ci-dessous.

### C. Stockage de données persistant (PVC ou Cloud Storage) {#c-persistent-datastore-pvc-or-cloud-storage}

Toutes les configurations de surveillance, les instantanés de page et l'historique des
modifications se trouvent sous `/datastore`.

- **PVC par blocs (par défaut).** Avec `stateful_pvc_enabled = true` (la valeur par défaut), un
  StatefulSet monte un disque persistant par blocs de 20 Gio à `stateful_pvc_mount_path`
  (`/datastore`).
  ```bash
  kubectl get pvc -n "$NAMESPACE"
  kubectl describe pvc -n "$NAMESPACE" <pvc-name>
  ```
- **GCS FUSE (solution de repli).** Avec `stateful_pvc_enabled = false`, le bucket GCS du stockage
  de données est monté à `/datastore` via le pilote CSI GCS FUSE.
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~storage"
  gcloud storage ls gs://<data-bucket>/
  ```

Voir [App_GKE](App_GKE.md) pour les PVC StatefulSet, les options CMEK et les montages
GCS FUSE.

### D. Cache et file d'attente — non utilisés {#d-cache--queue--not-used}

changedetection.io n'utilise pas Redis ni aucune file d'attente externe ; son
planificateur de surveillance est interne au processus. `enable_redis = false` est défini
explicitement (remplaçant la valeur par défaut de App_GKE de `true`) et
aucune entrée Redis n'est câblée.

### E. Secret Manager {#e-secret-manager}

Un secret d'application : le premier mot de passe d'un nouveau site (sortie `admin_password_secret`). Le jeton d'API REST optionnel est généré
dans l'interface Web (**Settings → API**), et la base de données n'utilise aucune clé de chiffrement. Secret
Manager reste disponible pour tout `secret_environment_variables` fourni par l'opérateur.

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour l'intégration de Secret Store CSI et la rotation.

### F. Réseau et ingress {#f-networking--ingress}

Derrière la passerelle (Gateway), le Service Kubernetes est `ClusterIP`, et la
charge de travail est exposée via un Ingress Kubernetes avec une IP statique réservée et un
certificat géré par Google (`enable_custom_domain = true`, `reserve_static_ip = true`).
Lorsqu'aucun `application_domains` n'est défini, un nom d'hôte `nip.io` déduit de l'IP réservée
est utilisé afin que le HTTPS fonctionne immédiatement.

- **Console :** Network services → Load balancing ; VPC network → IP addresses.
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails sur les adresses IP statiques.

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les sorties stdout/stderr des pods sont acheminées vers Cloud Logging ; les métriques
GKE sont acheminées vers Cloud Monitoring. Des tests de disponibilité et des règles
d'alerte optionnels sont disponibles.

- **Console :** Logging → Logs Explorer ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application changedetection.io {#3-changedetectionio-application-behaviour}

- **Pas de configuration de base de données au premier déploiement.** Il n'y a pas de base de données ni de job d'initialisation. Au premier démarrage, changedetection.io crée ses fichiers de banque de données (`url-watches.json` et les répertoires d'historique par surveillance) sous `/datastore` s'ils n'existent pas déjà.
- **Pas de migration de schéma.** Les mises à niveau du format de la banque de données sont gérées en interne par l'application au démarrage ; il n'y a pas d'étape de migration distincte à exécuter.
- **Le volume de la banque de données est le seul actif persistant.** Tout ce que l'application mémorise — surveillances, instantanés, historique des différences, configuration des notifications et éventuel mot de passe d'interface — réside sur le volume `/datastore` (PVC bloc ou bucket GCS). La suppression du PVC ou du bucket efface tout l'état.
- **Mot de passe.** Un nouveau site démarre avec un mot de passe généré. Lisez-le avec `gcloud secrets versions access latest --secret=<admin_password_secret>` et modifiez-le sous **Settings → General** si vous le souhaitez ; votre propre mot de passe est conservé. Un site installé avant cela conserve ce qu'il avait : s'il n'y avait pas de mot de passe, définissez-en un maintenant, car n'importe quelle personne disposant de l'adresse peut utiliser le site.
- **Le jeton de l'API REST est créé dans l'interface.** Pour utiliser l'API REST, générez un jeton sous **Settings → API** et transmettez-le dans l'en-tête `x-api-key`. Il n'est pas injecté via une variable d'environnement.
- **Définissez `BASE_URL` une fois l'IP externe connue.** Contrairement à la variante Cloud Run, le wrapper GKE n'injecte pas de `BASE_URL` utilisable. Définissez-le sur l'URL externe pour que les corps de notification contiennent des liens fonctionnels :
  ```bash
  kubectl set env -n "$NAMESPACE" statefulset/<name> \
    BASE_URL=https://changedetection.example.com
  ```
  Ou définissez `environment_variables = { BASE_URL = "https://…" }` dans la configuration du module.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent `/` — l'interface Web, qui renvoie HTTP 200 dès que le serveur Flask est prêt. Le premier démarrage est rapide (pas de migrations) ; la sonde de démarrage par défaut autorise un délai initial de 15 secondes ainsi qu'une fenêtre de 10 essais.
- **Contrainte de mise à l'échelle.** Conservez `max_instance_count = 1`. De multiples réplicas partageraient la même banque de données et se concurrenceraient lors des écritures ; l'application ne dispose d'aucune coordination distribuée.
- **Inspecter l'environnement en cours d'exécution :**
  ```bash
  kubectl exec -n "$NAMESPACE" <pod-name> -- env | grep -E 'DATASTORE_PATH|BASE_URL'
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de
déploiement. Seuls les paramètres spécifiques ou notables pour changedetection.io sont
listés ; toutes les autres entrées sont héritées de [App_GKE](App_GKE.md) avec leur
comportement et leurs valeurs par défaut standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

Toutes les autres entrées suivent le comportement standard de App_GKE.

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | E-mails autorisés à accéder au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources. |

Toutes les autres entrées suivent le comportement standard de App_GKE.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `changedetection` | Nom de base des ressources. Ne le modifiez pas après le premier déploiement. |
| `application_version` | `latest` | Tag de version de l'image. `latest` épingle le build à `0.71.5` via `CHANGEDETECTION_VERSION` ; épinglez explicitement pour des déploiements reproductibles. |

Tous les autres inputs suivent le comportement standard de App_GKE.

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure (pas de charge de travail). |
| `min_instance_count` | `1` | Maintenez à 1 pour que le planificateur de récupération s'exécute toujours. |
| `max_instance_count` | `1` | **Maintenez à 1** — plusieurs réplicas entrent en concurrence sur le stockage de données partagé. |
| `cpu_limit` | `1000m` | CPU par pod. |
| `memory_limit` | `1Gi` | Mémoire par pod. |
| `enable_cloudsql_volume` | `false` | Pas de Cloud SQL — le sidecar Auth Proxy n'est pas nécessaire. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image changedetection.io dans Artifact Registry. |
| `container_port` | `5000` | Fixé à 5000 par Changedetection_Common ; non transmis à App_GKE. |

Toutes les autres entrées suivent le comportement standard de App_GKE.

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres supplémentaires non secrets. Définissez `BASE_URL` ici pour les liens de notification ; `DATASTORE_PATH` est défini automatiquement. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |

Toutes les autres entrées suivent le comportement standard de App_GKE.

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Comment le service Kubernetes est exposé ; l'ingress est géré séparément (Groupe 19). |
| `workload_type` | `null` (auto) | Se résout en `StatefulSet` puisque `stateful_pvc_enabled = true` par défaut. |
| `session_affinity` | `None` | Pas de routage persistant par défaut ; définissez `ClientIP` si vous voulez qu'un client continue de toucher le même pod. |

Toutes les autres entrées suivent le comportement standard de App_GKE.

### Groupe 7 — StatefulSet (persistance du stockage de données) {#group-7--statefulset-datastore-persistence}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | Monte un PVC par blocs à `/datastore` (préféré). Désactive automatiquement le volume GCS FUSE au même chemin. Définissez `false` pour utiliser GCS FUSE à la place. |
| `stateful_pvc_size` | `20Gi` | Taille du PVC par pod pour le stockage de données. |
| `stateful_pvc_mount_path` | `/datastore` | Chemin de montage du stockage de données — correspond à `DATASTORE_PATH`. |
| `stateful_pvc_storage_class` | `standard-rwo` | StorageClass Kubernetes pour le PVC. |

Toutes les autres entrées suivent le comportement standard de App_GKE.

### Groupe 9 — Politiques de fiabilité {#group-9--reliability-policies}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protéger la disponibilité pendant les mises à niveau de nœuds. |
| `pdb_min_available` | `1` | Nombre minimal de pods disponibles pendant les perturbations volontaires. |

Toutes les autres entrées suivent le comportement standard de App_GKE.

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/` 15s de délai | Sonde de démarrage contre l'interface utilisateur web. |
| `liveness_probe` | HTTP `/` 30s de délai | Sonde de vivacité contre l'interface utilisateur web. |
| `uptime_check_config` | désactivé | Test de disponibilité Cloud Monitoring optionnel. |
| `alert_policies` | `[]` | Politiques d'alerte métrique optionnelles. |

Toutes les autres entrées suivent le comportement standard de App_GKE.

### Groupe 11 — Jobs et tâches planifiées {#group-11--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Pas de job d'initialisation intégré — changedetection.io ne nécessite pas de bootstrap. |
| `cron_jobs` | `[]` | CronJobs Kubernetes optionnels (l'application planifie ses propres vérifications de surveillance). |
| `additional_services` | `[]` | Services sidecar/auxiliaires (par exemple, un récupérateur de navigateur Playwright). |

Toutes les autres entrées suivent le comportement standard de App_GKE.

### Groupe 12 — CI/CD et intégration GitHub {#group-12--cicd--github-integration}

Intégration standard App_GKE Cloud Build / Cloud Deploy — voir [App_GKE](App_GKE.md).
Entrées clés : `enable_cicd_trigger`, `github_repository_url`, `github_token`,
`enable_cloud_deploy`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape dispose de sa propre base de données, de ses propres buckets et fichiers, et démarre vide : le contenu du site jusqu'à présent reste en place et n'est pas copié.

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | NFS est désactivé ; le stockage de données utilise un PVC par blocs ou GCS FUSE. |
| `nfs_mount_path` | `/mnt/nfs` | Chemin de montage à l'intérieur du conteneur (lorsque NFS est activé). |

Toutes les autres entrées suivent le comportement standard de App_GKE.

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Créer le bucket GCS du stockage de données (utilisé pour le repli FUSE et les sauvegardes). |
| `storage_buckets` | `[]` | Buckets supplémentaires à provisionner. |
| `gcs_volumes` | `[]` | Montages de volume GCS FUSE supplémentaires via le pilote CSI. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(défini)_ | Politique de nettoyage d'Artifact Registry. |

Toutes les autres entrées suivent le comportement standard de App_GKE.

### Groupe 15 — Cache et file d'attente Redis {#group-15--redis-cache--queue}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` (effectif) | La variable elle-même par défaut `true`, mais le wrapper `main.tf` code en dur `enable_redis = false` dans l'appel de la fondation et ne transmet jamais `var.enable_redis` — changedetection.io n'utilise pas Redis. |

Toutes les autres entrées suivent le comportement standard de App_GKE.

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `db_name` / `db_user` | `""` | Non utilisé — transmis uniquement pour la compatibilité de la fondation ; aucune base de données n'est créée. |

Toutes les autres entrées suivent le comportement standard de App_GKE.

### Groupe 17 — Sauvegarde et maintenance {#group-17--backup--maintenance}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). Sauvegarder le volume/bucket du stockage de données (aucune base de données n'existe). |
| `backup_retention_days` | `7` | Rétention ; augmenter à 30–90 pour la production/conformité. |

Toutes les autres entrées suivent le comportement standard de App_GKE.

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionner Ingress pour les noms d'hôtes personnalisés + certificat géré (revient à un hôte `nip.io` lorsque `application_domains` est vide). |
| `application_domains` | `[]` | Noms d'hôtes à servir (également la valeur à définir pour `BASE_URL`). |
| `reserve_static_ip` | `true` | IP externe stable entre les redéploiements. |

Toutes les autres entrées suivent le comportement standard de App_GKE.

### Groupe 20 — Identity-Aware Proxy (IAP) {#group-20--identity-aware-proxy-iap}

> IAP place une invite de connexion Google en amont du mot de passe de l'application.

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Exiger une connexion Google en amont de changedetection.io. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Personnes autorisées à accéder. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Obligatoire lorsque IAP est activé (sensible). |

Tous les autres inputs suivent le comportement standard de App_GKE.

> Une personne autorisée à accéder à une application avec IAP franchit également la connexion Google des autres applications dotées d'IAP dans le même projet :
> n'en prévoyez qu'une par projet, ou les mêmes personnes partout. Pour en savoir plus, consultez [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Groupe 21 — Cloud Armor {#group-21--cloud-armor}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attacher une politique Cloud Armor (WAF) au backend Ingress. |
| `admin_ip_ranges` | `[]` | CIDR autorisés à un accès privilégié. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend Ingress GKE. |

Toutes les autres entrées suivent le comportement standard de App_GKE.

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

Toutes les autres entrées suivent le comportement standard de App_GKE.

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées en cas de déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Mappage des ClusterIP pour les services spécifiques aux environnements (stage). |
| `service_external_ip` | Adresse IP externe du LoadBalancer (quand une IP statique est réservée). |
| `service_url` | URL pour accéder à changedetection.io. |
| `storage_buckets` | Buckets Cloud Storage créés (y compris le bucket du magasin de données). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | État de la surveillance et canaux. |
| `initialization_jobs` | Noms de tous les jobs de configuration (vides par défaut). |
| `statefulset_name` | Nom du StatefulSet (quand `stateful_pvc_enabled = true`). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `cicd_configuration` | État et détails CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | État des journaux d'audit et CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe initial d'un nouveau site. Un site installé avant cela, ou dont le propriétaire a défini un autre mot de passe sous Settings, ne l'utilise pas. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration via le moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment du plan — IAP sans identités autorisées, `min_instance_count > max_instance_count`, une charge de travail `Deployment` associée à `stateful_pvc_enabled = true`, des valeurs de quotas de ressources en unités binaires, un paramètre `backup_retention_days` hors plage. Une configuration non valide provoque l'échec du **plan** avec une erreur claire et explicite avant la création de la moindre ressource, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou à l'exécution.

| Paramètre | Valeur par défaut judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| PVC du magasin de données / bucket GCS | Ne jamais supprimer / recréer | Critique | Le volume contient toutes les surveillances, tous les instantanés et l'historique — sa suppression entraîne la perte définitive de tout l'état de surveillance. |
| `max_instance_count` | `1` | Critique | Plusieurs réplicas écrivent simultanément dans le même magasin de données et corrompent `url-watches.json` ; l'application ne dispose pas de verrouillage distribué. |
| `stateful_pvc_enabled` vs `workload_type` | `true` (StatefulSet sélectionné automatiquement ; les deux par défaut) | Élevé | Définir `workload_type = "Deployment"` en même temps que `stateful_pvc_enabled = true` échoue au moment du plan ; la persistance par PVC en mode bloc nécessite un StatefulSet. |
| Mot de passe de l'interface Web | Le mot de passe généré, ou le vôtre | Élevé | Un nouveau site dispose d'un mot de passe dès le départ. Un site installé avant cette modification peut n'en avoir aucun : toute personne disposant de l'adresse peut alors voir et modifier toutes les surveillances. |
| `application_name` | À définir une seule fois | Élevé | Immuable après le premier déploiement ; le renommage recrée le bucket / PVC du magasin de données et rend orphelines les données existantes. |
| `stateful_pvc_mount_path` / `DATASTORE_PATH` | `/datastore` | Élevé | Une inéquation signifie que le magasin de données est écrit sur le disque éphémère du pod et perdu lors d'un redémarrage ou d'un replanification. |
| `BASE_URL` | LoadBalancer externe / URL du domaine | Moyen | Non injecté sur GKE — laisser ce champ vide génère des liens absolus cassés dans les notifications de modification. |
| `enable_iap` | Optionnel, en plus du mot de passe | Moyen | Un site installé avant le mot de passe généré, sans mot de passe et sans IAP, est accessible à tous. |
| `min_instance_count` | `1` | Élevé | GKE exige un minimum ≥ 1 ; la règle de validation rejette les valeurs non valides. Conserver 1 permet de maintenir le planificateur de récupération en marche. |
| `enable_redis` / `enable_cloudsql_volume` | `false` / `false` | Faible | changedetection.io n'a besoin ni de l'un ni de l'autre ; les activer provisionne de l'infrastructure inutilisée. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Des entiers bruts sont interprétés comme des octets et bloquent la planification de tous les pods dans l'espace de noms. |
| `backup_retention_days` | `7` (à augmenter pour la production) | Moyen | Trop court pour la conformité de conservation de la sauvegarde du magasin de données. |

---

Pour tout ce qui concerne le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez la page **[App_GKE](App_GKE.md)**.
La configuration applicative spécifique à changedetection.io partagée avec la variante Cloud Run est décrite dans **[Changedetection_Common](Changedetection_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Changedetection.io sur GKE Autopilot](../labs/Changedetection_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Changedetection sur Google Cloud Run](Changedetection_CloudRun.md) — la même application sur Cloud Run, pour quand vous avez besoin de l'autre cible de déploiement.
- [Changedetection Common — Configuration d'application partagée](Changedetection_Common.md) — la configuration partagée par les deux cibles de déploiement.
