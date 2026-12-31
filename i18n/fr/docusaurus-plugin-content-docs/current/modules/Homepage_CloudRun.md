---
title: "Homepage sur Google Cloud Run"
description: "Référence de configuration pour déployer Homepage sur Google Cloud Run avec le module RAD — variables, architecture, mise en réseau et opérations."
---

<!-- translated-from: docs/modules/Homepage_CloudRun.md @ 2ea88681 sha256:02bacd91fcc3 -->

# Homepage sur Google Cloud Run {#homepage-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Homepage_CloudRun.png" alt="Homepage on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

[Homepage](https://gethomepage.dev/) (gethomepage/homepage) est un tableau de bord applicatif / lanceur de services auto-hébergé et hautement personnalisable — une application Next.js 16 / Node 22 dont toute la configuration (services, favoris, widgets, disposition) tient dans une poignée de fichiers YAML, avec des widgets optionnels de statut/statistiques en direct pour vos autres applications auto-hébergées. Ce module déploie Homepage sur **Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Homepage ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité de service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du module socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Homepage sur RAD et comment cela se compare {#what-homepage-costs-on-rad-and-how-that-compares}

**Exécuter Homepage sur Cloud Run dans votre propre projet Google Cloud coûte environ 16,78 $/mois en frais Google Cloud**, en plus de frais de module RAD uniques de 40 crédits facturés une seule fois au moment du déploiement. Homepage est l'application la plus légère de ce lot avec une large marge — un tableau de bord statique sans base de données propre —, de sorte que son coût d'exécution dans un projet personnel est proche du minimum possible pour tout déploiement Cloud Run. Dans un projet géré par RAD, les frais de module tombent à 36 crédits (10 % de moins) et le coût d'exécution est facturé à l'heure en crédits au lieu d'être facturé directement par Google — voir [Suspendre gratuitement](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous pour l'avantage unique d'un projet géré par RAD qu'un VPS auto-hébergé ne peut égaler —, ou consultez le [guide GKE](Homepage_GKE.md) si vous préférez l'exécuter sur Kubernetes.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Projet personnel | Projet géré par RAD |
|---|---|---|
| Frais de module (unique) | 40 crédits | 36 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, rien à supprimer en cas d'échec d'un build, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût d'exécution Google Cloud | 16,78 $/mois, facturé par Google au tarif public | ~16 crédits/jour, calculés au tarif public majoré de la marge de RAD |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit leur montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | US$/mois (tarif public Google, us-central1) |
|---|---|
| Cloud Run, 1x vCPU / 0,5 GiB (scaleToZero) | 10,78 $ |
| Cloud NAT et mise en réseau | 5,00 $ |
| Cloud Storage (compléments, sauvegardes) | 1,00 $ |
| **Total** | **16,78 $** |

### Comment cela se compare {#how-it-compares}

- Comparaison auto-hébergée : un Hetzner CPX22 (2 vCPU/4 Go) coûte environ 24 $/mois, un Droplet DigitalOcean 2 vCPU/4 Go coûte également 24 $/mois, et un GCP Compute Engine e2-standard-2 (2 vCPU/8 Go) coûte environ 49 $/mois — nettement plus qu'un tableau de bord de configuration sans besoin de base de données ; une micro-instance à vCPU partagé à 5-6 $/mois chez n'importe lequel de ces mêmes fournisseurs l'exécuterait confortablement.
- Homepage ne dispose pas de solution SaaS hébergée commerciale propre — il est distribué uniquement sous forme de logiciel auto-hébergé configuré via YAML.
- Puisqu'il n'y a ni base de données ni serveur de fichiers ici, l'écart entre un projet géré par RAD et un VPS nu est plus faible que pour presque tout le reste de ce lot — principalement du TLS géré, Secret Manager et de la surveillance par rapport au fait de le faire à la main.

### Suspendre gratuitement : supprimer un projet géré par RAD, le restaurer quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

C'est l'avantage phare d'un projet géré par RAD, et cela ne coûte rien pendant la suspension.
Supprimer un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet — via la suppression différée récupérable de 30 jours propre à Google. Contrairement à la suppression d'un module unique, cela **ne** détruit **pas** Cloud SQL, une quelconque machine virtuelle ou la ressource de calcul une par une : le tout s'arrête simplement, et rien n'est facturé pendant cette attente, car la facturation est déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; il ne faut donc pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, dans un délai de 30 jours et réalisable uniquement par le propriétaire du projet, demande à Google de réactiver le projet et rattache son compte de facturation, puis vous invite à exécuter une mise à jour (*Update*) sur chaque déploiement pour confirmer que tout est revenu en ordre. Étant donné que rien n'a été détruit individuellement, cette mise à jour trouve les ressources déjà présentes — il s'agit d'une vérification et non d'une reconstruction, et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Ce que cela implique : vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement —, et la restauration est assimilée à la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours couvrir le plancher du palier (100 crédits pour le palier bac à sable/sandbox utilisé pour la plupart des études et démos suffisent). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.

Un vrai point de vigilance : les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression différée de Cloud Storage, telle que configurée par le module) ; ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Homepage et souhaitez conserver ce travail, copiez une sauvegarde en dehors du projet (vers Google Drive ou un bucket externe) avant la suppression. Pour une installation par défaut sans élément irremplaçable, cela n'a pas d'importance.

