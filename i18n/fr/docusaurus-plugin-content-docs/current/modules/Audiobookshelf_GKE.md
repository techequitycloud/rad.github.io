---
title: "Audiobookshelf on GKE Autopilot"
description: "Référence de configuration pour déployer Audiobookshelf sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Audiobookshelf_GKE.md @ 2ea88681 sha256:b8c2ab4de940 -->

# Audiobookshelf sur GKE Autopilot {#audiobookshelf-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Audiobookshelf_GKE.png" alt="Audiobookshelf on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Audiobookshelf est un serveur de livres audio et de podcasts auto-hébergé : il organise votre bibliothèque audio, diffuse les flux vers l'interface web et les applications mobiles officielles, et synchronise la progression d'écoute de chaque utilisateur. Ce module déploie Audiobookshelf sur **GKE Autopilot** par-dessus le socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure Google Cloud et Kubernetes partagée.

Ce guide se concentre sur les services cloud utilisés par Audiobookshelf, ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, mise à l'échelle automatique (autoscaling), CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du module socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce qu'Audiobookshelf coûte sur RAD et comment se situent ces tarifs {#what-audiobookshelf-costs-on-rad-and-how-that-compares}

**Audiobookshelf sur le module GKE Autopilot de RAD coûte environ 42 $ par mois dans un projet qui vous appartient, sans frais de licence pour le logiciel lui-même.** RAD facture des frais de module uniques de 75 crédits (7,50 $ au prix de la recharge) dans un projet qui vous appartient, et de 67,5 crédits (soit 10 % de moins) dans un projet géré par RAD. GKE convient aux instances d'Audiobookshelf qui doivent rester actives en continu ou se répartir sur plusieurs réplicas (pods) ; pour un coût minimal, le [module Cloud Run](Audiobookshelf_CloudRun.md) exécute le même Audiobookshelf pour environ 19 $ par mois. Les chiffres sont valables au 8 octobre 2026 ; les sources sont répertoriées à la fin de cette section.

Si vous n'en avez besoin que de temps en temps — préparation d'une certification, démonstration, besoin saisonnier —, un projet géré par RAD peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires, ce qui fait passer le coût d'environ 42 $ par mois à presque zéro. Voir **Suspendre gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

Vous payez pour trois éléments :

| | Dans un projet Google Cloud qui vous appartient | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, uniques par déploiement | 75 crédits (7,50 $ au prix de la recharge) | 67,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucuns frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : la durée des builds y est toujours facturée à la minute | Identique |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ 42 $ par mois pour la configuration par défaut (tableau ci-dessous) | Comptabilisé à l'heure en crédits ; RAD affiche **75 crédits par jour**, soit environ 2 250 par mois (environ 225 $ au prix de la recharge ; estimé à partir des prix publics de Google et incluant les frais de cluster) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes de budget ; vous obtenez l'accès à la console et un solde minimum acheté est maintenu en réserve |

**Pourquoi les deux colonnes diffèrent.** Le montant pour le projet géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ par mois) et le socle partagé du projet. Dans votre propre projet, le niveau gratuit de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre estimé pour votre propre projet. Cette estimation repose sur les tarifs publics de Google, l'historique GKE géré par RAD étant encore insuffisant pour le mesurer précisément ; la confirmation du déploiement ne l'affiche donc pas. Une seconde application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit leur montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans le cadre d'une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins avec un abonnement mensuel.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, tarifs publics Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 1 vCPU / 1 Gio | 36,08 $ |
| Cloud NAT et réseau | 5 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ |
| Frais de gestion du cluster GKE | 0 $ s'il s'agit de votre seul cluster Autopilot/zonal sur le compte de facturation, sinon environ 73 $ (partagé entre toutes les applications GKE du projet) |
| **Total** | **environ 42 $** |

### Comment se situent ces tarifs {#how-it-compares}

