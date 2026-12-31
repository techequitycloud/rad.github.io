---
title: "NocoDB sur GKE Autopilot"
description: "Référence de configuration pour déployer NocoDB sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/NocoDB_GKE.md @ cd6b5825 sha256:0a3e4f1ed9cd -->

# NocoDB sur GKE Autopilot {#nocodb-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/NocoDB_GKE.png" alt="NocoDB on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

NocoDB est une alternative open-source à Airtable qui transforme n'importe quelle base de données en tableur intelligent doté d'une interface no-code, d'API REST et GraphQL, et d'automatisations intégrées. Ce module déploie NocoDB sur **GKE Autopilot** par-dessus le socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure Google Cloud et Kubernetes partagée.

Ce guide se concentre sur les services cloud utilisés par NocoDB et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte NocoDB sur RAD, et comment cela se compare {#what-nocodb-costs-on-rad-and-how-that-compares}

**NocoDB sur le module GKE Autopilot de RAD coûte environ 93 à 166 $ par mois, les frais de module étant facturés une seule fois en crédits RAD.** GKE Autopilot convient à NocoDB qui doit rester actif, s'adapter à plusieurs pods ou s'exécuter aux côtés d'autres charges de travail Kubernetes ; pour un coût minimal, le [module Cloud Run](NocoDB_CloudRun.md) exécute le même NocoDB pour environ 69 $ par mois. Si vous n'en avez besoin que de temps en temps — une démo, un projet saisonnier, un outil que vous évaluez —, un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires au lieu de payer pour le laisser inactif. Voir **Suspension gratuite**, ci-dessous. Les chiffres sont valables au 8 octobre 2026 ; les sources sont listées à la fin de cette section.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

RAD déploie **NocoDB**, qui est open-source, il n'y a donc pas de frais de licence par utilisateur. Vous payez pour
trois éléments :

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 110 crédits (11 $ US au prix de la recharge) | 99 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **93 $ par mois** pour la configuration par défaut (tableau ci-dessous) — davantage si ce n'est pas votre seul cluster Autopilot | Comptabilisé à l'heure en crédits ; RAD publie **115 crédits par jour**, soit environ 3 450 par mois (environ 345 $ au prix de la recharge ; estimé à partir des prix publics de Google, et incluant les frais de cluster) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

**Pourquoi les deux colonnes diffèrent.** Le chiffre géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ US par mois) et la fondation partagée du projet. Dans votre propre projet, le niveau gratuit de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que le chiffre du projet propre suppose. Il est estimé à partir des prix catalogue de Google, car il n'y a pas encore suffisamment d'historique GKE géré par RAD pour le mesurer, de sorte que la confirmation de déploiement ne le cite pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ US pour une recharge unique, et moins pour un plan mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas un deuxième ensemble de ces éléments.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 1 vCPU / 1 Go | 36,08 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ si c'est votre seul cluster, sinon ~73 $ |
| **Total** | **environ 93 $** (environ 166 $ si ce n'est pas votre seul cluster Autopilot) |

### Comment cela se compare {#how-it-compares}

| Option | Prix | Qui l'exécute |
|---|---|---|
| Airtable, formule Team | 20 $/utilisateur/mois, facturé annuellement | Airtable. Par utilisateur ; ce que NocoDB est conçu pour remplacer |
| Airtable, formule Business | 45 $/utilisateur/mois, facturé annuellement | Airtable |
| NocoDB Cloud, Plus | environ 12-15 $/mois, utilisateurs illimités | Formule hébergée propre à NocoDB Labs pour le même projet open-source |
| NocoDB Cloud, Business | environ 24-30 $/mois, utilisateurs illimités | NocoDB Labs |
| **RAD, Cloud Run, votre propre projet** | **Environ 69 $**, plus 8 $ par déploiement | L'automatisation de RAD, dans votre projet |
| **RAD, Cloud Run, un projet géré par RAD** | **Environ 780 crédits (62–78 $)** | RAD |
| RAD, GKE Autopilot | Voir le [guide GKE](NocoDB_GKE.md) | RAD |

**Airtable facture par utilisateur ; le coût de RAD correspond à l'infrastructure, qui n'augmente pas avec l'effectif.** Une équipe de cinq personnes sur la formule Team d'Airtable paie 100 $/mois avant tout ajout d'automatisation ; la même équipe sur un projet personnel RAD paie un coût d'exécution fixe quel que soit le nombre de personnes disposant d'un accès. La tarification illimitée de NocoDB Cloud constitue la comparaison la plus proche, puisqu'il s'agit du même projet open-source hébergé par son mainteneur — le chiffre pour un projet personnel RAD se situe sous sa formule Plus et son chiffre pour un projet géré par RAD se rapproche de sa formule Business, pour une infrastructure que vous pouvez également inspecter et migrer à tout moment.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si NocoDB s'exécute dans **un projet géré par RAD**, vous disposez d'une seconde option qui va bien
au-delà de la mise à l'échelle à zéro : **supprimer l'ensemble du projet et le restaurer dans un délai de 30 jours pour un coût quasi nul.** Cela convient beaucoup mieux à NocoDB dont vous n'avez besoin qu'occasionnellement — une démo, une évaluation, un projet saisonnier — que de le faire tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment ça fonctionne.** Supprimer un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas immédiatement le projet : il le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est prélevé pendant cette attente. Contrairement à la suppression d'un seul module, cela ne supprime pas la base de données, le cluster ou la ressource de calcul un par un — l'ensemble du projet, et tout ce qu'il contient, s'arrête tout simplement.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, le propriétaire du projet peut le
  restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande d'exécuter
  **Update** sur chaque déploiement pour confirmer que tout est revenu. Comme rien n'a été
  détruit individuellement, cette mise à jour (Update) retrouve les mêmes ressources déjà présentes — c'est une vérification, pas un
  rebuild, et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ainsi, un mois d'utilisation occasionnelle peut coûter quelques dollars, et non les 345 $ par mois nécessaires pour le maintenir actif.** Déployez NocoDB, utilisez-le pendant un moment, supprimez le projet. Restaurez-le la prochaine fois que vous en aurez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois et le temps pendant lequel NocoDB a réellement été actif.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet personnel où RAD gère uniquement
  la facturation), et vous le restaurez vous-même dans les 30 jours — après quoi, Google le supprime définitivement.
  La restauration est admise comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours couvrir
  le plan minimal (100 crédits pour le palier bac à sable utilisé pour la plupart des études et démos). Google indique que la plupart
  des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Un vrai manque : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un bucket à l'intérieur du
  projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet
  lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé NocoDB et souhaitez conserver ce travail, exportez une
  sauvegarde (vers Google Drive ou un bucket hors du projet) avant la suppression. Pour une installation par défaut sans élément irremplaçable, cela n'a aucune importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la fenêtre de 30 jours