### Payer uniquement quand vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois les 30 jours écoulés sur un projet géré par RAD, il n'y a pas de suspension gratuite — la suppression supprime définitivement les ressources, et ramener Homepage implique de tout redéployer à partir de zéro. Cela coûte 40 crédits (les frais de module ; les builds sont inclus).

La suppression ne fait économiser de l'argent que si Homepage devait autrement rester inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son propre coût d'exécution — pour Homepage, cela représente environ 8 jours ou plus.

Conservez d'abord les données : les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

Sessions de lab, pour la formation : un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour la sienne.
Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.

Environnements gérés, pour les cabinets de conseil : un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille s'épuise, la facturation s'arrête et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou paiement mobile.

**Sources (8 octobre 2026) :** Prix publics de l'API Cloud Billing de Google ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les frais propres de RAD et les estimations de crédits journaliers ; [documentation de Google sur la suppression et la restauration des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les affirmations concernant la suspension et la restauration.

## 1. Vue d'ensemble {#1-overview}

Homepage s'exécute sous la forme d'un conteneur unique Node.js/Next.js sur Cloud Run v2. Contrairement à presque tous les autres modules de ce catalogue, il ne possède **ni base de données ni cache** — tout son état consiste en un répertoire de fichiers YAML :

| Fonctionnalité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Processus Node.js unique, processeur `1000m` / mémoire `512Mi` par défaut |
| Base de données | aucun | Homepage n'a aucune base de données d'aucune sorte ; `database_type = "NONE"` |
| Stockage d'objets | Cloud Storage | Un bucket `storage` monté sur `/app/config` via GCS FUSE — contient chaque fichier de configuration YAML (`settings.yaml`, `services.yaml`, `bookmarks.yaml`, `widgets.yaml`, `docker.yaml`) ainsi que les journaux |
| Cache et file d'attente | aucun | `enable_redis = false` est codé en dur dans `main.tf`, remplaçant la valeur par défaut du socle qui est `true` |
| Secrets | aucun | Aucun secret n'est généré — Homepage n'a besoin d'aucun identifiant propre |
| Trafic entrant (ingress) | URL Cloud Run | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Véritablement préconstruit — pas d'image personnalisée, pas de Cloud Build pour l'application.**
  `Homepage_Common` définit `image_source = "prebuilt"` et
  `container_build_config.enabled = false` ; `ghcr.io/gethomepage/homepage` est
  déployé directement. `enable_image_mirroring = true` la copie toujours dans
  Artifact Registry (évite les limites de taux GHCR), mais il s'agit d'un miroir, pas d'un
  build.
- **Port 3000, chemin de santé `/robots.txt`.** `/api/healthcheck` répond également à
  `200 "up"`, mais il refuse la vérification dès que `homepage_allowed_hosts`
  nomme vos propres hôtes.
