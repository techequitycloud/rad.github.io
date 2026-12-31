---
title: "Spoolman sur GKE Autopilot"
description: "Référence de configuration pour le déploiement de Spoolman sur GKE Autopilot avec le module RAD — variables, architecture, réseau et exploitation."
---

<!-- translated-from: docs/modules/Spoolman_GKE.md @ 2ea88681 sha256:d8f8732bf5a3 -->

# Spoolman sur GKE Autopilot {#spoolman-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Spoolman_GKE.png" alt="Spoolman sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Spoolman est un outil open source gratuit de suivi d'inventaire et d'utilisation pour les bobines de filament d'impression 3D — fabricants, matériaux, poids restant, coût par bobine et consommation par impression. Il est fourni sous la forme d'un backend unique en Python/FastAPI avec une interface frontend statique Vue/Quasar intégrée. Ce module déploie Spoolman sur **GKE Autopilot** au-dessus du socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Spoolman et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du module socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Spoolman sur RAD et comment cela se compare {#what-spoolman-costs-on-rad-and-how-that-compares}

**Spoolman sur le module GKE Autopilot de RAD coûte environ 91,31 $ par mois dans un projet Google Cloud qui vous appartient, les frais de module étant facturés une seule fois en crédits RAD.** GKE convient à Spoolman s'il doit cohabiter avec d'autres charges de travail Kubernetes ; pour un coût minimal, le [module Cloud Run](Spoolman_CloudRun.md) exécute le même Spoolman pour environ 67,80 $ par mois à la place. Si vous n'avez besoin de Spoolman qu'occasionnellement — entre deux jobs d'impression ou lors de tests —, un projet géré par RAD peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires au lieu de payer pour le laisser inactif. Voir **Le mettre en pause gratuitement**, ci-dessous. Les chiffres sont valables au 8 octobre 2026 ; les sources sont répertoriées à la fin de cette section.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud qui vous appartient | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 40 crédits (4 $ au prix de la recharge) | 36 crédits (10 % de réduction) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **91,31 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Facturé à l'heure en crédits ; RAD affiche **117 crédits par jour**, soit environ 3 510 par mois (environ 351 $ au prix de la recharge ; estimé à partir des prix publics de Google, et incluant les frais de cluster) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes de budget ; vous obtenez l'accès à la console et un solde minimum acheté est maintenu en réserve |

**Pourquoi les deux colonnes diffèrent.** Le chiffre géré par RAD comprend les frais de gestion du cluster GKE (environ 73 $ par mois) et le socle partagé du projet. Dans votre propre projet, le niveau gratuit de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre du projet personnel. Il est estimé à partir des prix publics de Google, car il n'y a pas encore assez d'historique GKE géré par RAD pour le mesurer, de sorte que la confirmation du déploiement ne le cite pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exempt des frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins sur une formule mensuelle. Dans un projet géré par RAD, la base de données et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas un deuxième jeu de ceux-ci.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 1 vCPU / 0,5 Go | 34,29 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, SSD de 10 Go | 51,02 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (add-ons, sauvegardes) | 1,00 $ |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre seul cluster, sinon ~73 $ |
| **Total** | **91,31 $** |

### Comment se situe le comparatif {#how-it-compares}

- Spoolman ne dispose pas de solution SaaS hébergée commerciale propre — il est distribué uniquement sous forme de logiciel open source auto-hébergé, axé sur Docker, que les ateliers d'impression 3D font tourner eux-mêmes.
- Une comparaison autogérée : un Hetzner CPX22 (2 vCPU/4 Go) coûte environ 24 $/mois, un Droplet DigitalOcean 2 vCPU/4 Go coûte les mêmes 24 $/mois, et un GCP Compute Engine e2-standard-2 (2 vCPU/8 Go) coûte environ 49 $/mois — tous sont des machines considérablement plus puissantes que ce que l'empreinte de 1 vCPU / 0,5 Go de Spoolman nécessite ; une micro-instance à vCPU partagé de 5 à 6 $/mois provenant de n'importe lequel de ces mêmes fournisseurs le ferait tourner confortablement, plus le temps propre de l'administrateur pour les sauvegardes, les correctifs de sécurité et les mises à niveau que les services gérés Cloud SQL, Secret Manager et la surveillance de RAD prennent en charge pour vous.
- La plus grande partie du coût de fonctionnement en projet personnel sur RAD provient de l'instance PostgreSQL gérée et des frais de gestion du cluster GKE partagé, et non du pod propre de Spoolman — la base de données serait également nécessaire sur un VPS nu, mais non gérée dans ce cas.