- **Aucun concurrent SaaS grand public ne correspond exactement à Audiobookshelf, la comparaison honnête est donc un serveur simple géré par vos soins.** Il s'agit d'une charge de travail plus légère qu'un VPS standard à 2 vCPU, si bien qu'un auto-hébergement sur une catégorie plus modeste et moins coûteuse qu'un modèle Hetzner CPX22 ou qu'un Droplet DigitalOcean de 2 vCPU / 4 Go (tous deux à environ 24 $/mois) conviendrait parfaitement, pour un prix sensiblement inférieur.
- **RAD n'est pas moins cher qu'un VPS nu en termes pécuniaires et ne cherche pas à l'être.** Ce que RAD ajoute pour un prix similaire, c'est une base de données gérée, Secret Manager pour les identifiants et une surveillance (monitoring) qu'il vous appartiendrait sinon de configurer, de patcher et de sauvegarder vous-même.
- **Le temps de l'administrateur est le coût réel qu'un VPS ne montre pas.** Les correctifs de sécurité, les sauvegardes et les mises à niveau de version sur un serveur nu représentent un travail qu'une personne doit continuellement effectuer ; les services gérés de RAD absorbent cette charge.

### Suspendre gratuitement : supprimer un projet géré par RAD, le restaurer en cas de besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Audiobookshelf s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer le projet entier et le restaurer dans un délai de 30 jours pour un coût quasi nul.** Cette approche convient bien mieux à un usage occasionnel — préparation d'une certification, démonstration, besoin saisonnier — que de faire tourner Audiobookshelf en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront exploitables après sa restauration ; on ne peut donc pas compter sur cette méthode pour récupérer un projet supprimé. Avant toute suppression, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application, et de les avoir stockées en dehors du projet. Si la restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet. Google ne le retire pas immédiatement : il conserve le projet de manière récupérable pendant 30 jours et, la facturation étant déjà dissociée, aucun frais n'est prélevé pendant cette période d'attente. Contrairement à la suppression d'un module isolé, cela ne détruit pas la base de données, les machines virtuelles ou les ressources de calcul une à une — le projet tout entier s'arrête simplement, et rien n'est facturé entre-temps.
- **La restauration est une vérification, non un rebuild.** Dans un délai de 30 jours, seul le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et réassocie son compte de facturation, puis vous invite à exécuter **Update** (mettre à jour) sur chaque déploiement pour confirmer que tout est revenu en l'état. Rien n'ayant été individuellement détruit, cette mise à jour (Update) retrouve les mêmes ressources déjà présentes : il s'agit d'une vérification et non d'un rebuild (reconstruction), et un Update ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Prérequis.** Vous devez posséder le projet (et non un projet dont RAD gère uniquement la facturation), vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement —, et la restauration est traitée comme la création d'un nouveau projet. Par conséquent, votre solde de crédits achetés doit toujours respecter le seuil minimal du palier (les 100 crédits du palier sandbox, utilisé pour la plupart des études et démonstrations, conviennent). Selon Google, la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.
- **Une lacune notable : les sauvegardes ne survivent pas.** Tout ce qu'Audiobookshelf écrit dans un bucket de sauvegarde à l'intérieur du projet ne doit pas être considéré comme garanti une fois le projet supprimé, même si le projet lui-même reste récupérable pendant 30 jours — ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression douce Cloud Storage, telle que configurée par le module). Quiconque a personnalisé son déploiement et souhaite conserver ce travail doit extraire une sauvegarde (vers Google Drive ou un bucket externe au projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.

### Payer uniquement pendant l'utilisation, autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

C'est la solution de repli pour un projet qui vous appartient, ou une fois la période de restauration de 30 jours écoulée : **supprimer le déploiement et le déployer à nouveau lorsque vous en aurez besoin.**

- **Coût d'un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 75 crédits (7,50 $) dans votre propre projet, ou 67,5 crédits dans un projet géré par RAD, car RAD reconstruit les ressources de zéro. La suppression permet de faire des économies dès lors qu'Audiobookshelf resterait inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son coût d'exécution — environ 6 jours ou plus dans votre propre projet (1,40 $/jour) ou 1 jour ou plus dans un projet géré par RAD (75 crédits/jour).
- **Le cluster GKE lui-même est une infrastructure partagée.** Si une autre application utilise le même cluster Autopilot, la suppression d'Audiobookshelf seul ne permet d'économiser que son propre pod ; les frais de gestion du cluster ne diminuent que lorsqu'aucune autre ressource du projet ne l'utilise.
- **Conservez vos données au préalable.** Tout ce qu'Audiobookshelf écrit dans un bucket de sauvegarde à l'intérieur du déploiement est supprimé avec lui — extrayez la dernière sauvegarde (vers Google Drive ou un bucket que vous conservez) avant la suppression si vous souhaitez la garder.
- **RAD ne recrée pas un déploiement supprimé pour vous.** Vous ressaisissez les paramètres lors du redéploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab (pour la formation).** Un formateur anime une session pour un groupe. Chaque participant dispose d'Audiobookshelf dans son propre projet Google Cloud pour une durée de 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application ainsi que ses données. Soit le formateur finance l'ensemble des places, soit chaque participant règle sa part. Tout est supprimé à la fin de la session et les crédits inutilisés sont restitués au formateur.
- **Environnements gérés (pour les sociétés de conseil).** Un partenaire déploie Audiobookshelf pour un client à partir d'un portefeuille (wallet) cloisonné qu'il alimente, et règle directement avec le client. Si le solde du portefeuille faibli, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de facture inattendue. À la fin, le partenaire remet le projet au client et les déploiements deviennent la propriété exclusive de ce dernier.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou mobile money.

**Sources (8 octobre 2026) :** Tarifs publics Google Cloud issus de l'API Cloud Billing Catalog ; frais de RAD et estimation des crédits journaliers tirés de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Suppression et restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de suspension/restauration. Les prix sont sujets à modification ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Audiobookshelf s'exécute sous la forme d'une charge de travail Node.js unique sur GKE Autopilot. Chose inhabituelle pour ce catalogue, il ne nécessite **ni base de données externe ni Redis**, et son seul secret est le mot de passe du premier administrateur. L'empreinte de déploiement est volontairement restreinte :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Pod Node.js, 1 vCPU / 1 Gio par défaut, réplica unique |
| Base de données | Aucune | Audiobookshelf intègre sa propre base de données SQLite sous `CONFIG_PATH` — pas de Cloud SQL |
| État persistant | Persistent Volume Claim (stockage bloc) | Un PVC StatefulSet monté en `/data`, prenant en charge à la fois `CONFIG_PATH` et `METADATA_PATH` |
| Image de conteneur | Cloud Build + Artifact Registry | Wrapper léger construit en `FROM ghcr.io/advplyr/audiobookshelf` et mis en miroir dans votre registre |
| Secrets | Secret Manager | Mot de passe généré du premier administrateur, `admin` |
| Ingress | Cloud Load Balancing | LoadBalancer externe avec IP statique réservée ; domaine personnalisé facultatif |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Pas de base de données externe.** `database_type = "NONE"` et `enable_cloudsql_volume = false` sont figés par `Audiobookshelf_Common` ; Audiobookshelf crée et migre sa base de données SQLite interne au premier démarrage. Aucun job `db-init` ne s'exécute.
- **Un véritable PVC bloc, et non GCS FUSE, prend en charge `/data`.** `stateful_pvc_enabled = true` par défaut — gcsfuse corrompt SQLite et l'index des fichiers multimédias, c'est pourquoi Audiobookshelf requiert un véritable périphérique de bloc. Lorsque le PVC est activé, la variante désactive automatiquement le volume de stockage GCS-FUSE au même chemin (`enable_gcs_storage_volume = !stateful_pvc_enabled`) afin d'éviter un conflit de double montage en `/data`. C'est la différence clé avec `Audiobookshelf_CloudRun`, qui n'a pas d'option PVC et utilise GCS FUSE à la place.
- **`stateful_pvc_enabled = true` sans `workload_type` explicite résout vers `StatefulSet`.** Un PVC par pod, provisionné par défaut à partir de la StorageClass `standard-rwo` (SSD, Balanced PD) — voir la section §6 pour l'implication sur le quota SSD.
- **Un montage persistant unique couvre l'ensemble.** `CONFIG_PATH = /data/config` (base de données SQLite + configuration de l'application) et `METADATA_PATH = /data/metadata` (pochettes, métadonnées en cache) sont tous deux redirigés sous le point unique `stateful_pvc_mount_path` (`/data`). Perdre ce PVC entraîne la perte de tout l'état d'Audiobookshelf.
- **Où conserver les fichiers audio.** Un nouveau site comporte deux bibliothèques, **Audiobooks** dans `/data/audiobooks` et **Podcasts** dans `/data/podcasts`. Pour une autre bibliothèque, choisissez un dossier sous `/data` ou sur un volume qui vous appartient. Les fichiers placés n'importe où ailleurs disparaîtront après le redémarrage suivant, bien que les livres restent dans la liste. Les dossiers `/audiobooks` et `/podcasts` du guide d'origine d'Audiobookshelf sont par conséquent refusés (« Invalid folder directory »), à moins d'y monter un volume.
- **Réplica unique.** `min_instance_count = 1` et `max_instance_count = 1` — une bibliothèque SQLite partagée doit être servie par un unique rédacteur (writer). N'augmentez pas le maximum sans vérifier la prise en charge multi-writer (qui n'existe pas).
- **Image personnalisée (wrapper léger).** Cloud Build encapsule l'image amont `ghcr.io/advplyr/audiobookshelf` afin qu'elle soit mise en miroir dans Artifact Registry. Le Dockerfile lit l'argument de build `AUDIOBOOKSHELF_VERSION` spécifique à l'application (et non l'argument générique `APP_VERSION` injecté par le socle) ; `application_version = "latest"` résout vers la version épinglée `2.39.0`.
- **L'administrateur existe avant que le site ne soit accessible.** Un nouveau site démarre avec l'utilisateur **root** `admin` et un mot de passe généré dans Secret Manager (sortie `admin_password_secret`), afin qu'aucun visiteur ne puisse se l'approprier. Un site existant conserve ses comptes et mots de passe ; pour celui-ci, ce secret n'est pas utilisé.
- **Les sondes de santé ciblent `/healthcheck`**, l'endpoint sans authentification renvoyant un code 200 d'Audiobookshelf (démarrage : délai initial de 15 s, période de 10 secondes, 55 échecs tolérés ; vivacité : délai de 30 s, période de 30 secondes, 3 échecs).
- **Pas de Redis.** L'élément `main.tf` de la variante remplace la valeur par défaut `enable_redis` du socle par `false` pour ce module.
- **Domaine personnalisé activé par défaut.** `enable_custom_domain = true` (contrairement à la plupart des autres modules GKE, qui désactivent cette option par défaut) — fournissez `application_domains` pour associer un nom d'hôte, faute de quoi l'application se rabat sur l'IP du LoadBalancer.

---

## 2. Services Google Cloud et exploration {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — le StatefulSet Audiobookshelf {#a-gke-autopilot--the-audiobookshelf-statefulset}

Audiobookshelf s'exécute sous la forme d'un **StatefulSet** à pod unique (le type de charge de travail par défaut lorsque `stateful_pvc_enabled = true`), ce qui lui confère une identité de pod stable et un redémarrage ordonné — ce qui convient à une charge de travail SQLite à rédacteur unique (single-writer).

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Audiobookshelf pour accéder aux pods, révisions et événements. Kubernetes Engine → Services & Ingress affiche l'IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" -l app=<application-name>
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail (Deployment vs StatefulSet) sont gérés.

### B. Persistent Volume Claim — le stockage bloc `/data` {#b-persistent-volume-claim--the-data-block-storage}

Tout l'état d'Audiobookshelf — la base de données SQLite, la configuration de l'application, les pochettes et les métadonnées en cache — réside sous `/data`, pris en charge par un **Persistent Volume Claim (PVC) de type bloc** provisionné par pod via le StatefulSet. gcsfuse est explicitement évité ici car il corrompt SQLite et l'index des fichiers multimédias. Des bibliothèques multimédias supplémentaires (par exemple un bucket de livres audio en lecture seule) peuvent toujours être attachées via `gcs_volumes` à un chemin de montage distinct.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail → onglet Volumes/Storage (Volumes/Stockage). Compute Engine → Disks (Disques) liste également le Persistent Disk sous-jacent.
- **CLI :**
  ```bash
  kubectl get pvc -n "$NAMESPACE"
  kubectl describe pvc -n "$NAMESPACE" -l app=<application-name>
  gcloud compute disks list --project "$PROJECT" --filter="name~<service-name>"
  ```

Consultez [App_GKE](App_GKE.md) §7 (StatefulSet / PVC) pour connaître les options de StorageClass, et la section §6 ci-dessous concernant le piège lié au quota SSD.

### C. Cloud Build et Artifact Registry — l'image de conteneur {#c-cloud-build--artifact-registry--the-container-image}

Le module construit une image wrapper légère `FROM ghcr.io/advplyr/audiobookshelf:${AUDIOBOOKSHELF_VERSION}` via Cloud Build et la stocke dans l'Artifact Registry du tenant, isolant ainsi les déploiements des limites de taux des registres amont et épinglant la version.

- **Console :** Cloud Build → History (Historique) ; Artifact Registry → Repositories (Dépôts).
- **CLI :**
  ```bash
  gcloud builds list --project "$PROJECT" --limit 5
  gcloud artifacts docker images list \
    "$REGION-docker.pkg.dev/$PROJECT/<repo>/audiobookshelf" --project "$PROJECT"
  ```

### D. Secret Manager {#d-secret-manager}

Audiobookshelf lui-même ne requiert aucun secret injecté — il n'y a pas de mot de passe de base de données, de clé maîtresse ou de secret JWT. Secret Manager reste disponible pour tout paramètre `secret_environment_variables` personnalisé que vous ajouteriez. Sur GKE, les secrets sont projetés dans les pods via le pilote Secret Store CSI.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~audiobookshelf"
  ```

Consultez [App_GKE](App_GKE.md) pour l'intégration et la rotation avec Secret Store CSI.

### E. Réseau et ingress {#e-networking--ingress}

Par défaut, la charge de travail est exposée par le biais d'une IP externe Cloud Load Balancing (une Gateway avec HTTPS et une IP statique réservée, `enable_custom_domain = true` ; définissez `service_type = LoadBalancer` pour une IP externe directe sans domaine personnalisé). Un domaine personnalisé avec un certificat géré par Google est activé par défaut pour ce module.

- **Console :** Network services (Services réseau) → Load balancing (Équilibrage de charge) ; VPC network (Réseau VPC) → IP addresses (Adresses IP).
- **CLI :**
  ```bash
  kubectl get svc,gateway -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails sur les adresses IP statiques.

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

La sortie standard (stdout/stderr) des pods est acheminée vers Cloud Logging ; les métriques GKE vont vers Cloud Monitoring. Des tests de disponibilité (uptime checks) et des règles d'alerte facultatifs sont disponibles (les tests de disponibilité sont désactivés par défaut et ne fonctionnent que sur un point de terminaison accessible publiquement).

- **Console :** Logging → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards / Alerting (Tableaux de bord / Alertes).
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Audiobookshelf {#3-audiobookshelf-application-behaviour}

- **Premier démarrage autonome, sans job d'initialisation.** Au premier démarrage, Audiobookshelf crée sa base de données SQLite et l'arborescence de ses répertoires sous `CONFIG_PATH`/`METADATA_PATH` — aucun job d'initialisation, job de migration ou provisionnement de base de données n'intervient. Les deux chemins se trouvant sous le montage PVC persistant, la base de données survit aux redémarrages de pods et aux mises à niveau de version de l'application. `Audiobookshelf_Common` n'injecte aucun élément `initialization_jobs` par défaut ; des jobs personnalisés peuvent toujours être fournis pour des charges de données ponctuelles.
- **Première connexion.** Ouvrez l'URL du service (`/`) et connectez-vous en tant qu'utilisateur `admin` avec le mot de passe provenant du secret nommé par la sortie `admin_password_secret`, puis modifiez-le dans l'interface utilisateur. Le secret n'est lu que tant que le site n'a pas d'administrateur : un mot de passe modifié dans l'interface n'est pas réécrit dans le secret, et la modification du secret ne modifie pas l'application. Si le conteneur ne parvient pas à déterminer s'il existe un administrateur, il s'arrête et redémarre au lieu d'ouvrir le site. Les jetons d'API sont générés dans l'interface web (Settings → Users / Paramètres → Utilisateurs).
- **Un seul rédacteur, un seul réplica.** SQLite reposant sur un PVC bloc tolère exactement un rédacteur (writer). Le module épingle `min_instance_count = 1` / `max_instance_count = 1` ; un StatefulSet doté de `stateful_pod_management_policy = OrderedReady` garantit en outre que les pods ne sont pas démarrés simultanément lors des événements de mise à l'échelle.
- **Point de terminaison de santé.** `/healthcheck` renvoie le code HTTP 200 sans authentification dès que le serveur est prêt ; il alimente la sonde de démarrage **HTTP** (délai initial de 15 s, période de 10 secondes, jusqu'à 55 échecs ≈ 565 s de marge au premier démarrage) et la sonde de vivacité **HTTP** (délai initial de 30 s, période de 30 secondes, 3 échecs). L'interface web se trouve à l'adresse `/`.
- **Contraintes de mise à l'échelle.** En tant que StatefulSet utilisant un backend SQLite à rédacteur unique, ne dépassez pas 1 réplica. Les valeurs par défaut `stateful_update_strategy` et `stateful_pod_management_policy` (toutes deux à `null` → valeurs par défaut du socle de `RollingUpdate`/`OrderedReady`) sont adéquates pour un nombre de réplicas égal à 1 ; elles n'ont d'importance que si vous expérimentez avec plusieurs pods, ce que l'application ne prend pas en charge.
- **CLI de vérification :**
  ```bash
  kubectl get pods,pvc -n "$NAMESPACE"
  SERVICE=$(kubectl get svc -n "$NAMESPACE" -o jsonpath='{.items[?(@.metadata.labels.application=="audiobookshelf")].metadata.name}')
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- wget -qO- http://localhost:80/healthcheck
  kubectl port-forward -n "$NAMESPACE" svc/<service-name> 8080:80
  curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8080/healthcheck   # expect 200
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Audiobookshelf sont répertoriés ; tous les autres paramètres proviennent de [App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `audiobookshelf` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Tag d'image `ghcr.io/advplyr/audiobookshelf` utilisé comme base de build personnalisé ; `latest` résout vers la version épinglée `2.39.0` via l'argument de build `AUDIOBOOKSHELF_VERSION` spécifique à l'application. |
| `application_display_name` | `Audiobookshelf Media Server` | Nom d'affichage explicite. |
| `description` | `Audiobookshelf — self-hosted audiobook and podcast server with progress sync across clients` | Description de la charge de travail. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `cpu_limit` | `1000m` | CPU par pod. Les analyses de bibliothèque sont gourmandes en processeur — augmentez la taille pour les gros imports. |
| `memory_limit` | `1Gi` | Mémoire par pod ; augmentez la taille pour les grandes bibliothèques. |
| `min_instance_count` | `1` | Conserver à 1 pour éviter les démarrages à froid lors du chargement de la bibliothèque ou de l'index. |
| `max_instance_count` | `1` | **Conserver à 1** — une bibliothèque SQLite, un seul rédacteur. |
| `container_port` | `80` | Port HTTP d'Audiobookshelf (fixé par `Audiobookshelf_Common` ; cette variable n'est pas transmise directement à App_GKE). |
| `enable_cloudsql_volume` | `false` | Pas de Cloud SQL — conserver `false` ; Audiobookshelf ne l'utilise pas. |
| `enable_image_mirroring` | `true` | Met en miroir l'image amont dans Artifact Registry. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Type de Service Kubernetes ; définissez `LoadBalancer` pour une IP externe directe. |
| `workload_type` | `null` → `StatefulSet` (via `stateful_pvc_enabled = true`) | Recommandé pour l'identité de pod stable d'Audiobookshelf et ses redémarrages ordonnés. |
| `session_affinity` | `None` | Déploiement à réplica unique, les sessions persistantes (sticky sessions) ne sont donc pas requises. |
| `network_tags` | `["nfsserver"]` | Valeur par défaut héritée du socle ; Audiobookshelf n'utilise pas NFS, ce tag n'a donc aucun effet pratique à moins que `enable_nfs` ne soit également activé. Non affiché dans le formulaire : ce paramètre n'a aucun effet, le cluster détermine lui-même les tags de ses machines. |

### Groupe 7 — StatefulSet / PVC {#group-7--statefulset--pvc}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | Requis — gcsfuse corrompt la base de données SQLite et l'index des fichiers multimédias d'Audiobookshelf, un véritable PVC bloc prend donc en charge `/data`. |
| `stateful_pvc_size` | `20Gi` | Taille nécessaire pour stocker l'index complet de la bibliothèque audio ainsi que la marge de surélévation (le PVC contient la configuration et les métadonnées, pas nécessairement les fichiers audio bruts si ceux-ci sont montés séparément via `gcs_volumes`). |
| `stateful_pvc_mount_path` | `/data` | À la fois `CONFIG_PATH` (`/data/config`) et `METADATA_PATH` (`/data/metadata`) résident sous ce point de montage. |
| `stateful_pvc_storage_class` | `standard-rwo` (SSD, Balanced PD) | Voir la section §6 — envisagez `rad-hdd-rwo` (HDD) pour éviter d'épuiser le quota `SSD_TOTAL_GB` ; la charge de travail SQLite / multimédia d'Audiobookshelf ne requiert pas les IOPS du SSD. |
| `stateful_pod_management_policy` | `null` → `OrderedReady` | Requis pour des redémarrages sécurisés d'une charge de travail à rédacteur unique. |
| `stateful_update_strategy` | `null` → `RollingUpdate` | N'a d'importance que si le nombre de réplicas est (de manière non prise en charge) augmenté au-delà de 1. |
| `stateful_fs_group` | `3000` | Correspond à la convention fsGroup du graphique Helm d'Audiobookshelf (l'application s'exécute sous l'UID 1000 / GID 2000) afin que le PVC soit accessible en écriture par le groupe. |

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | Non utilisé par défaut — l'état d'Audiobookshelf réside sur le PVC bloc, et non sur NFS. |

### Groupe 14 — Cloud Storage {#group-14--cloud-storage}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provisionne le bucket `storage` du module Common ; inutilisé pour le montage principal `/data` lorsque `stateful_pvc_enabled = true` est actif (le PVC remplace GCS FUSE à ce chemin), mais tout de même créé et disponible pour les surcharges `gcs_volumes`. |
| `gcs_volumes` | `[]` | Montages GCS FUSE supplémentaires, par exemple un bucket de bibliothèque multimédia en lecture seule à un chemin distinct. |

### Groupe 15 — Cache Redis {#group-15--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` (valeur par défaut du socle) → forcé à `false` par `main.tf` | Audiobookshelf n'utilise pas Redis ; la variante force en dur `enable_redis = false` dans son appel `App_GKE` indépendamment de la valeur de cette variable. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Fixé — Audiobookshelf ne dispose d'aucune base de données SQL ; tous les autres paramètres de base de données sont transmis uniquement pour la compatibilité avec le socle et n'ont aucun effet. |

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Activé par défaut pour ce module (contrairement à la plupart des modules GKE, qui désactivent cette option par défaut). |
| `application_domains` | `[]` | Noms d'hôtes personnalisés + certificat géré ; fournissez-en un pour utiliser le domaine personnalisé. |
| `reserve_static_ip` | `true` | IP externe stable d'un redéploiement à l'autre. |

### Groupe 22 — VPC Service Controls et journaux d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite des autorisations au niveau de l'organisation). |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés (Cloud Audit Logs). |

Tous les autres paramètres suivent le comportement standard de [App_GKE](App_GKE.md).

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide
de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du Service Kubernetes. |
| `namespace` | Espace de noms dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Table de correspondances des ClusterIP pour les services spécifiques aux environnements (stages). |
| `service_external_ip` | IP du LoadBalancer externe (lorsqu'une IP statique est réservée). |
| `service_url` | URL pour accéder à Audiobookshelf. |
| `statefulset_name` | Nom du StatefulSet. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | État de la surveillance (monitoring) et canaux associés. |
| `initialization_jobs` | Noms de tous les jobs de configuration personnalisés (aucun par défaut). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `cicd_configuration` | État de la CI/CD et détails (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État de VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journaux d'audit et état CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du premier administrateur (nom d'utilisateur `admin`). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* lors du plan — un paramètre `StatefulSet` forcé en même temps qu'un paramètre sans état, IAP sans identités autorisées, `quota_memory_*` indiqué sous forme d'entiers bruts, un intervalle `container_port`/`backup_retention_days` hors limites. Une configuration non valide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment du apply ou à l'exécution.

| Paramètre | Valeur par défaut judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `max_instance_count` | `1` | Critique | Plusieurs pods écrivent dans la même base de données SQLite via le PVC partagé — corruption de la base de données. |
| `stateful_pvc_enabled` | `true` | Critique | La désactivation bascule vers un montage de type GCS-FUSE pour `/data` ; gcsfuse corrompt la base de données SQLite et l'index des fichiers multimédias d'Audiobookshelf. |
| `CONFIG_PATH` / `METADATA_PATH` (via `environment_variables`) | conserver les valeurs par défaut | Critique | Les modifier après le premier démarrage rend orphelins la base de données SQLite existante et les métadonnées en cache. |
| `stateful_pvc_mount_path` | `/data` | Critique | Doit rester synchronisé avec `CONFIG_PATH`/`METADATA_PATH` ; une incohérénce signifie que la base de données SQLite n'est jamais réellement persistée sur le PVC. |
| `stateful_pvc_storage_class` | `rad-hdd-rwo` (HDD) recommandé plutôt que la valeur par défaut `standard-rwo` (SSD) | Élevé | Ce module utilise actuellement par défaut `standard-rwo`, ce qui consomme le quota régional strict `SSD_TOTAL_GB` (par exemple, seulement 500 Go sur Qwiklabs) ; la charge de travail SQLite/multimédia d'Audiobookshelf n'a pas besoin des IOPS des SSD. Une campagne de plusieurs applications stateful basées sur des SSD peut épuiser le quota — passez `-var stateful_pvc_storage_class=rad-hdd-rwo` pour utiliser à la place un disque dur (`pd-standard`). Réduire la charge de travail à zéro ne libère **pas** le PVC ; seule sa suppression le fait. |
| `container_port` | `80` | Critique | Audiobookshelf écoute sur le port 80 (`PORT=80` injecté par `Audiobookshelf_Common`) ; une incohérence fait échouer toutes les sondes de santé. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Les entiers bruts sont traités comme des octets et bloquent toute planification de pod dans l'espace de noms (uniquement pertinent si `enable_resource_quota = true`). |
| `enable_redis` | `false` forcé quelle que soit l'entrée | Faible | Audiobookshelf n'a pas l'utilité de Redis ; la variante ignore cette variable et transmet toujours `false` au socle. |
| `application_version` | tag épinglé | Moyen | `latest` résout silencieusement vers le tag épinglé `2.39.0` ; épinglez explicitement pour contrôler les mises à niveau. |
| `enable_custom_domain` / `application_domains` | `true` / définir un nom d'hôte | Moyen | Laissé à `true` sans `application_domains`, le module se replie sur l'URL interne du cluster ou l'IP du LoadBalancer plutôt que sur un nom d'hôte stable. |
| `enable_cloudsql_volume` | `false` | Faible | Aucun Cloud SQL n'existe ; l'activer gaspille un sidecar. |
| `backup_retention_days` | `7` (à augmenter pour la prod) | Moyen | Trop court pour la conservation de conformité. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, autoscaling, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration d'application spécifique à Audiobookshelf partagée avec la variante Cloud Run est décrite dans **[Audiobookshelf_Common](Audiobookshelf_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Audiobookshelf sur GKE Autopilot](../labs/Audiobookshelf_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Audiobookshelf sur Google Cloud Run](Audiobookshelf_CloudRun.md) — la même application sur Cloud Run, pour lorsque vous avez besoin de l'autre cible de déploiement.
- [Audiobookshelf Common — Shared Application Configuration](Audiobookshelf_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Calibre-Web on GKE Autopilot](CalibreWeb_GKE.md), [Komga on GKE Autopilot](Komga_GKE.md), [Kavita on GKE Autopilot](Kavita_GKE.md), [Navidrome on GKE Autopilot](Navidrome_GKE.md) dans la solution **Bibliothèque numérique**.