- **Pas de base de données, pas de Redis — inhabituel sur le plan architectural pour ce catalogue.**
  Presque tous les autres modules d'application connectent une instance Cloud SQL et/ou
  Redis via le socle ; Homepage n'a besoin de ni l'un ni l'autre. Cela signifie également qu'il
  est exempt des classes de bugs habituelles liées à la configuration DSN, socket vs TCP ou
  encodage d'URL de mot de passe documentées ailleurs dans ce dépôt — il n'y a tout simplement
  aucune connexion de base de données à mal configurer.
- **La mise à l'échelle à zéro (scale-to-zero) et le multi-instance sont tous deux parfaitement sûrs.** Homepage
  lit sa configuration YAML en direct depuis le disque à chaque requête (pas de cache en
  mémoire), et son auto-amorçage de configuration initial lors du premier démarrage est idempotent. Le
  module utilise par défaut `min_instance_count = 0` / `max_instance_count = 3` —
  la plupart des applications avec état de ce catalogue ont besoin du contraire (`min = 1`,
  `max = 1`) pour éviter une perte lors d'un démarrage à froid ou une condition de concurrence à
  écriture unique ; Homepage n'a besoin d'aucune de ces protections.
- **Pas d'authentification propre.** `HOMEPAGE_ALLOWED_HOSTS` utilise par défaut
  `"*"` — cela sert uniquement à filtrer la vérification de l'en-tête `Host` sur les appels de
  widgets de données de Homepage `/api/*`, et non à un véritable contrôle d'accès. Placez-le
  derrière IAP, un VPN ou un proxy inverse si vous devez restreindre les accès.
- **Une substitution d'option de montage GCS FUSE documentée et vérifiée sur Cloud Run.**
  `Homepage_Common` demande `uid=1000,gid=1000` dans le répertoire
  `mount_options` du volume (correspondant au `PUID`/`PGID`
  du conteneur), mais l'intégration gcsfuse intégrée de Cloud Run
  remplace silencieusement cette valeur par sa propre valeur
  `uid=2000,gid=2000` — confirmé via la ligne de log GCSFuse « CLI Flags » au
  moment du déploiement. Cela n'a eu aucun impact fonctionnel (le montage est resté cohérent
  avec lui-même et inscriptible), mais il est bon de le savoir afin qu'un futur mainteneur ne
  suppose pas que les valeurs `mount_options` configurées sont littéralement
  prises en compte sur Cloud Run.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms des services et des ressources sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Homepage {#a-cloud-run--the-homepage-service}

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence et la répartition du trafic.

### B. Cloud Storage — le volume de configuration {#b-cloud-storage--the-configuration-volume}

Le bucket `storage` est monté sur `/app/config` via GCS FUSE. Il contient chaque fichier de configuration YAML lu par Homepage (`settings.yaml`, `services.yaml`, `bookmarks.yaml`, `widgets.yaml`, `docker.yaml`) ainsi que les journaux de Homepage — ce bucket **constitue** l'intégralité de l'état persistant de Homepage ; il n'y a rien d'autre à sauvegarder.

- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~homepage"
  gcloud storage ls "gs://<bucket-name>/"
  gcloud storage cat "gs://<bucket-name>/settings.yaml"
  ```

### C. Secret Manager {#c-secret-manager}

Rien à voir ici — Homepage ne génère aucun secret. Confirmer cela constitue en soi une vérification de bon sens utile sur un déploiement récent :

```bash
gcloud secrets list --project "$PROJECT" --filter="name~homepage"
# expect: no results
```

### D. Réseau et trafic entrant (ingress) {#d-networking--ingress}

- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  ```

### E. Cloud Logging et Monitoring {#e-cloud-logging--monitoring}

- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```
  Recherchez la ligne de log GCSFuse « CLI Flags » près du démarrage pour confirmer l'UID/GID réellement monté (voir la section 1 ci-dessus — elle indiquera `uid=2000,gid=2000` sur Cloud Run indépendamment de la configuration `mount_options`).

---

## 3. Comportement de l'application Homepage {#3-homepage-application-behaviour}

- **Aucun job de schéma de base de données au premier déploiement.** Homepage n'a pas de base de données, donc `initialization_jobs` est vide par défaut et aucun job n'est nécessaire.
- **Aucun assistant de configuration au premier lancement.** Il n'y a pas de compte administrateur à créer ni de parcours d'intégration (*onboarding*) — Homepage affiche son tableau de bord à partir de la configuration présente dans `/app/config` (les valeurs par défaut intégrées de l'image d'origine lors d'un déploiement neuf, le point d'entrée amorçant automatiquement tout fichier manquant). Personnalisez le tableau de bord en modifiant directement les fichiers YAML (voir la section 2B) ou en configurant `docker.yaml` / la découverte par étiquettes si vous le connectez à une API Docker/Kubernetes.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent toutes deux `GET /robots.txt`, qui renvoie 200 quelle que soit la réponse de `homepage_allowed_hosts`.
- **Inspecter l'exécution des jobs (doit ne rien afficher, par conception) :**
  ```bash
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

### La substitution d'option de montage GCS FUSE — bon à savoir, inutile de s'en inquiéter {#the-gcs-fuse-mount-option-override--worth-knowing-not-worth-worrying-about}

`Homepage_Common` définit explicitement `mount_options` avec `uid=1000,gid=1000` sur le volume GCS `/app/config`, ce qui correspond aux variables d'environnement `PUID=1000`/`PGID=1000` du conteneur. Sur un déploiement en direct, la ligne de journal GCSFuse « CLI Flags » de Cloud Logging au démarrage du conteneur indique le montage *réel* utilisant `uid=2000,gid=2000` — l'intégration gcsfuse intégrée de Cloud Run remplace la valeur configurée de manière inconditionnelle. Lors des tests, cela n'a eu **aucun impact fonctionnel** : le montage était cohérent avec lui-même (l'UID/GID surchargé par Cloud Run correspondait à celui utilisé par le montage lui-même pour toutes les écritures ultérieures) et l'application a démarré et écrit sa configuration proprement. La leçon à en tirer est plus restreinte qu'un bug : ne supposez pas que l'UID/GID `mount_options` que vous configurez est littéralement celui utilisé par Cloud Run — vérifiez via la ligne de log si vous déboguez un problème de permissions réel à cet endroit. (Ceci est spécifique à l'intégration gcsfuse propre à Cloud Run ; le pilote CSI GCS FUSE distinct de GKE n'effectue pas une telle substitution et exige réellement que l'UID/GID configuré corresponde à l'utilisateur du conteneur — reportez-vous à la constatation GKE gcsfuse mentionnée dans le fichier CLAUDE.md de ce dépôt.)