### Le mettre en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Spoolman s'exécute dans un projet géré par RAD pour vous, la suppression de l'ensemble du projet dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet — il s'agit de la suppression logique récupérable de 30 jours propre à Google. Contrairement à la suppression d'un seul module, cela ne détruit pas Cloud SQL, le cluster ou la ressource de calcul un par un : l'ensemble du projet s'arrête tout simplement, et rien n'est facturé pendant qu'il attend, car la facturation est déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; par conséquent, la restauration ne peut pas être considérée comme un moyen fiable de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, dans un délai de 30 jours et effectuée uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous invite à exécuter une mise à jour (Update) sur chaque déploiement pour confirmer que tout est revenu. Étant donné que rien n'a été détruit individuellement, cette mise à jour (Update) trouve les mêmes ressources déjà présentes — il s'agit d'une vérification, pas d'un re-build, et une mise à jour (Update) ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Ce dont cela a besoin : vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez le restaurer vous-même dans les 30 jours — après quoi Google le supprime définitivement —, et la restauration est admise comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours atteindre le seuil plancher du palier (100 crédits pour le palier sandbox utilisé pour la plupart des études/démos). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.

Une lacune réelle : les sauvegardes nocturnes sont écrites dans un compartiment (bucket) à l'intérieur du projet, et ce compartiment ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même est récupérable pendant 30 jours. Si vous avez personnalisé les données de Spoolman et souhaitez les conserver, copiez une sauvegarde en dehors (vers Google Drive ou un bucket externe au projet) avant la suppression. Pour une installation par défaut sans données irremplaçables, cela n'a pas d'importance.

### Ne payer que pendant son utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois la fenêtre de restauration de 30 jours écoulée, l'alternative consiste à supprimer purement et simplement Spoolman et à le redéployer plus tard. Un redéploiement coûte à nouveau les frais de module (les builds sont inclus) — 40 crédits (4,00 $) dans votre propre projet, ou 36 crédits dans un projet géré par RAD.

La suppression ne fait économiser de l'argent que si Spoolman devait autrement rester inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son propre coût de fonctionnement journalier — par rapport au total du projet personnel ci-dessus (environ 3,04 $ par jour), cela représente environ 2 jours ou plus, ou environ 1 jour ou plus dans un projet géré par RAD (117 crédits par jour). La majeure partie du coût de fonctionnement ici correspond à la base de données et aux frais partagés du cluster ; ils ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, de sorte que la suppression de Spoolman alors que quelque chose d'autre partage le projet n'économise que la part de calcul propre à cette application.

Conservez d'abord les données : les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde à l'extérieur avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour la sienne. Tout est supprimé à la fin de la session et les crédits non utilisés sont restitués au formateur.
- **Environnements gérés, pour les cabinets de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le solde du portefeuille baisse, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de frais imprévus. À la fin, le partenaire remet le projet et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou paiement mobile.

**Sources (8 octobre 2026) :** prix publics de l'API Google Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les frais propres de RAD et les estimations de crédits quotidiens ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restauration. Il n'existe actuellement aucune solution SaaS hébergée commerciale vérifiée pour Spoolman, aucun prix de concurrent n'est donc cité.

## 1. Vue d'ensemble {#1-overview}

Spoolman s'exécute sous la forme d'un pod Python/FastAPI unique — il n'y a pas de charge de travail de frontend séparée ; l'interface utilisateur Vue/Quasar est intégrée et servie par le même processus. Le déploiement assemble un ensemble minimal de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Image préconstruite `ghcr.io/donkie/spoolman`, 1 vCPU / 512 Mo par défaut |
| Base de données | Cloud SQL pour PostgreSQL 15 | Obligatoire — ce module standardise sur Postgres (Spoolman en amont prend également en charge MySQL/SQLite/CockroachDB) |
| Stockage objet | Aucun | Spoolman conserve tout son état dans Postgres ; aucun bucket GCS n'est provisionné |
| Cache | Aucun | Spoolman n'a aucune intégration Redis/cache |
| Secrets | Secret Manager | Uniquement le mot de passe de base de données généré automatiquement — Spoolman n'a pas de secret d'amorçage administrateur/clé API propre |
| Ingress | Service Kubernetes | Aucune adresse publique par défaut (`ClusterIP`) |

**Valeurs par défaut judicieuses à connaître au préalable :**