passée, la façon d'arrêter de payer est de supprimer le déploiement et de le redéployer lorsque vous
en avez besoin.**

- **Ce que coûte un nouveau déploiement.** À nouveau les frais de module (les builds sont inclus) : 110 crédits (11,00 $) dans votre propre projet, ou 99
  crédits dans un projet géré par RAD. La suppression permet de faire des économies dès lors que NocoDB serait sinon resté inutilisé pendant
  environ 4 jours ou plus dans votre propre projet (environ 3,10 $ par
  jour), ou environ 1 jour ou plus dans un projet géré par RAD (115 crédits par
  jour).
- **La majeure partie du coût d'exécution provient généralement de la base de données et de toute machine virtuelle partagée de fichiers ou de cache.** Celles-ci ne s'arrêtent que lorsque plus rien dans le projet ne les utilise ; par conséquent, supprimer NocoDB alors qu'un autre élément partage le projet ne permet d'économiser que la partie calcul propre à cette application.
- **Protégez vos données en priorité.** Les sauvegardes nocturnes sont envoyées vers un bucket situé à l'intérieur du déploiement et sont supprimées avec celui-ci. Veillez donc à copier la sauvegarde la plus récente en dehors du déploiement avant de le supprimer si vous souhaitez la conserver. Les pièces jointes se trouvent dans le bucket `uploads`, qui est également supprimé avec le déploiement et n'est pas inclus dans la sauvegarde nocturne ; pensez également à les copier.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur lance une session pour une classe. Chaque participant obtient NocoDB dans son propre projet Google Cloud pour une durée de 15 minutes à 24 heures, dans la limite d'un crédit alloué par le formateur. Autrement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application ainsi que ses données. Soit le formateur finance chaque emplacement, soit chaque participant paie pour son propre compte. Tout est supprimé à la fin de la session et les crédits inutilisés sont restitués au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute NocoDB pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement les comptes avec le client. Si le solde du portefeuille devient insuffisant, la facturation est mise en pause et les données sont conservées, de sorte que personne ne reçoit de prélèvement imprévu. À la fin, le partenaire transfère le projet et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par
  carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix publics de Google Cloud issus de l'API Cloud Billing Catalog ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de récupération de 30 jours et ce qu'il advient des objets Cloud Storage sans suppression différée (soft delete) ; frais RAD et estimations des crédits quotidiens sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [tarification de NocoDB](https://nocodb.com/pricing) ; [tarification d'Airtable](https://airtable.com/pricing). Les prix sont susceptibles d'échanger ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

NocoDB s'exécute en tant que charge de travail Node.js. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pods Node.js, 1 vCPU / 1 Go par défaut, mise à l'échelle horizontale automatique |
| Base de données | Cloud SQL pour PostgreSQL 15 | Moteur par défaut ; MySQL 8.0 est également pris en charge via `database_type` |
| Stockage d'objets | Cloud Storage | Le bucket `uploads` est monté sur `/usr/app/data` et contient les pièces jointes (voir ci-dessous) |
| Cache (optionnel) | Redis | Désactivé par défaut ; requis en cas d'exécution de plusieurs réplicas |
| Secrets | Secret Manager | Secret JWT généré automatiquement (`NC_AUTH_JWT_SECRET`), mot de passe du premier administrateur et mot de passe de la base de données |
| Ingress | Cloud Load Balancing | LoadBalancer externe, domaine personnalisé facultatif + certificat géré |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est le choix par défaut.** MySQL 8.0 est également pris en charge ; définissez `database_type` avant le premier apply.
- **NocoDB se connecte via une adresse IP privée TCP, et non via le socket du proxy d'authentification.** Le conteneur secondaire (sidecar) du proxy d'authentification Cloud SQL est activé par défaut dans la variante GKE (`enable_cloudsql_volume
  = true`), mais le constructeur d'URL interne de NocoDB requiert un hôte TCP — c'est l'adresse IP privée qui est utilisée, et non le chemin du socket Unix.
- **NFS est désactivé par défaut.** NocoDB n'a aucune dépendance envers un système de fichiers partagé. Les pièces jointes sont conservées dans le bucket `uploads`, que le module monte sur `/usr/app/data` (voir la section 2C).
- **Redis est désactivé par défaut.** Un seul réplica s'exécute sans Redis ; activez-le avant d'effectuer un scale-up au-delà d'un pod.
- **Le secret JWT est généré automatiquement** et stocké dans Secret Manager. Ne le faites pas pivoter (rotate) après le premier apply — toutes les sessions existantes et tous les jetons API seraient immédiatement invalidés.
- **Mot de passe administrateur généré.** NocoDB crée le compte à son démarrage, avant que le site ne soit public. La sortie `admin_password_secret` nomme le secret Secret Manager qui contient le mot de passe de `admin@example.com`.
- **NocoDB gère ses propres migrations de base de données au premier démarrage.** Aucun job d'initialisation externe n'est requis, bien qu'un job `db-init` soit tout de même fourni pour créer la base de données et l'utilisateur.
- **Les sondes de santé ciblent `/api/v1/health`**, l'endpoint de santé dédié exposé par NocoDB.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail NocoDB {#a-gke-autopilot--the-nocodb-workload}

Les pods NocoDB sont planifiés sur Autopilot, qui facture le processeur (CPU) et la mémoire que les pods demandent réellement. Le scaling horizontal des pods (Horizontal Pod Autoscaling) dimensionne le déploiement entre le nombre minimal et maximal de réplicas.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail NocoDB pour afficher les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche l'adresse IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

Voir [App_GKE](App_GKE.md) pour la gestion d'Autopilot, de la mise à l'échelle et du type de charge de travail
(Deployment vs StatefulSet).

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

NocoDB stocke toutes les données de l'application (tables, vues, automatisations, données de lignes) dans une instance gérée Cloud SQL pour PostgreSQL 15. Les pods y accèdent via une connexion IP privée TCP. Lors du premier apply, un job d'initialisation crée la base de données de l'application et l'utilisateur ; NocoDB exécute ensuite ses propres migrations de schéma au démarrage.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les
  sauvegardes, les indicateurs et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, le nom de la base de données, l'utilisateur et le secret Secret Manager contenant
le mot de passe sont tous exposés dans les [Sorties](#5-outputs). Pour le modèle de connexion,
les sauvegardes automatisées et la rotation des mots de passe, consultez
[App_GKE](App_GKE.md).

### C. Cloud Storage — les pièces jointes sont conservées dans le bucket de téléversement (uploads) {#c-cloud-storage--attachments-are-kept-in-the-uploads-bucket}

`NocoDB_Common` déclare un bucket nommé `gcs-<application_name><prefix>-uploads` (`<prefix>` correspond à l'identifiant de locataire (tenant ID) suivi d'un hachage de 8 caractères) et le monte sur `/usr/app/data` avec GCS Fuse. NocoDB écrit les fichiers téléversés sous ce chemin, de sorte que les pièces jointes sont conservées dans le bucket et s'y trouvent toujours après le redémarrage d'un pod ou un nouveau déploiement (rollout). La variable `storage_buckets` provisionne un second bucket (par défaut `name_suffix =
"data"`) ; NocoDB ne l'utilise pas.

- **Ce qui a été testé.** Sur un déploiement GKE le 25 décembre 2026, un fichier joint était toujours présent, identique, après un redémarrage et un nouvel apply. Le fait que les fichiers soient perdus sans le point de montage est le comportement par défaut documenté de NocoDB ; nous ne l'avons pas testé.
- **Déploiements existants : téléchargez vos pièces jointes avant de faire une mise à jour.** Les fichiers téléversés avant cette modification se trouvent à l'intérieur du pod. La mise à jour remplace le pod et ils sont perdus. Rien ne se charge de les copier dans le bucket. Téléchargez-les d'abord depuis NocoDB, puis rattachez-les ensuite.
- **Vos propres `gcs_volumes` sont ajoutés à ce point de montage.** Un volume supplémentaire ne le supprime pas.
- **Le point de montage est omis uniquement si un autre élément se trouve à l'emplacement `/usr/app/data` :** l'une
  de vos entrées `gcs_volumes` avec ce paramètre `mount_path`, ou
  le disque partagé (`enable_nfs` avec `nfs_mount_path = "/usr/app/data"`) ou un
  disque persistant (`stateful_pvc_enabled` avec `stateful_pvc_mount_path =
  "/usr/app/data"`).
  Les attachements se font alors sur ce point de montage à la place. Rien ne copie les fichiers déjà présents dans le
  bucket. Cette règle a été vérifiée dans un plan, et non sur un site en cours d'exécution.
- **Avec `create_cloud_storage = false`**, le module ne crée aucun bucket mais
  monte tout de même `gcs-<application_name><prefix>-uploads`. Créez d'abord un bucket portant ce nom,
  sinon le site ne démarre pas (d'après le code, non testé).
- **Les liens vers les pièces jointes sont temporaires.** NocoDB les signe, si bien qu'un lien enregistré cesse de fonctionner. Ouvrez à nouveau l'enregistrement pour en obtenir un nouveau.
- **Plus d'une instance.** Toutes les instances montent le même bucket, elles voient donc les mêmes fichiers. Cela n'a pas été testé.
- **`GCS_BUCKET_NAME` n'est pas utilisé.** Il est injecté avec le nom du bucket `uploads`, mais le script de point d'entrée ne le lit jamais (pas plus que la variable `GCS_BASE_URL`, spécifique à GKE). NocoDB accède au bucket par le point de montage, et non via l'API Cloud Storage.

Pour consulter les buckets :

- **Console :** Cloud Storage → Buckets → sélectionnez le bucket provisionné.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<bucket-name>/      # bucket name is in the Outputs
  ```

Consultez [App_GKE](App_GKE.md) pour en savoir plus sur CMEK et les options de bucket supplémentaires.

### D. Cache Redis (facultatif) {#d-redis-cache-optional}

Redis sert de support à la couche de cache de NocoDB et, dans les déploiements à réplicas multiples, maintient la cohérence de l'état du cache entre les pods. Redis est désactivé par défaut ; un paramètre `redis_host` doit être fourni lorsqu'il est activé.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  ```

### E. Secret Manager {#e-secret-manager}

Le secret JWT de NocoDB (`NC_AUTH_JWT_SECRET`) et le mot de passe de la base de données sont stockés en tant que secrets Secret Manager et injectés dans les pods à l'exécution ; aucune valeur en clair n'apparaît jamais dans la configuration.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Le nom du secret du mot de passe de la base de données se trouve dans les [Sorties](#5-outputs). Voir
[App_GKE](App_GKE.md) pour l'intégration et la rotation de Secret Store CSI.

### F. Réseau et ingress {#f-networking--ingress}

Par défaut, la charge de travail est exposée via une adresse IP externe de Cloud Load Balancing. Un domaine personnalisé avec un certificat géré par Google peut être activé, et une adresse IP statique peut être réservée afin que l'adresse survive aux redéploiements.

- **Console :** Services réseau → Équilibrage de charge ; Réseau VPC → Adresses IP.
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et
les détails de l'IP statique.

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

La sortie standard (stdout/stderr) des pods est acheminée vers Cloud Logging ; les métriques de GKE et de Cloud SQL vont vers Cloud Monitoring. Des tests de disponibilité (uptime checks) facultatifs ciblant `/api/v1/health` ainsi que des politiques d'alerte sont disponibles.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application NocoDB {#3-nocodb-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation (`db-init`) crée la
  base de données NocoDB et l'utilisateur avant le démarrage de l'application. Il est idempotent et peut
  être relancé sans risque.
- **Migrations gérées par l'application.** NocoDB exécute ses propres migrations de schéma de base de données au
  premier démarrage — il n'est pas nécessaire de configurer des jobs de migration externes.
- **Secret JWT.** `NC_AUTH_JWT_SECRET` est généré automatiquement et stocké dans
  Secret Manager. Ne le faites pas pivoter après le premier déploiement ; toutes les sessions et
  tous les tokens API existants seraient immédiatement invalidés si le secret changeait.
- **Premier administrateur.** Connectez-vous en tant que `admin@example.com` avec le mot de passe lu par
  `gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"`.
  NocoDB crée le compte à son démarrage, avant que le site ne soit public. Un site qui possède
  déjà des utilisateurs n'est pas modifié : sur un site existant, vérifiez la liste des utilisateurs pour identifier les comptes que vous ne
  connaissez pas.
  Les visiteurs peuvent toujours créer des comptes ordinaires.
- **Les fichiers joints sont conservés dans le bucket `uploads`.** Le module le monte à
  l'emplacement `/usr/app/data`. Les fichiers téléchargés avant la création de ce montage se trouvent à l'intérieur du
  pod et sont perdus lorsqu'une mise à fin les remplace — téléchargez-les au préalable (voir la section 2C).
  La variable d'environnement injectée `GCS_BUCKET_NAME` n'est pas lue par le script de point d'entrée.
- **Variables d'environnement NC_DB_* .** Le Dockerfile personnalisé dans `NocoDB_Common` associe
  les variables de connexion standard `DB_*` (injectées par le socle) aux
  noms `NC_DB_*` attendus par NocoDB. Lorsque `container_image_source = "prebuilt"`,
  cette association n'est pas appliquée — configurez les variables `NC_DB_*` manuellement via
  `environment_variables`.
- **Chemin de santé.** Les sondes de disponibilité (readiness) et de vivacité ciblent `/api/v1/health`, qui
  renvoie le code HTTP 200 lorsque NocoDB est prêt à accepter des requêtes.
- **Sessions avec réplicas multiples.** Si vous utilisez plusieurs pods sans Redis, NocoDB ne peut pas
  partager l'état des sessions ou du cache ; les utilisateurs risquent d'être déconnectés lorsque les requêtes sont routées vers un
  autre pod. Activez Redis et définissez `redis_host` avant de passer à plus d'un réplica.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement de la même manière que sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour NocoDB sont répertoriés ; tous les autres paramètres d'entrée sont hérités de [App_GKE](App_GKE.md) avec son comportement et ses valeurs par défaut standards.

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
| `application_name` | `nocodb` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_display_name` | `NocoDB` | Nom convivial affiché dans la console. |
| `application_description` | _(défini)_ | Annotation de description de la charge de travail. |
| `application_version` | `latest` | Tag de version de l'image NocoDB ; épinglez une version spécifique pour la production. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_resources` | `{ cpu_limit = "1000m", memory_limit = "1Gi" }` | Limites de CPU et de mémoire pour le pod NocoDB ; mémoire minimale de `1Gi`. |
| `min_instance_count` | `1` | Réplicas minimum. Garder ≥ 1 pour éviter les retards de démarrage à froid. |
| `max_instance_count` | `10` | Nombre maximal de réplicas (plafond de l'autoscaler). |
| `container_port` | `8080` | NocoDB écoute sur le port 8080. |
| `enable_cloudsql_volume` | `true` | Sidecar Cloud SQL Auth Proxy (connexion via IP privée, pas de socket). |
| `enable_vertical_pod_autoscaling` | `false` | Laisser Autopilot ajuster automatiquement les requêtes de ressources. |
| `container_image_source` | `custom` | `custom` effectue le build via Cloud Build avec le mapping NC_DB_* ; `prebuilt` déploie une image existante. |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres supplémentaires non secrets injectés dans le conteneur. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager pour des secrets supplémentaires. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Comment le service est exposé. |
| `session_affinity` | `ClientIP` | Routage persistant (sticky routing) ; recommandé pour un comportement cohérent des sessions NocoDB. |
| `workload_type` | `null` | Résolution automatique vers `Deployment` ; ne définissez `StatefulSet` que si un stockage par pod est nécessaire. |
| `network_tags` | `["nfsserver"]` | Tags de nœud/pod ; `nfsserver` est requis si NFS est activé. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; c'est le cluster qui détermine les tags de ses machines. |

### Groupe 7 — StatefulSet {#group-7--statefulset}

Options de StatefulSet (modèles de PVC, service sans tête, gestion des pods, stratégie de mise à jour, fsGroup) — voir [App_GKE](App_GKE.md). Généralement non requises
pour NocoDB, qui stocke son état dans PostgreSQL et GCS.

### Groupe 8 — Quota de ressources {#group-8--resource-quota}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_resource_quota` | `false` | Plafonner les comptes de CPU/mémoire/objets de l'espace de noms. |
| `quota_memory_requests` / `quota_memory_limits` | `""` | **Doit utiliser des unités binaires (`4Gi`, `8192Mi`)** — les entiers nus sont lus comme des octets et bloquent toute planification. |

### Groupe 9 — Politiques de fiabilité {#group-9--reliability-policies}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protéger la disponibilité pendant les mises à niveau de nœuds. |
| `pdb_min_available` | `1` | Nombre minimal de pods disponibles pendant les perturbations volontaires. |
| `enable_topology_spread` | `false` | Répartir les pods sur plusieurs zones. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe_config` / `startup_probe` | `/api/v1/health` | Sonde HTTP, délai initial de 30 s, 30 échecs autorisés. |
| `health_check_config` / `liveness_probe` | `/api/v1/health` | Sonde de vivacité HTTP. |
| `uptime_check_config` | disabled | Test de disponibilité Cloud Monitoring optionnel ciblant `/api/v1/health`. |
| `alert_policies` | `[]` | Politiques d'alerte métrique facultatives. |

### Groupe 11 — Jobs et tâches planifiées {#group-11--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour utiliser le job `db-init` intégré. |
| `cron_jobs` | `[]` | Kubernetes CronJobs récurrents (par ex., tâches personnalisées de synchronisation de données). |

### Groupe 12 — CI/CD et intégration GitHub {#group-12--cicd--github-integration}

Intégration standard App_GKE Cloud Build / Cloud Deploy — voir
[App_GKE](App_GKE.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | NFS n'est pas requis pour NocoDB. |
| `nfs_mount_path` | `/mnt/nfs` | Chemin de montage si NFS est activé. |

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provisionner les buckets GCS définis dans `storage_buckets`, ainsi que le bucket `uploads` qui contient les fichiers joints — voir la section 2C. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Buckets GCS à provisionner, en plus du bucket `uploads`. |
| `gcs_volumes` | `[]` | Points de montage GCS Fuse supplémentaires, ajoutés au montage `uploads` par défaut sur `/usr/app/data`. Une entrée avec ce `mount_path` prend sa place. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 15 — Cache Redis {#group-15--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Activer Redis. Requis lors de l'exécution de plus d'un réplica. |
| `redis_host` | `""` | Hôte Redis. Requis lorsque `enable_redis = true`. |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis facultatif (sensible). |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES` | PostgreSQL par défaut ; `MYSQL_8_0` également pris en charge. À définir avant le premier apply. |
| `application_database_name` | `nocodb` | Nom de la base de données. Immuable après le premier apply. |
| `application_database_user` | `nocodb` | Utilisateur de l'application. Immuable après le premier apply. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `enable_auto_password_rotation` | `false` | Rotation du mot de passe de la base de données sans interruption de service. |
| `enable_postgres_extensions` / `postgres_extensions` | `false` / `[]` | Extensions PostgreSQL optionnelles à installer. |

### Groupe 17 — Sauvegarde et maintenance {#group-17--backup--maintenance}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; augmenter à 30–90 pour la production/conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | options de restauration | Restaurer à partir d'une sauvegarde lors du déploiement. |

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
| `enable_iap` | `false` | Exiger la connexion Google en amont de NocoDB. Recommandé pour les espaces de travail internes. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Requis lorsque IAP est activé (sensible). |
| `iap_support_email` | `""` | Affiché sur l'écran de consentement OAuth. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

> Une personne autorisée à accéder à une application protégée par IAP réussit également la connexion Google des autres applications protégées par IAP dans le même projet :
> n'en prévoyez qu'une par projet, ou les mêmes personnes pour toutes. Plus de détails dans [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Groupe 21 — Cloud Armor {#group-21--cloud-armor}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attacher une politique Cloud Armor (WAF) au backend Ingress. |
| `admin_ip_ranges` | `[]` | CIDR autorisés à un accès privilégié. |
| `cloud_armor_policy_name` | `default-waf-policy` | Nom de la politique. |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel la charge de travail s'exécute. |
| `service_cluster_ip` | ClusterIP intra-cluster. |
| `stage_service_cluster_ips` | Mappage des ClusterIP pour les services spécifiques à l'étape (Cloud Deploy). |
| `service_external_ip` | IP externe du LoadBalancer (lorsqu'une IP statique est réservée). |
| `service_url` | URL pour accéder à NocoDB. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` | Nom de la base de données de l'application. |
| `database_user` | Utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe de `admin@example.com`. |
| `database_host` / `database_port` | Point de terminaison (IP privée) / port de la base de données. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | État et canaux de surveillance. |
| `initialization_jobs` / `db_import_job` | Noms des jobs de configuration et d'importation (facultatif). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | État et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et état CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `NC_AUTH_JWT_SECRET` | généré automatiquement (immuable) | Critique | Une rotation après le premier apply invalide immédiatement toutes les sessions et tous les tokens API. |
| `application_database_name` / `_user` | définir une fois | Critique | Immuable après le premier déploiement ; le renommage recrée la base de données/l'utilisateur et détruit les données. |
| `enable_backup_import` | `false` sauf restauration | Critique | L'activation sans fichier de sauvegarde valide fait échouer le job d'importation. |
| `quota_memory_requests` / `_limits` | unités binaires | Critique | Les entiers bruts sont des octets et bloquent toute planification. |
| `container_resources.memory_limit` | `1Gi` | Élevé | Le processus Node.js de NocoDB subit une OOM-kill en dessous de 512 Mio ; les charges de travail de production avec de nombreuses automatisations nécessitent 2 Gio. |
| `enable_redis` | `true` lorsque >1 réplica | Élevé | Plusieurs pods sans Redis entraînent une invalidation des sessions lorsque les requêtes sont acheminées vers différents pods. |
| `redis_host` | explicite si Redis activé | Élevé | Un hôte manquant provoque l'échec de toutes les connexions Redis au démarrage des pods. |
| `min_instance_count` | `1` | Élevé | `0` autorise des démarrages à froid (cold starts) pendant lesquels les rappels de webhook expirent et sont abandonnés. |
| `max_instance_count` | maintenir bas sans Redis | Moyen | Augmenter au-dessus de `1` sans Redis provoque l'invalidation des sessions. |
| `enable_iap` / `enable_cloud_armor` | activer pour l'interne | Moyen | NocoDB est autrement accessible publiquement depuis l'adresse IP de l'équilibreur de charge. |
| `backup_retention_days` | `7` (augmenter pour la production) | Moyen | Trop court pour la rétention de conformité. |
| `pdb_min_available` vs `min_instance_count` | laisser de la marge | Moyen | `1`/`1` peut bloquer les mises à niveau de nœuds (un seul pod ne peut pas être évincé). |
| `application_version` | épingler à un tag spécifique | Moyen | `latest` déclenche des mises à niveau non contrôlées à chaque reconstruction de conteneur. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, trafic entrant et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration d'application spécifique à NocoDB partagée avec la variante Cloud Run est décrite dans **[NocoDB_Common](NocoDB_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : NocoDB sur GKE Autopilot](../labs/NocoDB_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase.
- [NocoDB sur Google Cloud Run](NocoDB_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [NocoDB Common — Configuration d'application partagée](NocoDB_Common.md) — la configuration partagée par les deux cibles de déploiement.