```bash
gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 100 \
  | grep -i "gcsfuse"
```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Homepage sont répertoriés ; tous les autres paramètres sont hérités de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `homepage` | Nom de base des ressources. |
| `application_display_name` | `Homepage` | Nom explicite affiché dans l'interface de la plateforme. |
| `application_version` | `latest` | Transmis directement en tant que tag d'image `ghcr.io/gethomepage/homepage` — aucune étape de build. |
| `homepage_allowed_hosts` | `*` | `HOMEPAGE_ALLOWED_HOSTS` — liste blanche d'en-têtes `Host` séparés par des virgules pour les propres appels de widgets `/api/*` de Homepage. Ne constitue pas une véritable barrière de contrôle d'accès. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `container_port` | `3000` | Port du serveur autonome Next.js de Homepage. |
| `cpu_limit` / `memory_limit` | `1000m` / `512Mi` | Léger — le plancher de 512 Mio de la gen2 est amplement suffisant. |
| `min_instance_count` / `max_instance_count` | `0` / `3` | Les deux directions sont parfaitement sûres ici — voir la section 1 ; un cas rare dans ce catalogue où la valeur par défaut large est intentionnelle et non un espace réservé. |
| `cpu_always_allocated` | `false` | Conserver le processeur entre les requêtes (facturation basée sur les instances). Nécessaire pour les tâches que l'application effectue sans requête : planificateurs, workers de files d'attente, tâches planifiées. Valeur par défaut `false` : processeur uniquement pendant le traitement d'une requête, ce qui coûte moins cher. |
| `enable_image_mirroring` | `true` | Représente en miroir l'image préconstruite dans Artifact Registry (évite les limites de taux GHCR) — pas un build. |
| `container_protocol` | `http1` | HTTP/1.1 standard ; aucune exigence gRPC/h2c. |
| `enable_cloudsql_volume` | `false` | Homepage n'a pas de Cloud SQL — conserver `false`. |

