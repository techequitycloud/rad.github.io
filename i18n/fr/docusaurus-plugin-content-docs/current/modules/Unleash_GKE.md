---
title: "Unleash on GKE Autopilot"
description: "Configuration reference for deploying Unleash on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/Unleash_GKE.md @ cd6b5825 sha256:4e0a0d7dbb72 -->

# Unleash on GKE Autopilot {#unleash-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Unleash_GKE.png" alt="Unleash on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Unleash est une plateforme open source de gestion de feature flags (indicateurs de fonctionnalités) et de bascules sous licence Apache 2.0, conçue pour la livraison progressive, les tests A/B et les déploiements progressifs. Ce module déploie Unleash sur **GKE Autopilot** au-dessus du socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Unleash ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Unleash sur RAD, et comment cela se compare {#what-unleash-costs-on-rad-and-how-that-compares}

**L'exécution d'Unleash sur GKE Autopilot dans votre propre projet Google Cloud coûte environ 104,74 $US/mois en frais Google Cloud** (environ 177,74 $US s'il ne s'agit pas de votre seul cluster Autopilot), en plus de frais de module RAD uniques de 110 crédits (11 $US) — plus élevés que ceux du module Cloud Run car cette variante exécute également un volume NFS partagé sur GKE. GKE Autopilot convient à Unleash si l'application doit rester active ou passer à l'échelle sur plusieurs réplicas (pods) ; pour un coût minimal, consultez plutôt le [guide Cloud Run](Unleash_CloudRun.md). Dans un projet géré par RAD, les frais de module tombent à 99 crédits (10 % de moins) — voir la section [Pause it for free](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module (unique) | 110 crédits | 99 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | 104,74 $ US/mois, facturé par Google au prix catalogue | ~122 crédits/jour (environ 3 660/mois, 366 $ US au prix de la recharge), mesuré au prix catalogue plus la marge de RAD |

**Pourquoi les deux colonnes diffèrent.** Le chiffre géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ US par mois) et la fondation partagée du projet. Dans votre propre projet, le niveau gratuit de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que le chiffre du projet propre suppose. Il est estimé à partir des prix catalogue de Google, car il n'y a pas encore suffisamment d'historique GKE géré par RAD pour le mesurer, de sorte que la confirmation de déploiement ne le cite pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 US$ pour une recharge unique, et moins pour un plan mensuel.

**Coût d'exécution par défaut dans votre propre projet**

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 1x vCPU / 0,5 Gio | 34,29 $ US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| **Total** | **104,74 $ US** |


*Les frais de gestion de cluster GKE sont exclus du total ci-dessus car ils sont partagés entre toutes les applications GKE du projet — 0 $ si c'est la seule, sinon environ 73 $/mois répartis entre le nombre d'applications que vous exécutez.*

### Comment cela se compare {#how-it-compares}

- Le cloud hébergé propriétaire d'Unleash est facturé par utilisateur (seat) : la formule Pay-As-You-Go coûte 75 $/utilisateur/mois avec un minimum de 5 utilisateurs (soit un plancher de 375 $/mois) — vérifié sur la page de tarification d'Unleash le 8 octobre 2026. Le coût de la solution RAD dans votre propre projet (~105 $/mois, tarif fixe) reste inférieur à ce plancher.
- Comparaison avec un VPS autogéré, dimensionné selon les valeurs par défaut d'Unleash (1 vCPU / 0,5 GiB) : un droplet DigitalOcean de 1 vCPU/2 Go ou une instance Hetzner CPX11 coûte environ 6 à 12 $/mois — auxquels s'ajoutent le temps passé pour les sauvegardes et les correctifs, et l'absence de plan de contrôle Kubernetes à gérer.
- La majeure partie du coût de ce module au-delà de la variante Cloud Run provient du pod GKE et du volume NFS ; le [module Cloud Run](Unleash_CloudRun.md) ne nécessite ni l'un ni l'autre et constitue l'option par défaut la plus économique pour Unleash.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

C'est l'avantage principal d'un projet géré par RAD, et il ne coûte rien pendant la pause.
La suppression d'un projet géré par RAD délie d'abord sa facturation, puis demande à Google de supprimer
le projet purement et simplement — la suppression logicielle récupérable de 30 jours de Google. Contrairement à la suppression d'un module,
cela ne détruit **pas** Cloud SQL, aucune VM, ni la ressource de calcul une par une : l'ensemble
du projet s'arrête simplement, et rien n'est facturé pendant qu'il attend, car la facturation est déjà
déliée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, dans les 30 jours et uniquement par le propriétaire du projet, demande à Google de récupérer le
projet et de rattacher son compte de facturation, puis vous demande d'exécuter une mise à jour sur chaque déploiement pour
confirmer que tout est revenu. Comme rien n'a été détruit individuellement, cette mise à jour trouve
les mêmes ressources déjà présentes — c'est une vérification, pas une reconstruction, et une mise à jour ne facture
jamais les frais de module à nouveau. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), donc une restauration ne coûte normalement aucun crédit.