- **PostgreSQL 15 est le seul moteur pris en charge dans ce module.** `database_type`
  est figé par `Spoolman_Common` ; Spoolman en amont prend également en charge MySQL et
  CockroachDB via des variables d'environnement, mais ce module n'expose pas ce choix.
- **Aucun build personnalisé.** `container_image_source = "prebuilt"` déploie
  `ghcr.io/donkie/spoolman` directement — il n'y a pas de Dockerfile, pas d'étape
  Cloud Build.
- **Aucun job d'initialisation.** Le socle (Foundation) crée automatiquement le rôle et la base de données Postgres ;
  Spoolman exécute automatiquement ses propres migrations Alembic à chaque démarrage de conteneur.
- **Aucun secret d'application.** Spoolman est livré **sans aucune authentification** —
  quiconque peut atteindre le Service dispose d'un accès complet en lecture/écriture à l'inventaire.
  Il n'y a pas de portail de connexion à amorcer et rien n'est généré dans Secret Manager
  au-delà du mot de passe de la base de données.
- **`service_type = "ClusterIP"` par défaut**, de sorte que le site n'a pas d'adresse
  publique. Ouvrez-le sur votre propre ordinateur avec `kubectl port-forward` (section D).
- **Pour l'utiliser depuis Internet**, conservez `ClusterIP` et définissez
  `enable_custom_domain = true`, `enable_iap = true`, le client IAP et
  `iap_authorized_users` : les utilisateurs se connectent d'abord avec Google. IAP nécessite un
  client OAuth, qu'une personne doit créer. `LoadBalancer`, ou
  `enable_custom_domain` sans IAP, est public sans aucune connexion.
- **Un site installé avant ce paramètre par défaut** perd son adresse publique lors de sa prochaine
  mise à jour, sauf si `service_type` a été défini. Ses données restent intactes.
