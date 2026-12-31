---
title: "Seerr sur GKE Autopilot"
description: "Référence de configuration pour le déploiement de Seerr sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Seerr_GKE.md @ 2ea88681 sha256:8bb6db947cca -->

# Seerr sur GKE Autopilot {#seerr-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Seerr_GKE.png" alt="Seerr on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Seerr est la fusion de **Jellyseerr** et **Overseerr** intervenue en 2026 — une
interface de requêtes open source sous licence MIT qui s'intercale devant un serveur
média Jellyfin, Plex ou Emby. Les utilisateurs parcourent et demandent des titres ;
un administrateur approuve la requête, et Seerr appelle les API de Sonarr et Radarr
pour déclencher l'acquisition. Ce module déploie Seerr sur **GKE Autopilot** par-dessus
le socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure Google Cloud et Kubernetes partagée.

Ce guide se concentre sur les services cloud utilisés par Seerr et sur la manière de les explorer
et de les exploiter depuis la Google Cloud Console et la ligne de commande. Pour les
mécanismes communs à toutes les applications GKE — Workload Identity, ingress,
autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service
Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au
[guide du module socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Seerr sur RAD et comment cela se compare {#what-seerr-costs-on-rad-and-how-that-compares}

**Exécuter Seerr dans votre propre projet GCP coûte environ 149,81 $/mois en frais Google Cloud ; les frais de module RAD s'élèvent à un montant unique de 110 crédits (ou 99 crédits dans un projet géré par RAD), couvrant l'installation et le support — et non la facture cloud courante, que Google vous facture directement dans votre propre projet ou que RAD facture au prorata horaire en crédits dans un projet géré par RAD.**
Ou consultez le guide Cloud Run pour l'autre cible de déploiement ; dans les deux cas, si vous déployez dans un projet géré par RAD, vous pouvez tout mettre en pause gratuitement lorsque vous ne l'utilisez pas — voir [Mettre en pause gratuitement](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | 110 crédits, une seule fois | 99 crédits, une seule fois (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, rien pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût de fonctionnement Google Cloud | ~149,81 $/mois, facturé sur votre propre compte de facturation au tarif public de Google | ~141 crédits/jour, facturés au prorata horaire par RAD au tarif public majoré d'une marge |

**Pourquoi les deux colonnes diffèrent.** Le montant pour le projet géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ par mois) et le socle partagé du projet. Dans votre propre projet, le niveau gratuit de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre de votre propre projet. Il est estimé à partir des tarifs publics de Google, car l'historique GKE géré par RAD est encore insuffisant pour le mesurer ; la confirmation de déploiement ne l'affiche donc pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit leur montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

**Coût de fonctionnement par défaut dans votre propre projet**

| Ressource | $ US/mois (tarif public Google, us-central1) |
|---|---|
| Pod GKE Autopilot, 2x vCPU / 4 Go | 79,35 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, SSD de 10 Go | 51,02 $ |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (add-ons, sauvegardes) | 1,00 $ |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre seul cluster, sinon environ 73 $ |
| **Total** | **149,81 $** |

### Comment cela se compare {#how-it-compares}

- L'exécuter vous-même sur un VPS nu reste l'option la moins chère en espèces — un Hetzner CPX22 (2 vCPU/4 Go) coûte environ **24 $/mois**, un Droplet DigitalOcean 2 vCPU/4 Go coûte également **24 $/mois**, et un Compute Engine e2-standard-2 de GCP (2 vCPU/8 Go) revient à environ **49 $/mois** — auxquels s'ajoute le temps propre de l'administrateur pour les sauvegardes, les correctifs de sécurité et les mises à niveau, que le Cloud SQL géré, Secret Manager et la surveillance de RAD prennent en charge pour vous — mais le prix de RAD n'est jamais censé battre un VPS, seulement remplacer le temps d'administration qu'un VPS exige toujours.
- Seerr se positionne devant un serveur média domestique plutôt que sur l'internet public, il tourne donc en continu mais avec un faible trafic — notez que ce module nécessite `alwaysOn` de ressources de calcul pour maintenir la réactivité des acquisitions déclenchées par les requêtes, c'est pourquoi son propre coût de fonctionnement est supérieur à la plupart des applications de ce lot.

### Mettre en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

**C'est l'argument phare pour un projet géré par RAD.** La suppression d'un projet géré par RAD dissocie d'abord
sa facturation, puis demande à Google de supprimer purement et simplement le projet — bénéficiant de la suppression
réversible de 30 jours propre à Google. Contrairement à la suppression d'un module unique, cela ne supprime pas Cloud SQL,
une VM ou la ressource de calcul une par une : tout le projet s'arrête simplement, et plus rien n'est facturé pendant
cette attente, la facturation étant déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; on ne peut donc pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, dans un délai de 30 jours et réalisable uniquement par le propriétaire du projet, demande à Google de réactiver
le projet et de rattacher son compte de facturation, puis vous invite à lancer Update (Mise à jour) sur chaque déploiement pour confirmer
que tout est revenu. Étant donné que rien n'a été détruit individuellement, cette mise à jour (Update) retrouve les mêmes ressources
déjà présentes — il s'agit d'une vérification et non d'une reconstruction, et une mise à jour ne facture plus jamais les frais de module.
Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Ce que cela implique : vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez
le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement — et la restauration est considérée
comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours dépasser le plancher du palier
(100 crédits pour le palier bac à sable utilisé par la plupart des études/démos conviennent). Google indique que la plupart
des services sont de nouveau pleinement opérationnels dans les 36 heures suivant une restauration.

**Une véritable lacune :** les sauvegardes nocturnes sont écrites dans un seau (bucket) à l'intérieur du projet, et ce seau conserve
les objets supprimés pendant seulement 7 jours (suppression réversible Cloud Storage, telle que configurée par le module), ne comptez
donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si
vous avez personnalisé l'application et souhaitez conserver ce travail, copiez une sauvegarde à l'extérieur (sur Google Drive ou
dans un seau hors du projet) avant la suppression. Pour une installation par défaut sans rien d'irremplaçable dedans,
cela n'a pas d'importance.

### Payer uniquement pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet (ou une fois dépassée la fenêtre de restauration de 30 jours ci-dessus), l'alternative consiste à supprimer purement et simplement Seerr et à le redéployer plus tard. Un redéploiement facture à nouveau les frais de module (les builds sont inclus) — soit 110 crédits.

La suppression ne fait faire des économies que si Seerr devait autrement rester inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son propre coût de fonctionnement journalier — par rapport au total propre au projet ci-dessus, cela représente environ 2 jours ou plus. La majeure partie du coût de fonctionnement provient généralement de la base de données et de la VM NFS/cache ; elles ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, de sorte que la suppression de cette application alors qu'une autre partage le projet ne permet d'économiser que la part de calcul propre à cette application.

**Conservez d'abord les données :** les sauvegardes nocturnes vont dans un seau à l'intérieur du déploiement et sont supprimées avec lui, pensez donc à copier la dernière sauvegarde hors du projet avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur lance une session pour une classe. Chaque participant obtient
  l'application dans son propre projet Google Cloud pour une durée de 15 minutes à 24 heures, dans le cadre d'un quota
  défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour son propre compte.
  Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les cabinets de conseil :** un partenaire exécute l'application pour un client à partir d'un
  portefeuille cloisonné qu'il alimente, et règle directement ses comptes avec le client. Si le portefeuille s'épuise,
  la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de facture inattendue. À la fin, le
  partenaire remet le projet au client et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 monnaies, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR,
  par carte, virement bancaire ou mobile money.

**Sources (8 octobre 2026) :** Tarifs publics de l'API Google Cloud Billing Catalog ; radmodules.dev/pricing pour les propres tarifs de RAD et les estimations de crédits journaliers ; https://cloud.google.com/resource-manager/docs/delete-restore-projects pour les mécanismes de pause/restauration.

## 1. Vue d'ensemble {#1-overview}

Seerr s'exécute sous la forme d'un unique pod Node.js/Next.js. Le déploiement relie
un petit ensemble de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Pod de processus Node.js unique, 2 vCPU / 4 Go par défaut |
| Base de données | Cloud SQL PostgreSQL 15 | Contient les données des requêtes et des utilisateurs ; les migrations s'exécutent automatiquement à chaque démarrage de pod |
| Stockage objet | Cloud Storage | Un seau `storage` monté sur `/app/config` via GCS FUSE (ou un StatefulSet PVC optionnel) — contient `settings.json`, les paramètres de l'application Seerr |
| Cache et file d'attente | aucun | Seerr n'a pas de dépendance envers Redis ou une file d'attente |
| Secrets | Secret Manager | Le mot de passe de base de données généré et le mot de passe généré de l'administrateur (sortie `admin_password_secret`) |
| Ingress | Cloud Load Balancing | LoadBalancer externe, domaine personnalisé optionnel + certificat géré |

**Valeurs par défaut judicieuses utiles à connaître d'emblée :**

- **Véritablement préconstruit — aucune image personnalisée.** `container_image_source = "prebuilt"` déploie
  `ghcr.io/seerr-team/seerr` directement. Seule la commande de démarrage du conteneur
  est remplacée (élément suivant).
- **L'administrateur est créé pour vous ; il n'y a pas d'assistant d'installation.** Avant que Seerr
  n'écoute, la commande de démarrage crée un administrateur local (`admin_email`, mot de passe
  généré dans Secret Manager) sur un site qui n'a aucun utilisateur. Voir §3.
- **`DB_TYPE=postgres` est défini inconditionnellement** par `Seerr_Common` — voir
  [la section 3 du guide Cloud Run](Seerr_CloudRun.md#-the-db_type-trap--the-most-important-thing-to-know-about-this-module)
  pour l'explication complète ; le même piège et la même correction s'appliquent ici.
- **Port 5055, chemin de santé `/api/v1/status`.** Confirmé par des tests
  locaux `docker run` et un déploiement réel (le pod a renvoyé `3/3 Running`,
  `GET /api/v1/status` a retourné du JSON réel via `kubectl exec`).
- **Un bogue de permission GCS FUSE spécifique à GKE, découvert et corrigé.** Le conteneur
  de Seerr s'exécute en tant que `uid=1000/gid=1000`. L'intégration gcsfuse native de Cloud Run
  applique automatiquement ce UID/GID au montage ; **le pilote CSI GCS FUSE de GKE ne le fait pas** — sans correction explicite,
  le pod boucle sur les erreurs (crash-loop) au premier démarrage avec
  `EACCES: permission denied` en essayant de créer `/app/config/logs/`.
  `Seerr_Common` monte le volume avec `uid=1000`, `gid=1000`,
  `file-mode=0664`, `dir-mode=0775` pour corriger ce problème. Voir §3.
- **Deux types d'états distincts.** PostgreSQL contient les données des requêtes et des utilisateurs.
  Les paramètres propres à l'application Seerr (serveurs médias connectés, curseurs de découverte,
  agents de notification) résident dans un simple fichier `settings.json` sous
  `/app/config` — quel que soit le moteur de base de données.
- **`DB_PASS`, et non `DB_PASSWORD`.** La source de données TypeORM de Seerr lit
  une variable d'environnement nommée spécifiquement `DB_PASS`. Ce module définit
  `db_password_env_var_name = "DB_PASS"` en conséquence.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis.

### A. GKE Autopilot — la charge de travail Seerr {#a-gke-autopilot--the-seerr-workload}

- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  ```

### B. Cloud SQL — données des requêtes/utilisateurs {#b-cloud-sql--requestuser-data}

- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql databases list --instance=<instance-name> --project "$PROJECT"
  ```

### C. Stockage — Cloud Storage ou PVC de type bloc {#c-storage--cloud-storage-or-a-block-pvc}

- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~seerr"
  kubectl get pvc -n "$NAMESPACE"    # only when stateful_pvc_enabled = true
  ```

### D. Secret Manager {#d-secret-manager}

Deux secrets résident ici : le mot de passe de base de données généré automatiquement et le mot de passe
généré de l'administrateur (sortie `admin_password_secret`).

- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~seerr"
  ```

### E. Réseau et ingress {#e-networking--ingress}

- **CLI :**
  ```bash
  kubectl get svc -n "$NAMESPACE" -o wide
  ```

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

- **CLI :**
  ```bash
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100 -f
  ```

---

## 3. Comportement de l'application Seerr {#3-seerr-application-behaviour}

- **Pas de job de schéma de base de données au premier déploiement.** Le fichier `dist/index.js` de Seerr appelle
  `dbConnection.runMigrations()` explicitement à chaque démarrage de pod, il n'y a donc pas de
  job d'initialisation dans ce module et aucun n'est nécessaire. `initialization_jobs` est vide
  par défaut.
- **L'administrateur est créé avant que Seerr n'écoute.** Un nouveau site Seerr affiche son
  assistant d'installation à tout le monde : quiconque se connecte en premier avec un compte Plex, Jellyfin ou Emby
  devient administrateur. Ce module neutralise ce comportement. Avant que Seerr n'écoute, la
  commande de démarrage du conteneur crée un administrateur local sur un site qui n'a pas
  d'utilisateur — avec l'e-mail dans `admin_email` et un mot de passe généré dans Secret Manager — et
  marque le site comme configuré avec le type de serveur média indiqué dans `media_server_type`.
  L'assistant de configuration publique n'est plus proposé, et la connexion via un serveur média
  est désactivée. Un inconnu ne peut plus devenir administrateur en se connectant en premier
  ou en nommant son propre serveur. Un site qui possède déjà des utilisateurs et sa propre configuration
  n'est jamais modifié.
- **Après l'installation.**
  1. Lisez le mot de passe ; la sortie `admin_password_secret` nomme le secret :
     ```bash
     gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"
     ```
  2. Connectez-vous sur `/login` avec l'e-mail et le mot de passe (connexion « Compte Seerr »).
  3. Saisissez le serveur média sous Paramètres (Settings). Pour Jellyfin ou Emby : son adresse et une
     clé d'API créée dans le tableau de bord du serveur média. Jusqu'alors, la clé enregistrée est un
     texte fictif (placeholder). Connectez ensuite Sonarr/Radarr.
  4. Activez la connexion via le serveur média sous Paramètres → Utilisateurs (Settings → Users), si les utilisateurs
     du serveur média doivent pouvoir se connecter.

  La connexion d'un serveur Plex avec cet administrateur local n'est pas testée.
- **`media_server_type` peut être modifié** et appliqué à nouveau tant qu'aucun serveur n'est
  connecté. Par la suite, il est ignoré.
- **Chemin de santé (health path).** Les sondes de démarrage et de vivacité ciblent toutes deux `GET /api/v1/status`.
- **Inspecter l'exécution du job (ne doit rien renvoyer, par conception) :**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  ```

### ⚠ Le bogue UID/GID de GCS-FUSE — la complexité spécifique à GKE que ce module corrige {#-the-gcs-fuse-uidgid-bug--the-gke-specific-gotcha-this-module-fixes}

Le conteneur de Seerr s'exécute en tant que `uid=1000/gid=1000` (l'utilisateur `node` — confirmé
via `docker run ghcr.io/seerr-team/seerr id`), et tente au premier démarrage
`mkdir '/app/config/logs/'`.

- **Sur Cloud Run**, l'intégration gcsfuse native de la plateforme
  applique automatiquement `uid:1000/gid:1000` au volume monté, ce qui fonctionne sans
  configuration supplémentaire.
- **Sur GKE**, le **pilote CSI GCS FUSE n'attribue pas par défaut un UID inscriptible.**
  Un montage `gcs_volumes` brut appartient à root, et le conteneur non-root
  boucle sur les erreurs avec `EACCES: permission denied`.

`Seerr_Common` corrige cela en définissant explicitement `mount_options` sur le volume
de stockage qu'il déclare pour `/app/config` :

```hcl
mount_options = [
  "implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
  "uid=1000", "gid=1000", "file-mode=0664", "dir-mode=0775",
]
```

Il s'agit d'une classe de bogue connue dans ce catalogue — la même forme de défaillance a
été précédemment découverte et corrigée sur les variantes GKE de Paperless, CodeServer et CloudBeaver
(voir la constatation « GKE gcsfuse UID/GID permission denied » dans le dépôt `CLAUDE.md`).
Seerr est la dernière instance confirmée, désormais corrigée au niveau de `Seerr_Common`
afin que les deux modules d'application héritent uniformément de la correction.

**Indice de diagnostic**, si vous observez un jour ce symptôme sur une variante de ce module :

```bash
kubectl describe pod -n "$NAMESPACE" <seerr-pod>
# Look for: EACCES: permission denied, mkdir '/app/config/logs/'
```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls
les paramètres spécifiques ou notables pour Seerr sont répertoriés ; chaque autre entrée est
héritée de [App_GKE](App_GKE.md) avec son comportement standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `seerr` | Nom de base des ressources. |
| `application_display_name` | `Seerr` | Nom explicite affiché dans l'interface de la plateforme. |
| `application_version` | `latest` | Récupéré directement comme tag d'image `ghcr.io/seerr-team/seerr` — aucune étape de build impliquée. |
| `admin_email` | `admin@example.com` | E-mail de connexion de l'administrateur du site. Sur un site sans utilisateur, le module crée cet administrateur avec un mot de passe généré (Secret Manager, sortie `admin_password_secret`) avant que le site ne soit accessible ; l'assistant d'installation n'est pas affiché. (ex. : `you@example.com`) |
| `media_server_type` | `jellyfin` | Type de serveur média que vous connecterez : `jellyfin`, `emby` ou `plex`. Après l'installation, connectez-vous en tant qu'administrateur, saisissez le serveur sous Paramètres, puis activez la connexion via le serveur média sous Paramètres, Utilisateurs. Le type peut être modifié ici et appliqué de nouveau tant qu'aucun serveur n'est connecté. |

### Groupe 4 — Exécution et passage à l'échelle (Runtime & Scaling) {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `container_port` | `5055` | Confirmé par des tests locaux `docker run` et un déploiement réel ; le Service K8s et les sondes doivent tous s'accorder sur cette valeur. |
| `container_image_source` | `prebuilt` | Seerr ne prend en charge que l'image officielle ; `Seerr_Common` intègre également cela en dur en interne. |
| `min_instance_count` / `max_instance_count` | `1` / `5` | Voir la section §6 ci-dessous. |

### Groupe 31 — Configuration du StatefulSet {#group-31--statefulset-configuration}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `false` | `settings.json` est un petit état JSON sous forme de fichier complet — sans risque sur un volume GCS FUSE à `max_instance_count = 1`, de sorte qu'un PVC de type bloc est optionnel ici, contrairement aux applications SQLite en mode WAL de ce catalogue. |
| `stateful_pvc_mount_path` | `/app/config` | Correspond au chemin de montage par défaut de GCS FUSE. |
| `stateful_pvc_storage_class` | `rad-hdd-rwo` | HDD `pd-standard` — `settings.json` n'a pas besoin de performances IOPS élevées. |

### Groupe 16 — Base de données {#group-16--database}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Obligatoire — Seerr n'a pas de chemin sans Postgres. |
| `application_database_name` / `application_database_user` | `seerr` / `seerr` | Transmis à `Seerr_Common`, injecté en tant que `DB_NAME`/`DB_USER`. |
| `db_password_env_var_name` | `DB_PASS` | **Critique** — La source de données de Seerr lit spécifiquement `DB_PASS`, et non la valeur par défaut du socle `DB_PASSWORD`. |

### Groupe 11 — Automatisation des charges de travail {#group-11--workload-automation}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Vide et le reste généralement — `dbConnection.runMigrations()` s'exécute à chaque démarrage de pod à l'intérieur de l'application elle-même. |

### Groupe 14 — Cloud Storage {#group-14--cloud-storage}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `gcs_volumes` | `[]` | Le montage de seau `storage` avec correction des permissions sur `/app/config` est ajouté automatiquement (voir §3) ; à n'utiliser que pour des volumes *supplémentaires*. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` / `liveness_probe` | HTTP `/api/v1/status` (via `Seerr_Common`) | Point de terminaison d'état JSON non authentifié `200` ; la valeur par défaut propre à la variante `variables.tf` (HTTP `/`) est remplacée par la valeur par défaut plus précise de `Seerr_Common`. |

---

## 5. Sorties {#5-outputs}

| Sortie | Description |
|---|---|
| `service_name` / `service_url` / `service_external_ip` | Identité et adresse du Service Kubernetes. |
| `database_instance_name` / `database_name` / `database_user` / `database_password_secret` | Identifiants de l'instance Cloud SQL et de la base de données Seerr. |
| `storage_buckets` | Le seau `storage` adossé à `/app/config` (inutilisé comme point de montage si `stateful_pvc_enabled = true`). |
| `kubernetes_ready` | Indique si la charge de travail a atteint l'état Ready. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré de l'administrateur. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| Variable d'environnement `DB_TYPE` | Laisser la valeur par défaut de `Seerr_Common` (`postgres`) inchangée | **Critique** | Une variable `DB_TYPE` manquante ou surchargée bascule silencieusement Seerr sur un fichier SQLite par pod effacé à chaque redémarrage. |
| GCS FUSE `mount_options` sur `/app/config` | Conserver le correctif `uid=1000`/`gid=1000` de `Seerr_Common` en place | **Critique** | Sans cela, le pod boucle sur les erreurs (crash-loop) avec `EACCES: permission denied` au premier démarrage — un mode d'échec propre à GKE absent sur Cloud Run. |
| `db_password_env_var_name` | Conserver la valeur `DB_PASS` | **Critique** | La source de données TypeORM de Seerr ne lit que `DB_PASS` ; la valeur par défaut du socle `DB_PASSWORD` seule n'est jamais lue. |
| `admin_email` | Votre propre adresse | Moyen | C'est le nom de connexion de l'administrateur sur un site sans utilisateur. Le modifier ultérieurement ne change pas un administrateur existant. |
| `media_server_type` | Le type de serveur que vous connecterez | Moyen | Il n'est appliqué que tant qu'aucun serveur média n'est connecté ; par la suite, il est ignoré. |
| `max_instance_count` | Définir `1` si les modifications de paramètres ne doivent jamais entrer en conflit | Moyen | `settings.json` est un fichier mutable unique — des écritures simultanées provenant de plusieurs pods risquent d'entraîner la perte d'une écriture. La valeur par défaut du module est `5`, plus souple que la valeur sécurisée pour un écrivain unique. |
| `stateful_pvc_enabled` | Laisser `false` sauf si vous avez une raison spécifique d'utiliser du stockage par blocs | Faible | `settings.json` n'a pas besoin de verrouillage de fichier POSIX de la même manière qu'une application SQLite en mode WAL ; GCS FUSE est un choix par défaut approprié ici, contrairement aux applications nécessitant véritablement un véritable périphérique de blocs. |

---

Pour le comportement du socle mentionné tout au long de ce document — Workload Identity,
ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC,
sauvegardes et mise en miroir d'images — voir **[App_GKE](App_GKE.md)**. La configuration
d'application spécifique à Seerr partagée avec la variante Cloud Run est décrite dans
**[Seerr_Common](Seerr_Common.md)**.

## Guides associés {#related-guides}

- [Lab pratique : Seerr sur GKE Autopilot](../labs/Seerr_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Seerr sur Google Cloud Run](Seerr_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Seerr Common — Configuration d'application partagée](Seerr_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Jellyfin sur GKE Autopilot](Jellyfin_GKE.md), [Prowlarr sur GKE Autopilot](Prowlarr_GKE.md), [Jellystat sur GKE Autopilot](Jellystat_GKE.md), [Homepage sur GKE Autopilot](Homepage_GKE.md) dans la solution **Media Server**.