Ce dont cela a besoin : vous devez être propriétaire du projet (et non d'un projet dont RAD gère seulement la facturation), vous devez
le restaurer vous-même dans les 30 jours — après quoi Google le supprime définitivement —, et la restauration est admise comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours couvrir le plancher du palier (100 crédits pour le palier bac à sable utilisé par la plupart des études/démos conviennent). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.

Une vraie lacune : les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du projet, et ce bucket conserve les objets supprimés pendant seulement 7 jours (suppression réversible Cloud Storage, telle que le module la configure). Par conséquent, ne comptez pas dessus une fois que vous supprimez le projet, même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Unleash et que vous souhaitez conserver ce travail, extrayez une sauvegarde (vers Google Drive ou vers un bucket en dehors du projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois un délai de 30 jours écoulé sur un projet géré par RAD, il n'y a pas de pause gratuite — une suppression efface définitivement les ressources, et ramener Unleash nécessite de tout redéployer à partir de zéro. Cela coûte environ 113 à 116 crédits dans votre propre projet, ou environ 102 à 105 crédits dans un projet géré par RAD.

La suppression ne permet de faire des économies que si Unleash devait autrement rester inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son coût de fonctionnement — environ 3 jours ou plus dans votre propre projet (environ 3,49 $US par jour), ou environ 1 jour ou plus dans un projet géré par RAD (122 crédits par jour).

Conservez d'abord les données : les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui,
donc copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

Sessions de lab, pour la formation : un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.

Environnements gérés, pour les sociétés de conseil : un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les frais propres de RAD et les estimations de crédits quotidiens ; [documentation de Google sur la suppression/restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les affirmations de pause/restauration ; [tarification d'Unleash](https://www.getunleash.io/pricing).

## 1. Vue d'ensemble {#1-overview}

Unleash s'exécute en tant que charge de travail web Node.js. Le déploiement associe un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Compute | GKE Autopilot | Pods Node.js, 1 vCPU / 512 Mo par défaut, mise à l'échelle horizontale automatique |
| Base de données | Cloud SQL pour PostgreSQL 15 | Requis — Unleash ne prend pas en charge MySQL ou d'autres moteurs |
| Secrets | Secret Manager | Jeton d'API administrateur de démarrage auto-généré (`INIT_ADMIN_API_TOKENS`) ; mot de passe de la base de données |
| Ingress | Cloud Load Balancing | LoadBalancer externe, domaine personnalisé facultatif + certificat géré |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Le moteur de base de données est fixé par la
  couche d'application partagée ; la sélection de tout autre moteur interrompt le
  démarrage.
- **Unleash est sans état (stateless).** Toutes les données relatives aux indicateurs, bascules, stratégies, segments et journaux d'audit résident dans PostgreSQL. Ainsi, `workload_type = Deployment`, `session_affinity = None` et n'importe quel pod peuvent traiter n'importe quelle requête. Le NFS et le stockage objet sont désactivés.
- **Pas de Redis ni de backend de file d'attente.** Unleash ne nécessite ni cache ni file d'attente ; il passe à l'échelle horizontalement en dirigeant un plus grand nombre de pods vers la même base de données.
- **`INIT_ADMIN_API_TOKENS` est généré automatiquement** et stocké dans Secret Manager, puis matérialisé dans l'espace de noms par l'intermédiaire du pilote CSI Secret Store. Unleash injecte ce jeton d'API administrateur avec un accès complet (`*:*`) dans sa base de données lors du premier démarrage.
- **Un réplica minimum est maintenu** (`min_instance_count = 1` ; GKE ne prend pas en charge la mise à l'échelle à zéro) afin que l'API Unleash reste accessible pour les clients SDK.
- **`DATABASE_URL` est assemblé au démarrage du pod** à partir des variables `DB_*` injectées par la plateforme. Sur GKE, le conteneur secondaire (sidecar) cloud-sql-proxy écoute sur `127.0.0.1` avec le chiffrement TLS déjà terminé ; le point d'entrée utilise donc le chemin de bouclage (SSL déchargé vers le trafic local en boucle).
- **Le point de terminaison de santé est `/health`** — un point de terminaison
  public, non authentifié, qui renvoie 200. L'API d'administration sous
  `/api/admin/*` nécessite un jeton.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Unleash {#a-gke-autopilot--the-unleash-workload}

Les pods Unleash sont planifiés sur Autopilot, qui facture le processeur et la mémoire réellement demandés par les pods. L'autoscaling horizontal (Horizontal Pod Autoscaling) ajuste le dimensionnement du déploiement entre les nombres minimum et maximum de réplicas.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Unleash pour afficher les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche l'adresse IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment l'Autopilot, la mise à l'échelle et le type de charge de travail sont gérés.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Unleash stocke toutes les données applicatives (projets, feature flags, stratégies, segments, jetons d'API, utilisateurs et journal des modifications/d'audit) dans une instance gérée Cloud SQL pour PostgreSQL 15. Les pods y accèdent de manière privée via le conteneur secondaire **Cloud SQL Auth Proxy** ; aucune IP publique n'est exposée. Lors du premier déploiement, un job d'initialisation crée la base de données et l'utilisateur de l'application, et Unleash applique ses propres migrations de schéma au démarrage.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les
  sauvegardes, les indicateurs et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, le nom de la base de données, l'utilisateur et le secret Secret Manager contenant le
mot de passe sont tous affichés dans les [Sorties](#5-outputs). Pour le modèle de connexion,
les sauvegardes automatisées et la rotation des mots de passe, voir [App_GKE](App_GKE.md).

### C. Secret Manager {#c-secret-manager}

Un jeton d'API administrateur d'amorçage est généré automatiquement et stocké dans Secret Manager, puis matérialisé dans l'espace de noms sous la forme de `INIT_ADMIN_API_TOKENS` par le biais du pilote CSI Secret Store. Le mot de passe de la base de données est géré séparément par le socle.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~admin-token"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Voir [App_GKE](App_GKE.md) pour l'intégration et la rotation de Secret Store CSI.

### D. Réseau et ingress {#d-networking--ingress}

Par défaut, la charge de travail est exposée via une adresse IP externe Cloud Load Balancing. Un
domaine personnalisé avec un certificat géré par Google peut être activé, et une adresse IP statique peut être
réservée pour que l'adresse survive aux redéploiements.

- **Console :** Services réseau → Équilibrage de charge ; Réseau VPC → Adresses IP.
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails des adresses IP statiques.

### E. Cloud Logging et Monitoring {#e-cloud-logging--monitoring}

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

## 3. Comportement de l'application Unleash {#3-unleash-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job
  d'initialisation exécute `create-db-and-user.sh` en utilisant `postgres:15-alpine`. Il se connecte
  via le proxy d'authentification Cloud SQL et crée de manière idempotente la
  base de données et l'utilisateur de l'application et accorde les privilèges.
  Le job peut être réexécuté en toute sécurité ; il ne crée **pas** de tables.
- **Migrations de schéma au démarrage.** Unleash applique automatiquement ses propres migrations de schéma à chaque démarrage ; par conséquent, la mise à niveau de la version de l'application applique les modifications de schéma sans nécessiter d'étape de migration distincte.
- **`DATABASE_URL` est composé à l'exécution.** Le point d'entrée de l'image personnalisée assemble la chaîne de connexion à partir des variables `DB_*` injectées et utilise le chemin de bouclage du proxy cloud-sql-proxy sur GKE. Inspectez les variables injectées lors du débogage :
  ```bash
  POD=$(kubectl get pods -n "$NAMESPACE" -o jsonpath='{.items[0].metadata.name}')
  kubectl get pod "$POD" -n "$NAMESPACE" -o jsonpath='{.spec.containers[0].env[*].name}' | tr ' ' '\n' | grep -iE 'DB_|DATABASE'
  ```
- **Jeton d'API administrateur d'amorçage.** `INIT_ADMIN_API_TOKENS` initialise un jeton d'API administrateur avec un accès complet (`*:*`) lors du premier démarrage, permettant ainsi à la CI, à l'interface en ligne de commande Unleash et aux backends SDK d'appeler l'API Admin sans connexion via l'interface utilisateur.
- **Premier administrateur.** Le déploiement remplace le mot de passe connu publiquement `unleash4all` de l'utilisateur `admin` par un mot de passe généré, conservé dans le secret nommé par la sortie `admin_password_secret`. Un mot de passe que vous avez choisi vous-même n'est jamais modifié.
- **Accessibilité des webhooks et des SDK.** La ressource `service_type = LoadBalancer` par défaut expose une adresse IP externe pour les clients SDK et la CI. Définissez un domaine personnalisé via `application_domains` et réservez une IP statique afin que l'adresse persiste lors des redéploiements.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent `/health` — un point de terminaison public, non authentifié, qui répond 200 uniquement lorsque le serveur est initialisé et connecté à PostgreSQL.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement de la même manière que sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Unleash sont listés ; tous les autres intrants proviennent de [App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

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
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `unleash` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_display_name` | `Unleash` | Nom lisible par l'homme affiché dans la console. |
| `application_version` | `7.6.5` | Tag d'image `unleashorg/unleash-server` ; `latest` est réassocié à un tag épinglé au moment du build. |
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `container_image_source` | `custom` | Cloud Build enveloppe `unleashorg/unleash-server` avec le point d'entrée DATABASE_URL. |
| `container_resources` | `{ cpu_limit="1000m", memory_limit="512Mi" }` | CPU/mémoire par réplica ; empreinte légère d'Unleash. |
| `container_port` | `4242` | Unleash écoute sur le port 4242. |
| `min_instance_count` | `1` | minReplicas pour le HPA ; maintenir ≥ 1 (GKE ne gère pas la mise à l'échelle à zéro). |
| `max_instance_count` | `10` | maxReplicas pour le HPA. |
| `workload_type` | `Deployment` | Sans état (stateless) — aucun StatefulSet requis. |
| `enable_cloudsql_volume` | `true` | Sidecar Cloud SQL Auth Proxy pour la connectivité. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image construite dans Artifact Registry. |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres supplémentaires non secrets. `DATABASE_URL` est assemblé à l'exécution — ne le définissez pas ici. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence de notification de rotation de Secret Manager. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Comment le service Kubernetes est exposé. |
| `session_affinity` | `None` | Sans état (stateless) — n'importe quel réplica traite n'importe quelle requête ; pas besoin d'affinité de session (stickiness). |
| `namespace_name` | `""` | Laisser vide pour une génération automatique. |
| `network_tags` | `[]` | Tags réseau pour les nœuds/pods destinés aux règles de pare-feu. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les tags de ses machines. |
| `termination_grace_period_seconds` | `30` | Secondes à attendre après SIGTERM avant SIGKILL. |
| `enable_network_segmentation` | `false` | Créer des ressources Kubernetes NetworkPolicy. |

### Groupe 7 — StatefulSet {#group-7--statefulset}

Inutilisé pour Unleash (sans état). Les valeurs par défaut `stateful_pvc_enabled` de `null` ; laissez les intrants du StatefulSet à leurs valeurs par défaut.

### Groupe 8 — Quota de ressources {#group-8--resource-quota}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_resource_quota` | `false` | Créer un ResourceQuota d'espace de noms. |
| `quota_memory_requests` / `quota_memory_limits` | `""` | **L'utilisation de suffixes binaires est obligatoire** (`4Gi`, `8192Mi`) — les nombres entiers bruts correspondent à des octets et bloquent le placement des pods. |

### Groupe 9 — Politiques de fiabilité {#group-9--reliability-policies}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protéger la disponibilité pendant les mises à niveau de nœuds. |
| `pdb_min_available` | `1` | Nombre minimal de pods disponibles pendant les perturbations volontaires. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe_config` | HTTP `/health`, délai de 30 s, 30 nouvelles tentative | Sonde de démarrage. Marge pour les migrations lors du premier démarrage. |
| `health_check_config` | HTTP `/health`, délai de 30 s | Sonde de vivacité. |
| `uptime_check_config` | `{ enabled=false, path="/health" }` | Test de disponibilité Cloud Monitoring ; désactivé par défaut. |
| `alert_policies` | `[]` | Politiques d'alerte métrique. |

### Groupe 11 — Jobs et tâches planifiées {#group-11--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour utiliser le job `db-init` intégré. |
| `cron_jobs` | `[]` | CronJobs Kubernetes planifiés. |
| `additional_services` | `[]` | Sidecars ou services d'assistance déployés aux côtés d'Unleash. |

### Groupe 12 — CI/CD et intégration GitHub {#group-12--cicd--github-integration}

Intégration standard Cloud Build / Cloud Deploy pour App_GKE — voir [App_GKE](App_GKE.md).
Entrées clés : `enable_cicd_trigger`, `github_repository_url`, `github_token`,
`enable_cloud_deploy`, `enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | NFS est désactivé — Unleash est sans état. |
| `nfs_mount_path` | `/mnt/nfs` | Chemin de montage à l'intérieur du conteneur (inutilisé par défaut). |

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Créer des buckets GCS supplémentaires. |
| `storage_buckets` | `[]` | Vide — Unleash est sans état. |
| `gcs_volumes` | `[]` | Montages de volume GCS Fuse via le pilote CSI. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(défini)_ | Politique de nettoyage d'Artifact Registry. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES` | Unleash nécessite PostgreSQL ; `Unleash_Common` provisionne PostgreSQL 15. |
| `application_database_name` | `unleash` | Nom de la base de données PostgreSQL. Immuable après le premier déploiement. |
| `application_database_user` | `unleash` | Utilisateur de la base de données de l'application. Immuable après le premier déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `enable_auto_password_rotation` | `false` | Rotation du mot de passe de la base de données sans interruption de service. |
| `rotation_propagation_delay_sec` | `90` | Secondes à attendre après la rotation avant de redémarrer les pods. |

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

> **Avertissement :** L'activation d'IAP nécessite une authentification par identité Google pour **toutes** les requêtes entrantes, y compris les appels SDK authentifiés par jeton et les appels CI vers l'API Unleash. N'activez IAP que lorsque l'API n'a pas besoin d'être contactée directement par les clients SDK.

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Exiger une connexion Google devant Unleash. |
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
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend Ingress GKE. |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (découvre automatiquement `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel la charge de travail s'exécute. |
| `service_external_ip` | IP externe du LoadBalancer (lorsqu'une IP statique est réservée). |
| `service_url` | URL pour accéder à Unleash. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom / utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `storage_buckets` | Buckets Cloud Storage créés (vides pour Unleash). |
| `container_image` | Image déployée. |
| `cicd_enabled` / `github_repository_url` | Statut CI/CD et dépôt connecté. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `deployment_id` / `project_id` | Identifiants de nommage et de projet. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe de l'utilisateur admin. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration via le moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et leurs combinaisons* au moment du plan — un réplica de lecture sans son instance primaire, IAP sans identités autorisées, un runtime `gen1` avec des montages NFS/GCS, un `database_type` qui ne correspond pas à une extension activée, un `backup_retention_days` hors limites. Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant qu'une quelconque ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `database_type` | `POSTGRES` (→ PostgreSQL 15) | Critique | Tout autre moteur interrompt le démarrage d'Unleash — seul PostgreSQL est pris en charge. |
| `application_database_name` / `application_database_user` | Définir une fois | Critique | Immuable après le premier déploiement ; le renommage recrée la base de données/l'utilisateur et détruit toutes les données de drapeaux. |
| `enable_backup_import` | `false` sauf restauration | Critique | L'activation sans un `backup_file` valide fait échouer le job d'importation. |
| Chemin `startup_probe_config` / `health_check_config` | `/health` | Élevé | Pointer une sonde vers `/api/admin/*` renvoie 401/403 et le réplica n'atteint jamais l'état Ready. |
| `min_instance_count` | `1` | Élevé | GKE exige min ≥ 1 ; la règle de validation rejette les valeurs incorrectes. Maintenir 1 permet de garder l'API accessible. |
| `enable_cloudsql_volume` | `true` | Élevé | Le sidecar Auth Proxy est requis pour la connectivité PostgreSQL ; sa désactivation est bloquée par une règle de validation au moment du plan. |
| `session_affinity` | `None` | Faible | Unleash est sans état ; l'affinité de session (stickiness) est inutile et n'apporte aucune valeur ajoutée. |
| `enable_iap` | uniquement sans trafic SDK | Élevé | IAP bloque toutes les requêtes non authentifiées, y compris les appels SDK/CI authentifiés par jeton vers l'API Unleash. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Les entiers bruts sont des octets et bloquent toute planification de pod dans l'espace de noms. |
| Mot de passe de `admin` | Généré (`admin_password_secret`) | Élevé | Une sauvegarde restaurée à partir d'un site plus ancien peut réintroduire le `unleash4all` connu publiquement ; redémarrez Unleash pour le remplacer. |
| `enable_pod_disruption_budget` | `true` | Moyen | La désactivation permet à GKE d'expulser tous les pods simultanément pendant la maintenance. |
| `backup_retention_days` | `7` (augmenter pour la production) | Moyen | Trop court pour la rétention de conformité. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, passerelle entrante (ingress) et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_GKE](App_GKE.md)**. La configuration applicative spécifique à Unleash partagée avec la variante Cloud Run est décrite dans **[Unleash_Common](Unleash_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Unleash sur GKE Autopilot](../labs/Unleash_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Unleash sur Google Cloud Run](Unleash_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Unleash Common — Configuration d'application partagée](Unleash_Common.md) — la configuration partagée par les deux cibles de déploiement.
