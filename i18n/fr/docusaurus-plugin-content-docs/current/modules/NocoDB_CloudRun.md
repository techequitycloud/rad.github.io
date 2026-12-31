---
title: "NocoDB on Google Cloud Run"
description: "Guide de référence de configuration pour déployer NocoDB sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/NocoDB_CloudRun.md @ cd6b5825 sha256:4eeedc0d84a3 -->

# NocoDB sur Google Cloud Run {#nocodb-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/NocoDB_CloudRun.png" alt="NocoDB on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

NocoDB est une alternative open-source à Airtable qui transforme n'importe quelle base de données en un tableur intelligent doté d'une interface sans code (no-code), d'API REST et GraphQL, et d'automatisations intégrées. Ce module déploie NocoDB sur **Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par NocoDB et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité du service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, référez-vous au [guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte NocoDB sur RAD, et comment cela se compare {#what-nocodb-costs-on-rad-and-how-that-compares}

**NocoDB sur le module Cloud Run de RAD coûte environ 69 $ par mois, les frais de module étant prélevés une seule fois en crédits RAD.** Vous avez besoin que NocoDB reste opérationnel en continu, s'étende sur plusieurs pods ou s'exécute à côté d'autres charges de travail Kubernetes — ou consultez le [guide GKE](NocoDB_GKE.md) pour cette option. Si vous n'en avez besoin que de manière occasionnelle — une démo, un projet saisonnier, un outil que vous évaluez —, un projet géré par RAD peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires, au lieu de payer pour le laisser inactif. Voir **Pause it for free** (Le suspendre gratuitement) ci-dessous. Les chiffres sont valables au 8 octobre 2026 ; les sources sont listées à la fin de cette section.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

RAD déploie **NocoDB**, qui est open-source, il n'y a donc pas de frais de licence par utilisateur. Vous payez pour
trois éléments :

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 75 crédits (8 $ US au prix de recharge) | 67,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation, environ **69 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **61 crédits par jour**, environ 1 830 par mois (environ 183 $ US au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ US pour une recharge unique, et moins pour un plan mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas un deuxième ensemble de ces éléments.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1x vCPU / 1 Gio (scaleToZero) | 11,58 $ US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| **Total** | **environ 69 $ US** |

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

- **Comment ça marche.** La suppression d'un projet géré par RAD délie d'abord sa
  facturation, puis demande à Google de supprimer le projet. Google ne supprime pas le
  projet immédiatement : il le conserve, récupérable, pendant 30 jours. Comme la
  facturation est déjà déliée, rien n'est facturé pendant cette attente. Contrairement à
  la suppression d'un module, cela ne détruit pas la base de données ou la ressource de
  calcul une par une — l'ensemble du projet, et tout ce qu'il contient, s'arrête
  simplement.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, le propriétaire du projet peut le
  restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande d'exécuter
  **Update** sur chaque déploiement pour confirmer que tout est revenu. Comme rien n'a été
  détruit individuellement, cette mise à jour (Update) retrouve les mêmes ressources déjà présentes — c'est une vérification, pas un
  rebuild, et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ainsi, un mois d'utilisation occasionnelle peut coûter quelques dollars, et non les 183 $ par mois nécessaires pour le maintenir en service.** Déployez NocoDB, utilisez-le pendant un certain temps, puis supprimez le projet. Restaurez-le la prochaine fois que vous en aurez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez qu'une seule fois les frais de module ainsi que le temps pendant lequel NocoDB a réellement été en ligne.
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

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 75 crédits (7,50 $) dans votre propre projet, ou 67,5 crédits dans un projet géré par RAD. La suppression permet d'économiser de l'argent dès lors que NocoDB serait autrement resté inutilisé pendant environ 3 jours ou plus dans votre propre projet (environ 2,29 $ par jour), ou environ 2 jours ou plus dans un projet géré par RAD (61 crédits par jour).
- **La majeure partie du coût d'exécution provient généralement de la base de données et de toute machine virtuelle partagée de fichiers ou de cache.** Celles-ci ne s'arrêtent que lorsque plus rien dans le projet ne les utilise ; par conséquent, supprimer NocoDB alors qu'un autre élément partage le projet ne permet d'économiser que la partie calcul propre à cette application.
- **Protégez vos données en priorité.** Les sauvegardes nocturnes sont envoyées vers un bucket situé à l'intérieur du déploiement et sont supprimées avec celui-ci. Veillez donc à copier la sauvegarde la plus récente en dehors du déploiement avant de le supprimer si vous souhaitez la conserver. Les pièces jointes se trouvent dans le bucket `uploads`, qui est également supprimé avec le déploiement et n'est pas inclus dans la sauvegarde nocturne ; pensez également à les copier.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur lance une session pour une classe. Chaque participant obtient NocoDB dans son propre projet Google Cloud pour une durée de 15 minutes à 24 heures, dans la limite d'un crédit alloué par le formateur. Autrement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application ainsi que ses données. Soit le formateur finance chaque emplacement, soit chaque participant paie pour son propre compte. Tout est supprimé à la fin de la session et les crédits inutilisés sont restitués au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute NocoDB pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement les comptes avec le client. Si le solde du portefeuille devient insuffisant, la facturation est mise en pause et les données sont conservées, de sorte que personne ne reçoit de prélèvement imprévu. À la fin, le partenaire transfère le projet et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par
  carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix publics de Google Cloud issus de l'API Cloud Billing Catalog ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de récupération de 30 jours et ce qu'il advient des objets Cloud Storage sans suppression différée (soft delete) ; frais RAD et estimations des crédits quotidiens sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [tarification de NocoDB](https://nocodb.com/pricing) ; [tarification d'Airtable](https://airtable.com/pricing). Les prix sont susceptibles d'échanger ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

NocoDB s'exécute sous forme de conteneur Node.js sur Cloud Run v2. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Service Node.js, 1 vCPU / 1 Gio par défaut, autoscaling basé sur les requêtes |
| Base de données | Cloud SQL pour PostgreSQL 15 | `database_type` n'a aucun effet sur Cloud Run — Postgres 15 est toujours provisionné |
| Stockage d'objets | Cloud Storage | Le bucket `uploads` est monté sur `/usr/app/data` et contient les pièces jointes (voir ci-dessous) |
| Cache (optionnel) | Redis | Désactivé par défaut ; requis en cas d'exécution de plusieurs instances |
| Secrets | Secret Manager | Secret JWT généré automatiquement (`NC_AUTH_JWT_SECRET`), mot de passe du premier administrateur et mot de passe de la base de données |
| Ingress | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut, équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 uniquement, sur Cloud Run.** La variable `database_type` est définie mais
  jamais transmise à `NocoDB_Common` (qui intègre en dur `POSTGRES_15`), de sorte que sa modification
  n'a aucun effet ici — Postgres 15 est provisionné quelle que soit la valeur. MySQL
  8.0 est pris en charge sur `NocoDB_GKE`, où l'équivalent est configuré.
- **NocoDB se connecte via une IP privée TCP, et non via le socket Auth Proxy.** Le sidecar Cloud SQL
  Auth Proxy est **désactivé** par défaut (`enable_cloudsql_volume = false`)
  car le constructeur d'URL interne de NocoDB rejette les chemins de sockets Unix. L'IP privée
  est utilisée directement.
- **NFS est désactivé par défaut.** NocoDB n'a aucune dépendance envers un système de fichiers partagé. Les pièces jointes sont conservées dans le bucket `uploads`, que le module monte sur `/usr/app/data` (voir la section 2C).
- **Redis est désactivé par défaut.** Une seule instance s'exécute sans Redis ; activez-le
  avant de passer à plus d'une instance.
- **`cpu_always_allocated = false` par défaut.** Facturation basée sur les requêtes ; l'automatisation en
  arrière-plan et la logique de réessai des webhooks de NocoDB ne se poursuivent que tant qu'une instance
  traite une requête. Définissez `true` (avec `min_instance_count ≥ 1`) pour un
  traitement ininterrompu en arrière-plan.
- **Le secret JWT est généré automatiquement** et stocké dans Secret Manager. Ne le faites pas pivoter (rotate) après le premier apply — toutes les sessions existantes et tous les jetons API seraient immédiatement invalidés.
- **Mot de passe administrateur généré.** NocoDB crée le compte à son démarrage, avant que le site ne soit public. La sortie `admin_password_secret` nomme le secret Secret Manager qui contient le mot de passe de `admin@example.com`.
- **NocoDB gère ses propres migrations de base de données au premier démarrage.** Aucun job d'initialisation
  externe n'est requis.
- **Les sondes de santé ciblent `/api/v1/health`**, l'endpoint de santé dédié exposé par NocoDB.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de services et de ressources sont
rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service NocoDB {#a-cloud-run--the-nocodb-service}

NocoDB s'exécute en tant que service Cloud Run v2 qui met à l'échelle automatiquement selon la charge des requêtes entre les nombres
minimum et maximum d'instances. Chaque déploiement crée une révision immuable ;
le trafic peut être réparti entre les révisions pour des déploiements sécurisés (rollouts).

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

NocoDB stocke toutes les données applicatives (tables, vues, automatisations, données de lignes) dans une
instance Cloud SQL pour PostgreSQL 15 gérée. Le service se connecte via une connexion TCP
par IP privée (pas d'IP publique, pas de socket Auth Proxy). Lors du premier déploiement, un
Job d'initialisation crée la base de données et l'utilisateur applicatifs ; NocoDB exécute ensuite ses
propres migrations de schéma au démarrage.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs, les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Voir [App_CloudRun](App_CloudRun.md) pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Cloud Storage — les pièces jointes sont conservées dans le bucket de téléversement (uploads) {#c-cloud-storage--attachments-are-kept-in-the-uploads-bucket}

`NocoDB_Common` déclare un bucket nommé `gcs-<application_name><prefix>-uploads`
(`<prefix>` est l'identifiant de locataire suivi d'un hachage de 8 caractères) et le monte à
`/usr/app/data` avec GCS Fuse. NocoDB écrit les fichiers importés dans ce chemin, de sorte que
les pièces jointes sont conservées dans le bucket et sont toujours présentes après un redémarrage, un démarrage à froid
ou une nouvelle révision.
La variable `storage_buckets` provisionne un deuxième bucket (par défaut `name_suffix =
"data"`) ; NocoDB ne l'utilise pas.

- **Ce qui a été testé.** Sur un déploiement GKE le 25 décembre 2026, un fichier joint
  était toujours présent, identique, après un redémarrage et un nouvel apply. Cloud Run utilise
  le même point de montage mais n'a pas été testé. Le fait que les fichiers soient perdus sans le point de montage est
  le comportement par défaut documenté de NocoDB ; nous ne l'avons pas testé.
- **Déploiements existants : téléchargez vos pièces jointes avant la mise à jour.** Les fichiers
  importés avant cette modification se trouvent à l'intérieur du conteneur. La mise à jour remplace le
  conteneur et ils sont perdus. Rien ne les copie dans le bucket. Téléchargez-les
  d'abord depuis NocoDB, puis rattachez-les ensuite.
- **Vos propres `gcs_volumes` sont ajoutés à ce point de montage.** Un volume supplémentaire ne le supprime pas.
- **Le point de montage est omis uniquement lorsqu'un autre élément se trouve à `/usr/app/data` :** l'une
  de vos entrées `gcs_volumes` avec cet `mount_path`, ou
  le disque partagé (`enable_nfs` avec `nfs_mount_path = "/usr/app/data"`).
  Les pièces jointes se trouvent alors sur ce point de montage à la place. Rien ne copie les fichiers déjà présents dans
  le bucket. Cette règle a été vérifiée dans un plan, et non sur un site en cours d'exécution.
- **Avec `create_cloud_storage = false`**, le module ne crée aucun bucket mais
  monte tout de même `gcs-<application_name><prefix>-uploads`. Créez d'abord un bucket portant ce nom,
  sinon le site ne démarre pas (d'après le code, non testé).
- **Le point de montage nécessite `execution_environment = "gen2"`,** ce qui correspond à la valeur par défaut (issue
  du code, non testée).
- **Les liens vers les pièces jointes sont temporaires.** NocoDB les signe, si bien qu'un lien enregistré cesse de fonctionner. Ouvrez à nouveau l'enregistrement pour en obtenir un nouveau.
- **Plus d'une instance.** Toutes les instances montent le même bucket, elles voient donc les mêmes fichiers. Cela n'a pas été testé.
- **`GCS_BUCKET_NAME` n'est pas utilisé.** Il est injecté avec le nom du bucket `uploads`,
  mais le script de point d'entrée ne le lit jamais. NocoDB accède au bucket
  via le point de montage, et non via l'API Cloud Storage.

Pour consulter les buckets :

- **Console :** Cloud Storage → Buckets → sélectionnez le bucket provisionné.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<bucket-name>/      # bucket name is in the Outputs
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour GCS Fuse, CMEK et les options de bucket
supplémentaires.

### D. Cache Redis (facultatif) {#d-redis-cache-optional}

Redis alimente la couche de cache de NocoDB et, dans les déploiements multi-instances, maintient la cohérence
du cache et de l'état des sessions. Redis est désactivé par défaut ; un `redis_host` doit être
fourni lorsqu'il est activé.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  ```

### E. Secret Manager {#e-secret-manager}

Le secret JWT de NocoDB (`NC_AUTH_JWT_SECRET`), le mot de passe du premier administrateur et
le mot de passe de la base de données sont stockés dans Secret Manager et injectés dans le service au
moment de l'exécution.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### F. Réseau et ingress {#f-networking--ingress}

Le service est joignable par défaut sur son URL `run.app`. Un équilibreur de charge HTTPS
externe doté d'un domaine personnalisé, de Cloud CDN et de Cloud Armor peut être superposé ; les paramètres de trafic entrant
et le contrôle de la sortie VPC (egress) régissent la connectivité.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les logs des conteneurs affluent vers Cloud Logging ; les métriques Cloud Run et Cloud SQL affluent vers Cloud
Monitoring, avec des tests de disponibilité optionnels ciblant `/api/v1/health` et des politiques d'alerte.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application NocoDB {#3-nocodb-application-behaviour}

- **Configuration de la base de données lors du premier déploiement.** Un Job d'initialisation (`db-init`) crée la
  base de données NocoDB et l'utilisateur avant le démarrage du service. Il est idempotent.
- **Migrations gérées en interne.** NocoDB exécute ses propres migrations de schéma de base de données au
  démarrage — il n'est pas nécessaire de configurer des jobs de migration externes.
- **Secret JWT.** `NC_AUTH_JWT_SECRET` est généré automatiquement et stocké dans
  Secret Manager. Ne le faites pas pivoter après le premier déploiement ; toutes les sessions et
  tous les tokens API existants seraient immédiatement invalidés si le secret changeait.
- **Premier administrateur.** Connectez-vous en tant que `admin@example.com` avec le mot de passe lu par
  `gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"`.
  NocoDB crée le compte à son démarrage, avant que le site ne soit public. Un site qui possède
  déjà des utilisateurs n'est pas modifié : sur un site existant, vérifiez la liste des utilisateurs pour identifier les comptes que vous ne
  connaissez pas.
  Les visiteurs peuvent toujours créer des comptes ordinaires.
- **Les pièces jointes sont conservées dans le bucket `uploads`.** Le module le monte à
  `/usr/app/data`. Les fichiers importés avant l'existence de ce point de montage se trouvent à l'intérieur
  du conteneur et sont perdus lorsqu'une mise à jour le remplace — téléchargez-les d'abord (voir §2C).
  La variable d'environnement injectée `GCS_BUCKET_NAME` n'est pas lue par le script de point d'entrée.
- **Variables d'environnement NC_DB_* .** Le Dockerfile personnalisé dans `NocoDB_Common` associe
  les variables de connexion standard `DB_*` (injectées par le socle) aux
  noms `NC_DB_*` attendus par NocoDB. Lorsque `container_image_source = "prebuilt"`,
  cette association n'est pas appliquée — configurez les variables `NC_DB_*` manuellement via
  `environment_variables`.
- **URL publique.** L'URL du service Cloud Run est injectée en tant que `NC_PUBLIC_URL` afin que NocoDB
  génère des URL absolues correctes dans les liens de partage, les notifications par e-mail et les rappels de webhook.
  Contrôlé par `service_url_env_var_name` (par défaut `"NC_PUBLIC_URL"`).
- **Chemin de santé.** Les sondes de disponibilité (readiness) et de vivacité ciblent `/api/v1/health`, qui
  renvoie le code HTTP 200 lorsque NocoDB est prêt à accepter des requêtes.
- **Sessions multi-instances.** Avec plus d'une instance et sans Redis, NocoDB
  ne peut pas partager l'état du cache ou des sessions ; les utilisateurs risquent d'être déconnectés lorsque les requêtes sont routées vers
  une autre instance. Activez Redis et définissez `redis_host` avant de passer à plus d'une instance.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plateforme de déploiement. Seuls
les paramètres spécifiques ou notables pour NocoDB sont répertoriés ; tous les autres paramètres d'entrée sont
hérités de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | E-mails ayant accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `nocodb` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_display_name` | `NocoDB` | Nom convivial affiché dans la console. |
| `application_description` | _(défini)_ | Description du service. |
| `application_version` | `latest` | Tag de version de l'image NocoDB ; épinglez une version spécifique pour la production. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `1000m` | CPU par instance. |
| `memory_limit` | `1Gi` | Mémoire par instance ; minimum 1 Gio pour éviter une erreur OOM au démarrage. |
| `min_instance_count` | `0` | Instances minimales ; `0` active le passage à zéro. Conservez ≥ 1 si les webhooks ne doivent pas être perdus. |
| `max_instance_count` | `3` | Instances maximales. |
| `container_port` | `8080` | NocoDB écoute sur le port 8080. |
| `execution_environment` | `gen2` | Gen2 recommandé pour un démarrage plus rapide et un réseau amélioré. |
| `enable_cloudsql_volume` | `false` | **Désactivé** — NocoDB se connecte via une IP privée TCP, et non via le socket Auth Proxy. |
| `cpu_always_allocated` | `false` | Facturation basée sur les requêtes par défaut. Définissez `true` pour maintenir les tâches d'automatisation en arrière-plan en cours d'exécution entre les requêtes. |
| `container_image_source` | `custom` | `custom` effectue le build via Cloud Build avec le mapping NC_DB_* ; `prebuilt` déploie une image existante. |
| `traffic_split` | `[]` | Allocation de trafic Canary/bleu-vert entre les révisions. |
| `max_revisions_to_retain` | `7` | Nombre d'anciennes révisions à conserver. |

### Groupe 5 — Contrôle d'accès et d'ingress {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Exiger la connexion Google. Recommandé pour les espaces de travail internes. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder via IAP. |
| `ingress_settings` | `all` | Quels réseaux peuvent atteindre le service. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Comment le trafic sortant est acheminé via le VPC. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres supplémentaires non secrets. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager. |
| `secret_propagation_delay` / `secret_rotation_period` | _(défini)_ | Attente de réplication / cadence de rotation. |

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; augmenter pour la production/conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | options de restauration | Restaurer à partir d'une sauvegarde lors du déploiement. |

### Groupe 8 — CI/CD et Binary Authorization {#group-8--cicd--binary-authorization}

Intégration standard App_CloudRun Cloud Build / Cloud Deploy — voir
[App_CloudRun](App_CloudRun.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 9 — Scripts SQL personnalisés {#group-9--custom-sql-scripts}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — exécutez du SQL à partir d'un bucket GCS après le provisionnement. Voir
[App_CloudRun](App_CloudRun.md).

### Groupe 10 — Équilibreur de charge, CDN et rétention d'images {#group-10--load-balancer-cdn--image-retention}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provisionner un équilibreur de charge HTTPS global + WAF Cloud Armor. |
| `admin_ip_ranges` | `[]` | CIDR exemptés des règles WAF. |
| `application_domains` | `[]` | Noms d'hôtes personnalisés pour l'équilibreur de charge externe. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend de l'équilibreur de charge. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(défini)_ | Politique de nettoyage d'Artifact Registry. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provisionner les buckets GCS définis dans `storage_buckets`, ainsi que le bucket `uploads` qui contient les fichiers joints — voir la section 2C. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Buckets GCS à provisionner, en plus du bucket `uploads`. |
| `enable_nfs` | `false` | NFS n'est pas requis pour NocoDB. |
| `nfs_mount_path` | `/mnt/nfs` | Chemin de montage si NFS est activé. |
| `gcs_volumes` | `[]` | Points de montage GCS Fuse supplémentaires, ajoutés au montage `uploads` par défaut sur `/usr/app/data`. Une entrée avec ce `mount_path` prend sa place. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Non transmis sur Cloud Run — `NocoDB_Common` code en dur `POSTGRES_15` quelle que soit cette valeur ; utilisez `NocoDB_GKE` pour `MYSQL_8_0`. |
| `application_database_name` | `nocodb` | Nom de la base de données. Immuable après le premier apply. |
| `application_database_user` | `nocodb` | Utilisateur de l'application. Immuable après le premier apply. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | désactivé | Rotation du mot de passe de la base de données. |
| `db_host_env_var_name` | `NC_DB_HOST` | Nom de la variable d'environnement supplémentaire pour l'hôte de la base de données. |
| `db_port_env_var_name` | `NC_DB_PORT` | Nom de la variable d'environnement supplémentaire pour le port de la base de données. |
| `db_name_env_var_name` | `NC_DB_NAME` | Nom de la variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_user_env_var_name` | `NC_DB_USER` | Nom de la variable d'environnement supplémentaire pour l'utilisateur de la base de données. |
| `db_password_env_var_name` | `NC_DB_PASSWORD` | Nom de la variable d'environnement supplémentaire pour le mot de passe de la base de données. |
| `service_url_env_var_name` | `NC_PUBLIC_URL` | Nom de la variable d'environnement sous laquelle l'URL du service public est injectée. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour utiliser le job `db-init` intégré. |
| `cron_jobs` | `[]` | Jobs récurrents déclenchés par Cloud Scheduler. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` / `startup_probe_config` | `/api/v1/health` | Sonde de démarrage HTTP, délai initial de 30 s. |
| `liveness_probe` / `health_check_config` | `/api/v1/health` | Sonde de vivacité HTTP. |
| `uptime_check_config` | disabled | Test de disponibilité Cloud Monitoring optionnel ciblant `/api/v1/health`. |
| `alert_policies` | `[]` | Politiques d'alerte métrique. |

### Groupe 21 — Cache Redis {#group-21--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Activer Redis. Requis lors de l'exécution de plus d'une instance. |
| `redis_host` | `null` | Point de terminaison Redis. Requis lorsque `enable_redis = true`. |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis facultatif (sensible). |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Retourné lors d'un déploiement réussi — le moyen le plus rapide de localiser et
d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région dans laquelle le service s'exécute. |
| `stage_services` | URL de service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom / utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe de `admin@example.com`. |
| `database_host` / `database_port` | Point de terminaison (IP privée) / port de la base de données. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs de configuration. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | État et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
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
| `enable_cloudsql_volume` | `false` (par défaut) | Critique | Le paramètre `true` n'aide pas NocoDB — son constructeur d'URL rejette les chemins de socket et toutes les connexions à la base de données échouent. |
| `memory_limit` | `1Gi` | Élevé | Le processus Node.js de NocoDB est éliminé par l'OOM en dessous de 512 Mi ; les charges de travail de production comportant de nombreuses automatisations nécessitent 2 Gi. |
| `enable_redis` | `true` lorsque >1 instance | Élevé | Plusieurs instances sans Redis provoquent une invalidation de session lorsque les requêtes sont acheminées vers différentes instances. |
| `redis_host` | explicite lorsque Redis est activé | Élevé | Un hôte manquant provoque l'échec de toutes les connexions Redis au démarrage. |
| `NC_PUBLIC_URL` / `service_url_env_var_name` | `NC_PUBLIC_URL` (par défaut) | Élevé | NocoDB utilise ceci pour créer des liens de partage, des URL de webhook et des notifications par e-mail ; une valeur incorrecte perturbe toutes les références sortantes. |
| `cpu_always_allocated` | `false` (par défaut) ; `true` pour une automatisation intensive | Moyen | Dans le cadre de la facturation par défaut basée sur les requêtes, l'automatisation en arrière-plan et les tâches de nouvelle tentative de webhook de NocoDB se mettent en pause entre les requêtes. |
| `min_instance_count` | `1` | Moyen | `0` provoque des démarrages à froid pendant lesquels les rappels de webhook expirent et sont abandonnés. |
| `max_instance_count` | maintenir bas sans Redis | Moyen | Augmenter au-dessus de `1` sans Redis provoque l'invalidation des sessions. |
| `enable_iap` / `enable_cloud_armor` | activer pour l'interne | Moyen | NocoDB est par ailleurs accessible publiquement via son URL `run.app`. |
| `application_version` | épingler à un tag spécifique | Moyen | `latest` déclenche des mises à niveau non contrôlées à chaque reconstruction de conteneur. |
| `backup_retention_days` | `7` (augmenter pour la production) | Moyen | Trop court pour la rétention de conformité. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité de service, mise à l'échelle et concurrence, trafic entrant et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_CloudRun](App_CloudRun.md)**. La configuration d'application spécifique à NocoDB partagée avec la variante GKE est décrite dans **[NocoDB_Common](NocoDB_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : NocoDB sur Cloud Run](../labs/NocoDB_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [NocoDB sur GKE Autopilot](NocoDB_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [NocoDB Common — Configuration d'application partagée](NocoDB_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Metabase sur Google Cloud Run](Metabase_CloudRun.md), [CloudBeaver sur Google Cloud Run](CloudBeaver_CloudRun.md), [Azimutt sur Google Cloud Run](Azimutt_CloudRun.md) dans la solution **Self-service BI**.