### Groupe 11 — Stockage Cloud et système de fichiers {#group-11--cloud-storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `gcs_volumes` | `[]` | Le montage du bucket `storage` sur `/app/config` est ajouté automatiquement ; utilisez ceci uniquement pour des volumes *supplémentaires*. |
| `enable_nfs` | `false` | Non requis — GCS FUSE sur `/app/config` suffit pour la charge de travail de fichiers de configuration de Homepage. |

### Groupe 12 — Base de données dorsale {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Fixé par `Homepage_Common` — Homepage n'a pas de base de données SQL, point final. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Reste vide par défaut — rien à amorcer. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` / `liveness_probe` | HTTP `/robots.txt` | Utilise `/robots.txt`, le seul chemin qui répond 200 quelle que soit la réponse de `homepage_allowed_hosts` (`/api/healthcheck` refuse alors la vérification). |

---

## 5. Sorties {#5-outputs}

| Sortie | Description |
|---|---|
| `service_name` / `homepage_url` | Nom du service Cloud Run et URL du tableau de bord (port 3000). |
| `storage_buckets` | Le bucket `storage` prenant en charge `/app/config`. |
| `container_image` / `container_registry` | La référence de l'image déployée et le dépôt Artifact Registry. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `initialization_jobs` | Noms des jobs d'initialisation créés (vides pour Homepage). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `gcs_volumes` / stockage sur `/app/config` | Laisser le montage automatique `storage` en place | **Critique** | Supprimer ou mal configurer ce volume fait perdre chaque fichier de configuration YAML lors du prochain démarrage à froid — Homepage n'a aucune autre source de vérité. |
| `HOMEPAGE_ALLOWED_HOSTS` | Laisser `*` à moins de connaître le nom d'hôte final, puis le restreindre | Moyen | Une valeur trop restrictive génère des erreurs 400 sur chaque widget basé sur une API (l'enveloppe de la page continue de se charger) si le nom d'hôte de la requête réelle ne correspond pas ; le considérer comme une véritable barrière d'authentification procure de toute façon un faux sentiment de sécurité. |
| Chemin de sonde | Laisser sur `/robots.txt` | Élevé | Un chemin de sonde authentifié ou inexistant laisserait la révision durablement en état non sain bien que l'application ait démarré correctement. |
| `enable_redis` | Laisser la valeur codée en dur `false` telle quelle (ne pas tenter de l'imposer via `environment_variables`) | Faible | Homepage n'a rien à mettre en cache ; activer Redis gaspille une dépendance Memorystore/NFS-Redis sans aucun avantage. |
| UID/GID de montage GCS FUSE supposé | Ne pas supposer que l'UID/GID configuré `uid=1000,gid=1000` est littéral sur Cloud Run | Faible | L'intégration gcsfuse de Cloud Run utilise silencieusement `uid=2000,gid=2000` à la place — inoffensif en pratique, mais constitue une fausse piste si vous déboguez un problème de permissions en lisant Terraform plutôt que la ligne de log de montage réelle. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité de service, mise à l'échelle et concurrence, trafic entrant et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir d'images —, consultez **[App_CloudRun](App_CloudRun.md)**. La configuration de l'application spécifique à Homepage est décrite dans **[Homepage_Common](Homepage_Common.md)**.

## Guides associés {#related-guides}

- [Lab pratique : Homepage sur Cloud Run](../labs/Homepage_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase.
- [Homepage sur GKE Autopilot](Homepage_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Homepage Common — Configuration d'application partagée](Homepage_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Dolibarr sur Google Cloud Run](Dolibarr_CloudRun.md), [Invoice Ninja sur Google Cloud Run](InvoiceNinja_CloudRun.md), [Kimai sur Google Cloud Run](Kimai_CloudRun.md), [Docuseal sur Google Cloud Run](Docuseal_CloudRun.md) dans la solution **Small Business Suite**.