- **`reserve_static_ip = false` par défaut.** Spoolman n'incorpore aucune URL
  auto-réféérente dans la configuration au démarrage (seule `SPOOLMAN_CORS_ORIGIN`
  compte, et uniquement pour l'accès inter-domaines), ce qui permet à ce module de préserver le
  quota d'adresses IP statiques souvent restreint du projet en n'en réservant pas.
- **Les connexions utilisent la boucle locale (loopback) du sidecar cloud-sql-proxy, et non TCP.**
  La couche SQLAlchemy de Spoolman construit sa connexion via `URL.create()` (un
  objet structuré, pas une concaténation de chaînes), de sorte que `127.0.0.1` passe
  proprement sans problème d'analyse d'URL et sans configuration TLS/`sslmode` nécessaire.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Spoolman {#a-gke-autopilot--the-spoolman-workload}

Spoolman s'exécute sous la forme d'un unique déploiement/pod sur Autopilot, qui facture le
processeur et la mémoire réellement demandés par le pod.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Spoolman pour
  les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche le
  Service.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot et l'autoscaling sont gérés.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Spoolman stocke toutes les données d'inventaire (bobines, filaments, fabricants, historique d'utilisation)
dans une instance gérée Cloud SQL pour PostgreSQL 15. Le pod y accède de manière privée
par l'intermédiaire du sidecar **Cloud SQL Auth Proxy** via la boucle locale (loopback) ; aucune IP publique n'est
exposée. Il n'y a pas de job d'initialisation — Spoolman applique ses propres migrations de schéma
à chaque démarrage.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les
[Sorties](#5-outputs). Consultez [App_GKE](App_GKE.md) pour le modèle de connexion,
les sauvegardes et la rotation des mots de passe.

### C. Secret Manager {#c-secret-manager}

Seul le mot de passe de base de données généré automatiquement réside dans Secret Manager — Spoolman
n'a pas de compte administrateur ou de clé API propre à amorcer.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~spoolman"
  gcloud secrets versions access latest --secret=<db-password-secret> --project "$PROJECT"
  ```

### D. Réseau et ingress {#d-networking--ingress}

Le Service n'est accessible que depuis l'intérieur du cluster par défaut
(`service_type = "ClusterIP"`). Pour ouvrir le site sur votre propre ordinateur :

```bash
kubectl port-forward -n "$NAMESPACE" "svc/$NAMESPACE" 8000:80
# then open http://localhost:8000
```

- **Console :** Kubernetes Engine → Services & Ingress.
- **CLI :**
  ```bash
  kubectl get svc -n "$NAMESPACE" -o wide
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, le CDN et Cloud Armor.

### E. Cloud Logging et Monitoring {#e-cloud-logging--monitoring}

Les logs des conteneurs affluent vers Cloud Logging ; les métriques de GKE et Cloud SQL affluent vers Cloud
Monitoring, avec des tests de disponibilité (uptime checks) et des politiques d'alerte optionnels.

- **Console :** Logging → Logs Explorer (Explorateur de logs) ; Monitoring → Dashboards / Alerting (Tableaux de bord / Alertes).
- **CLI :**
  ```bash
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  ```

---

## 3. Comportement de l'application Spoolman {#3-spoolman-application-behaviour}

- **Aucun job de configuration de base de données au premier déploiement.** Contrairement à la plupart des modules d'application de
  ce catalogue, Spoolman ne nécessite aucun job `db-init` — le socle crée le
  rôle et la base de données Postgres, et les propres migrations Alembic de Spoolman s'exécutent
  automatiquement à chaque démarrage du conteneur (y compris au tout premier démarrage).
- **Aucune authentification.** Il n'y a pas de page de connexion, pas de compte administrateur et pas de barrière par clé
  API. Quiconque peut atteindre le Service peut afficher et modifier l'intégralité
  de l'inventaire. Par défaut, seul le cluster le peut ; maintenez ce comportement ou activez-le conjointement
  avec IAP.
- **Chemin de santé.** `/api/health` est public et non authentifié, renvoyant un
  statut JSON 200/OK une fois que le serveur (et sa connexion à la base de données) est opérationnel. Les sondes de
  démarrage et de vivacité ciblent toutes deux ce chemin.
- **Moteur de base de données verrouillé sur Postgres.** La propre variable d'environnement
  `SPOOLMAN_DB_TYPE` de Spoolman sélectionne le moteur ; ce module la définit toujours sur
  `postgres`. Ne la désactivez jamais via `environment_variables` — sans elle,
  Spoolman bascule silencieusement vers un fichier SQLite local au conteneur éphémère
  sans aucune erreur.
- **Inspecter la connectivité Cloud SQL :**
  ```bash
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep -i spoolman_db
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls
les paramètres spécifiques ou notables pour Spoolman sont répertoriés ; toutes les autres entrées sont
héritées de [App_GKE](App_GKE.md) avec leur comportement standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `spoolman` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_display_name` | `Spoolman` | Nom explicite. |
| `application_version` | `latest` | Tag d'image extrait de `ghcr.io/donkie/spoolman`. Véritablement préconstruit — aucun problème de Dockerfile ou de paramétrage de build-arg. |

### Groupe 4 — Conteneur et dimensionnement {#group-4--container--scale}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `prebuilt` | Transmis au socle — obligatoire, sous peine de voir la valeur par défaut `"custom"` déclencher silencieusement une tentative de build Kaniko sans Dockerfile. |
| `container_port` | `8000` | Port d'écoute par défaut de Spoolman. |
| `container_resources` | `{ cpu_limit = "1000m", memory_limit = "512Mi" }` | Amplement suffisant pour un outil de suivi de filament monoposte (single-tenant). |
| `min_instance_count` / `max_instance_count` | `0` / `1` | La réduction à zéro (scale-to-zero) est sûre — Spoolman n'effectue aucun traitement en arrière-plan. |

### Groupe 16 — Base de données {#group-16--database}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `db_host_env_var_name` | `SPOOLMAN_DB_HOST` | Fait référence à `DB_HOST` du socle (`127.0.0.1` via le sidecar cloud-sql-proxy sur GKE). |
| `db_user_env_var_name` | `SPOOLMAN_DB_USERNAME` | Fait référence à `DB_USER`. |
| `db_password_env_var_name` | `SPOOLMAN_DB_PASSWORD` | Fait référence à `DB_PASSWORD`. |
| `db_name_env_var_name` | `SPOOLMAN_DB_NAME` | Fait référence à `DB_NAME`. |
| `db_port_env_var_name` | `SPOOLMAN_DB_PORT` | Fait référence à `DB_PORT`. |
| `application_database_name` / `application_database_user` | `spoolman` / `spoolman` | Immuable après le premier déploiement. |

### Groupe 14 — Stockage et système de fichiers {#group-14--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `false` | Aucun bucket GCS nécessaire — tout l'état réside dans Cloud SQL. |
| `enable_nfs` | `false` | Aucun système de fichiers partagé nécessaire. |

### Groupe 19 — Réseau {#group-19--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `ClusterIP` | Spoolman n'a pas de connexion, il n'obtient donc aucune adresse publique par défaut. |
| `reserve_static_ip` | `false` | Préserve le quota d'adresses IP statiques du projet ; Spoolman n'incorpore aucune URL auto-référente dans la configuration au démarrage. |

### Groupe 10 — Sondes et cycle de vie {#group-10--probes--lifecycle}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe_config` | HTTP `/api/health`, délai de 10 s | Public, non authentifié. |
| `health_check_config` | HTTP `/api/health`, période de 30 s | Public, non authentifié. |

Toutes les autres entrées (CI/CD, sauvegardes, VPC-SC, Cloud Armor, IAP, Redis, PVC avec état)
sont héritées de [App_GKE](App_GKE.md) avec un comportement standard —
Spoolman n'en utilise aucune par défaut.

---

## 5. Sorties {#5-outputs}

| Sortie | Description |
|---|---|
| `service_name` | Nom du Service Kubernetes. |
| `namespace` | Espace de noms Kubernetes (namespace). |
| `service_cluster_ip` | ClusterIP interne. |
| `service_external_ip` | IP externe, uniquement avec `service_type = "LoadBalancer"`. |
| `service_url` | URL du site. Avec `ClusterIP`, il s'agit d'un nom que seul le cluster peut ouvrir. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données de l'application / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison (endpoint) / port de la base de données. |
| `storage_buckets` | Toujours vide — Spoolman n'a pas besoin de bucket GCS. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry (lorsque la mise en miroir est activée). |
| `monitoring_enabled` | Statut de la surveillance. |
| `initialization_jobs` | Toujours vide — Spoolman n'a pas besoin de job d'initialisation. |
| `kubernetes_ready` | Indique si la charge de travail se déclare prête. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et statut CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service
> dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `SPOOLMAN_DB_TYPE` (auto-injecté `postgres`) | Ne jamais désactiver via `environment_variables` | Critique | La désactivation bascule silencieusement vers un fichier SQLite local au conteneur éphémère — aucune erreur, et toutes les données sont perdues à chaque redémarrage du pod. |
| `application_database_name` / `application_database_user` | À définir une seule fois | Critique | Immuable après le premier déploiement ; le renommage recrée la base de données / l'utilisateur et détruit toutes les données. |
| `container_image_source` | `prebuilt` (ne pas remplacer par `custom`) | Critique | Définir `"custom"` déclenche une tentative de build Kaniko sur un module sans Dockerfile — le build échoue complètement. |
| `service_type` | `ClusterIP` (par défaut) | Critique | Spoolman n'a pas de connexion. Avec `LoadBalancer`, ou un domaine personnalisé sans IAP, quiconque trouve l'adresse peut lire et modifier l'intégralité de l'inventaire de filaments. |
| `SPOOLMAN_DB_QUERY` | Laisser vide sauf en cas de dépannage | Moyen | Échappatoire pour un repli TCP + `sslmode` — nécessaire uniquement si le chemin de connexion par boucle locale (loopback) s'avère un jour peu fiable ; non requis pour un fonctionnement normal. |
| `reserve_static_ip` | `false` (par défaut) | Faible | Ne définissez `true` que si vous avez besoin d'une IP stable pour l'inclusion sur liste blanche DNS/pare-feu — le quota d'adresses IP statiques du projet est limité et partagé entre les tenants. |
| `min_instance_count` | `0` (par défaut) | Faible | Spoolman n'effectue aucun traitement en arrière-plan, la réduction à zéro (scale-to-zero) est donc sûre. |

---

Pour le comportement du socle mentionné tout au long de ce document — Workload Identity,
mise à l'échelle, ingress et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez
**[App_GKE](App_GKE.md)**. La configuration d'application spécifique à Spoolman partagée
avec la variante Cloud Run est décrite dans
**[Spoolman_Common](Spoolman_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Spoolman sur GKE Autopilot](../labs/Spoolman_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Spoolman sur Google Cloud Run](Spoolman_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Spoolman Common — Configuration d'application partagée](Spoolman_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Grocy sur GKE Autopilot](Grocy_GKE.md), [Mealie sur GKE Autopilot](Mealie_GKE.md), [Homebox sur GKE Autopilot](Homebox_GKE.md), [Wallos sur GKE Autopilot](Wallos_GKE.md) dans la solution **Gestion de la maison et du quotidien** (Home & Life Management).
