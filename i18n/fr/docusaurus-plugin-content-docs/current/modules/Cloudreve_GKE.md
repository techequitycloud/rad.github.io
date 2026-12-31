---
title: "Cloudreve on GKE Autopilot"
description: "Configuration reference for deploying Cloudreve on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/Cloudreve_GKE.md @ 2ea88681 sha256:105b57613643 -->

# Cloudreve on GKE Autopilot {#cloudreve-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Cloudreve_GKE.png" alt="Cloudreve on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Cloudreve est une plateforme open source populaire d'hébergement cloud et de partage de fichiers auto-hébergée, écrite en Go. Elle fournit une interface utilisateur web pour le téléversement (upload), l'organisation, l'aperçu et le partage de fichiers, avec des back-ends de stockage extensibles. Ce module déploie Cloudreve sur **GKE Autopilot** au-dessus du module socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Cloudreve et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Cloudreve sur RAD et comment cela se compare {#what-cloudreve-costs-on-rad-and-how-that-compares}

**Cloudreve sur le module GKE Autopilot de RAD coûte environ 42,08 $ par mois dans un projet Google Cloud qui vous appartient, plus des frais de module uniques de 75 crédits (7,50 $).** Cloudreve est une plateforme open source d'hébergement cloud et de partage de fichiers auto-hébergée. Pour un coût minimal, le [guide Cloud Run](Cloudreve_CloudRun.md) exécute le même Cloudreve pour environ 32,57 $ par mois ; ne choisissez GKE ici que si Cloudreve doit rester en permanence, s'étendre sur plusieurs réplicas (pods) ou s'exécuter à côté d'autres charges de travail Kubernetes.

Si Cloudreve n'est nécessaire que de temps en temps — pour une démo, un essai, une charge de travail saisonnière ou d'étude —, un projet géré par RAD peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires, ce qui fait tomber ces 42,08 $ à quelques dollars par mois. Voir **Pausez-le gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud qui vous appartient | Dans un projet géré par RAD |
|---|---|---|
| Frais de module, une fois par déploiement | 75 crédits (7,50 $ au prix de la recharge) | 67,5 crédits (10 % de réduction) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (calendrier UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients constituent l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **42,08 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Comptabilisé heure par heure en crédits ; RAD publie **75 crédits par jour**, soit environ 2 250 par mois (environ 225 $ au prix de la recharge ; estimé à partir des prix publics de Google, et incluant les frais de cluster) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes de budget ; vous obtenez l'accès à la console, et un solde minimum acheté est maintenu en réserve |

**Pourquoi les deux colonnes diffèrent.** Le chiffre pour un projet géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ par mois) et le socle partagé du projet. Dans votre propre projet, le niveau gratuit (free tier) de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre pour un projet personnel. Ce montant est estimé à partir des prix publics de Google, car l'historique GKE géré par RAD est encore insuffisant pour le mesurer exactement ; c'est pourquoi la confirmation de déploiement ne l'affiche pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exempt des frais de module, quel que soit leur montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins sur un abonnement. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 1x vCPU / 1 Gio | 36,08 $ |
| Cloud NAT et réseau | 5 $ |
| Cloud Storage (compléments, sauvegardes) | 1 $ |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre unique cluster, sinon ~73 $ |
| **Total** | **environ 42,08 $** |

### Comment cela se compare {#how-it-compares}

- Exécutez-le vous-même : un VPS exécutant Cloudreve et son propre back-end de stockage coûte moins cher en espèces : une instance Hetzner CPX22 ou DigitalOcean 2 vCPU / 4 Go revient à environ 24 $ par mois, ou une instance GCP `e2-standard-2` à environ 49 $ par mois — sans compter votre propre temps pour les sauvegardes, les correctifs de sécurité et les mises à niveau, que Cloud SQL, Secret Manager et la surveillance gérés par RAD prennent en charge pour vous.
- RAD ne prétend jamais être moins cher que l'infrastructure brute en termes financiers — ce n'est généralement pas le cas. La différence réside dans ce que RAD gère pour vous : les correctifs, les sauvegardes, les secrets et la surveillance, ainsi que la possibilité de suspendre Cloudreve gratuitement au lieu de payer pour de la capacité inactive (voir ci-dessous).

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Cloudreve s'exécute dans **un projet géré par RAD**, vous disposez d'une seconde option qui va bien au-delà de la réduction à zéro (scaling to zero) : **supprimer l'ensemble du projet et le restaurer dans un délai de 30 jours pour presque rien.** Cette approche convient beaucoup mieux à un Cloudreve dont vous n'avez besoin que ponctuellement qu'un fonctionnement continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; par conséquent, la restauration ne peut pas être considérée comme un moyen infaillible de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas le projet immédiatement : il le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est facturé pendant cette période d'attente. Contrairement à la suppression d'un module unique, cela ne détruit pas les ressources GKE Autopilot une par une — tout le projet, et tout ce qu'il contient, s'arrête simplement.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Étant donné que rien n'a été détruit individuellement, cette mise à jour (Update) retrouve les mêmes ressources déjà en place — il s'agit d'une vérification et non d'un rebuild, et un Update ne facture jamais à nouveau les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ainsi, un mois d'utilisation ponctuelle peut coûter quelques dollars, et non les 225 $ par mois nécessaires pour le maintenir en marche.** Déployez Cloudreve, utilisez-le, supprimez le projet. Restaurez-le la prochaine fois que vous en avez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module uniques ainsi que le nombre d'heures où il a réellement été actif.
- **Ce que cela nécessite.** Vous devez posséder le projet (et non un projet importé « bring-your-own » pour lequel RAD gère uniquement la facturation), et vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement. La restauration est admise de la même manière que la création d'un nouveau projet : votre solde de crédits achetés doit toujours atteindre le seuil minimum du palier (100 crédits pour le palier sandbox utilisé pour la plupart des études et démos). Google indique que la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.
- **Une lacune réelle : le seau (bucket) de sauvegarde ne survit pas.** Les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression douce / soft delete de Cloud Storage, tel que configuré par le module) ; ne comptez donc pas dessus une fois que vous supprimez le projet, même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Cloudreve et souhaitez conserver ce travail, copiez une sauvegarde en dehors du projet (vers Google Drive ou un autre bucket) avant de procéder à la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

GKE Autopilot maintient au moins un pod en cours d'exécution, de sorte qu'il ne descend jamais à zéro de lui-même. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la période de 30 jours écoulée, la seule façon d'arrêter de payer est de supprimer le déploiement et de le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 75 crédits (7,50 $) dans votre propre projet. La suppression permet d'économiser de l'argent uniquement si Cloudreve devait autrement rester inutilisé pendant environ 6 jours ou plus dans votre propre projet (1,40 $ par jour), ou environ 1 jour ou plus dans un projet géré par RAD (75 crédits par jour).
- **Conservez vos données au préalable.** Les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du déploiement et sont supprimées avec lui ; copiez donc la dernière sauvegarde avant la suppression si vous souhaitez la conserver.
- **Notez vos paramètres.** RAD ne recrée pas un déploiement supprimé pour vous ; vous saisissez à nouveau les paramètres lors du déploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pour une durée de 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour sa propre utilisation. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille s'épuise, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de facture inattendue. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou mobile money.

**Sources (8 octobre 2026) :** Prix publics Google Cloud issus de l'API Cloud Billing Catalog ; frais propres de RAD et estimations des crédits journaliers issus de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de récupération de 30 jours et ce qu'elle indique concernant les objets Cloud Storage sans suppression douce. Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Cloudreve s'exécute sous la forme d'un unique binaire Go servant à la fois l'interface utilisateur web et l'API de stockage de fichiers. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Binaire Go unique sur le port 5212, `StatefulSet` par défaut |
| Persistance | Volume persistant en mode bloc (via `stateful_pvc_enabled`) | Monté sur `/cloudreve` ; contient la base de données SQLite intégrée, `conf.ini`, et les fichiers téléversés |
| Stockage objet | Cloud Storage | Un bucket `storage` provisionné automatiquement, mais uniquement raccordé en tant que montage GCS FUSE lorsque le PVC bloc est désactivé |
| Base de données | Aucune | Cloudreve utilise une base de données SQLite intégrée sur le volume bloc — aucune instance Cloud SQL n'est créée |
| Secrets | Secret Manager | Aucun créé — le mot de passe administrateur du premier lancement est généré par Cloudreve lui-même et affiché dans les logs du conteneur |
| Ingress | Kubernetes Gateway / Cloud Load Balancing | Domaine personnalisé activé par défaut ; IP statique réservée par défaut |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Pas de base de données SQL.** `database_type` est fixé à `NONE` par `Cloudreve_Common` ; toutes les variables liées à Cloud SQL sont transmises au socle uniquement pour la compatibilité des interfaces et n'ont aucun effet.
- **`stateful_pvc_enabled = true` par défaut — obligatoire, et non optionnel.** La base de données SQLite intégrée de Cloudreve et le stockage de fichiers local résident ensemble dans son répertoire de travail, `/cloudreve`. Un montage GCS FUSE à cet endroit corromprait le verrouillage de fichiers de SQLite, c'est pourquoi le module utilise par défaut un PVC en mode bloc (`StatefulSet`) à la place ; `workload_type` n'a pas besoin d'être défini séparément.
- **La co-localisation du binaire et des données est gérée lors du build de l'image.** L'image amont `cloudreve/cloudreve` conserve à la fois le binaire `cloudreve` et ses données dans `/cloudreve`. Le Dockerfile de ce module relocalise le binaire vers `/usr/local/bin/cloudreve` lors d'un build multi-étape (`ENTRYPOINT
  ["/usr/local/bin/cloudreve"]`, `WORKDIR /cloudreve`), de sorte que le montage du PVC sur `/cloudreve` ne masque que les fichiers de données, et jamais le binaire. Voir la [Section 3](#3-cloudreve-application-behaviour).
- **Le volume GCS et le PVC bloc s'excluent mutuellement au même chemin.** La variante ne monte le bucket auto-créé `storage` sur `/cloudreve` (`enable_gcs_storage_volume = !stateful_pvc_enabled`) que lorsque le PVC bloc est désactivé, évitant ainsi un conflit de double montage — avec la configuration stateful par défaut, ce bucket existe mais n'est **pas** monté dans le pod.
- **Pas de Cloud SQL, pas de Redis.** `enable_cloudsql_volume` définit `false` par défaut et `enable_redis` est explicitement remplacé par `false` dans `main.tf`.
- **Pas de secret d'administration injectable.** Cloudreve génère son propre mot de passe administrateur initial au premier démarrage et l'écrit dans les logs du conteneur — aucun secret Secret Manager n'est créé ; `secret_ids`/`secret_values` sont des tables vides.
- **Un seul réplica par défaut.** `min_instance_count = max_instance_count =
  1`, ce qui correspond à l'absence de prise en charge du clustering distribué / multi-nœud par Cloudreve.
- **`enable_pod_disruption_budget` définit par défaut `true`** (chose inhabituelle parmi les modules d'application), `pdb_min_available = "1"`, protégeant ainsi l'unique pod stateful.
- **Le domaine personnalisé et l'adresse IP statique sont activés par défaut** (`enable_custom_domain = true`, `reserve_static_ip = true`), contrairement à de nombreux autres modules d'application où ces options sont désactivées par défaut.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region $REGION --project $PROJECT` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms (namespace) et les autres identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Cloudreve {#a-gke-autopilot--the-cloudreve-workload}

Les pods Cloudreve sont planifiés sur Autopilot, qui facture le processeur et la mémoire réellement demandés par le pod. `stateful_pvc_enabled = true` étant configuré par défaut, la charge de travail est un `StatefulSet` doté d'une identité de pod unique et stable ainsi que d'un PVC bloc par pod, et non un `Deployment`.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → filtrez sur la charge de travail Cloudreve pour afficher les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche l'IP externe / la route de la Gateway.
- **CLI :**
  ```bash
  kubectl get statefulsets,pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" -l app=<application-name>
  ```

Reportez-vous à [App_GKE](App_GKE.md) pour savoir comment Autopilot, l'autoscaling et la décision du type de charge de travail (Deployment vs StatefulSet) sont gérés.

### B. Block Persistent Volume (StatefulSet PVC) {#b-block-persistent-volume-statefulset-pvc}

La base de données SQLite intégrée de Cloudreve (`cloudreve.db`), générée `conf.ini`, et les fichiers téléversés résident tous sous `/cloudreve`, le répertoire de travail du conteneur. `stateful_pvc_enabled = true` provisionne un PVC bloc par pod (`stateful_pvc_storage_class = standard-rwo` par défaut, un Balanced PD basé sur SSD) monté sur ce chemin — un montage GCS FUSE ici casserait la sémantique de verrouillage de fichiers de SQLite, le périphérique bloc est donc obligatoire. Les téléversements et les avatars sont conservés dans `/cloudreve/data/` plutôt que dans les dossiers propres de l'image `/cloudreve/uploads` et `/cloudreve/avatar` : l'image déclare ces deux derniers comme des VOLUMEs, que GKE prend en charge avec un stockage de nœud éphémère au-dessus du PVC, de sorte que les fichiers qui s'y trouvent disparaîtraient lors du remplacement d'un pod. Le point d'entrée (entrypoint) les relie à leur emplacement et migre tout ce qui se trouvait à l'ancien emplacement.

- **Console :** Kubernetes Engine → Storage (Stockage) → filtrez sur le PVC Cloudreve ; Compute Engine → Disks (Disques) affiche le Persistent Disk sous-jacent.
- **CLI :**
  ```bash
  kubectl get pvc -n "$NAMESPACE"
  kubectl describe pvc -n "$NAMESPACE" -l app=<application-name>
  gcloud compute disks list --project "$PROJECT" --filter="name~cloudreve"
  ```

N'oubliez pas que la réduction à zéro (`kubectl scale --replicas=0`) libère le CPU et la mémoire mais **conserve le PVC** — seule la suppression du PVC (ou de l'espace de noms) libère le quota SSD qu'il consomme. Reportez-vous à [App_GKE](App_GKE.md) pour connaître les mécanismes du groupe StatefulSet / PVC et le compromis sur la classe de stockage SSD vs HDD.

### C. Cloud Storage {#c-cloud-storage}

Un bucket Cloud Storage `storage` est créé automatiquement par `Cloudreve_Common`, mais il n'est monté dans le pod en tant que volume GCS FUSE que lorsque `stateful_pvc_enabled = false` (ce qui évite un conflit de double montage sur `/cloudreve` avec le PVC bloc). Avec la configuration stateful par défaut, le bucket existe mais reste inutilisé, à moins que vous ne l'ajoutiez en tant qu'entrée `gcs_volumes` explicite à un chemin de montage différent.

- **Console :** Cloud Storage → Buckets → filtrez sur le suffixe `storage` du déploiement.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~storage"
  kubectl get pvc,pv -n "$NAMESPACE"
  ```

Reportez-vous à [App_GKE](App_GKE.md) pour connaître les options CMEK et le pilote GCS Fuse CSI.

### D. Secret Manager {#d-secret-manager}

`Cloudreve_Common` ne crée **aucun** secret Secret Manager pour Cloudreve lui-même — le mot de passe administrateur du premier lancement est généré en interne par Cloudreve et affiché dans les logs du conteneur au premier démarrage, et non stocké dans Secret Manager. Tous les secrets que vous configurez via `secret_environment_variables` sont tout de même projetés via le mécanisme standard Secret Store CSI.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~cloudreve"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=200 | grep -i "admin\|password"
  ```

Reportez-vous à [App_GKE](App_GKE.md) pour l'intégration de Secret Store CSI et les mécanismes de rotation (la rotation n'a aucun effet ici puisqu'aucun secret de service n'existe).

### E. Réseau et ingress {#e-networking--ingress}

Par défaut, la charge de travail utilise `enable_custom_domain = true` avec `reserve_static_ip = true` (Kubernetes Gateway API avec un certificat géré par Google). Pendant que la Gateway est active, le Service sous-jacent est `ClusterIP` : la Gateway constitue le point d'entrée externe.

- **Console :** Network services (Services réseau) → Load balancing (Équilibrage de charge) / Gateways ; VPC network (Réseau VPC) → IP addresses (Adresses IP).
- **CLI :**
  ```bash
  kubectl get svc,gateway,httproute -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Reportez-vous à [App_GKE](App_GKE.md) pour les détails concernant les domaines personnalisés, Cloud CDN et l'adresse IP statique.

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

La sortie standard (stdout/stderr) des pods est acheminée vers Cloud Logging ; les métriques GKE sont acheminées vers Cloud Monitoring. Des tests de disponibilité (uptime checks) et des règles d'alerte facultatifs sont disponibles (`uptime_check_config.enabled` définit `false`).

- **Console :** Logging → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards / Alerting (Tableaux de bord / Alertes).
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Cloudreve {#3-cloudreve-application-behaviour}

- **Aucun job d'initialisation de base de données.** `Cloudreve_Common` n'injecte pas de job `db-init`/`db-create` par défaut — Cloudreve ne possède aucune base de données SQL à provisionner. `initialization_jobs` exécute uniquement les jobs que vous fournissez explicitement.
- **Auto-configuration au premier démarrage, mot de passe administrateur dans les logs.** Au premier démarrage, Cloudreve crée son schéma SQLite sur le volume monté et génère le compte administrateur initial, en écrivant le mot de passe généré dans les logs du conteneur. Il n'y a pas d'étape de migration séparée ni de secret Secret Manager à récupérer — capturez-le avec `kubectl logs` avant que le tampon de log ne pivote, puis modifiez-le via l'interface web.
- **Le masquage de volume est corrigé au préalable dans le Dockerfile.** Sans la relocalisation décrite dans la [Section 1](#1-overview), le montage du PVC bloc sur `/cloudreve` masquerait le binaire co-localisé, entraînant une erreur `exec ./cloudreve: no such
  file or directory` (CrashLoopBackOff). Il s'agit d'un module à **build personnalisé** (`container_image_source = "custom"`, `image_source = "custom"` dans `Cloudreve_Common`) précisément pour que ce correctif (`modules/Cloudreve_Common/scripts/Dockerfile`) puisse y être intégré — il ne s'agit pas d'un simple passage transparent de l'image amont. La modification du Dockerfile nécessite un rebuild (`tofu taint
  'module.app_gke.module.app_build.null_resource.build_and_push_application_image[0]'` si un déclencheur par hachage de contenu rate la modification).
- **L'épinglage de version utilise un ARG de build spécifique à l'application.** Le Dockerfile lit `CLOUDREVE_VERSION` (épinglé à `3.8.3` lorsque `application_version =
  "latest"`), et non le paramètre générique `APP_VERSION` que le socle injecte et qui forcerait autrement le tag inrésoluble `latest`.
- **Chemins des sondes de santé.** La sonde de démarrage (startup probe) est de type **HTTP** sur `GET /` (`initial_delay_seconds = 15`, `failure_threshold = 10`, c'est-à-dire jusqu'à ~100s pour devenir prêt) ; la sonde de vivacité (liveness probe) est également de type **HTTP** sur `GET /` (`initial_delay_seconds = 30`, `period_seconds = 30`). Cloudreve ne dispose pas d'un point de terminaison de santé dédié distinct de son interface utilisateur web — `/` renvoie 200 dès que le serveur est opérationnel.
- **Sémantique de réplica unique, `OrderedReady`.** Avec `stateful_pod_management_policy` maintenu à sa valeur par défaut `null` → `OrderedReady` et `max_instance_count = 1`, un seul pod existe à la fois ; n'augmentez pas `max_instance_count` sans vérifier la prise en charge par Cloudreve de son propre mode multi-nœud/clustering (non géré par ce module).
- **Inspecter la configuration en cours d'exécution et le déploiement du StatefulSet :**
  ```bash
  kubectl get statefulsets -n "$NAMESPACE"
  kubectl rollout status statefulset/<service-name> -n "$NAMESPACE"
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- ls -la /cloudreve
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement de la même manière qu'elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Cloudreve sont répertoriés ; chaque autre entrée est héritée de [App_GKE](App_GKE.md) avec son comportement et ses valeurs par défaut standards.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `cloudreve` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Tag d'image `cloudreve/cloudreve` ; `latest` est épinglé à `3.8.3` au moment du build via l'ARG de build `CLOUDREVE_VERSION`. |
| `description` | `Cloudreve — self-hosted cloud storage / file-sharing system` | Remplit la description de la charge de travail GKE. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `cpu_limit` | `1000m` | CPU alloué au conteneur Cloudreve. |
| `memory_limit` | `1Gi` | Mémoire allouée ; dimensionner pour le service de fichiers et les transferts simultanés. |
| `min_instance_count` / `max_instance_count` | `1` / `1` | Cloudreve ne dispose pas de mode distribué/clustering — conservez les deux à 1. |
| `container_port` | `5212` | Fixé par `Cloudreve_Common` ; la variable n'est pas transmise à App_GKE et n'a aucun effet. |
| `enable_cloudsql_volume` | `false` | Cloudreve ne possède pas de base de données Cloud SQL. |
| `enable_image_mirroring` | `true` | Met en miroir l'image construite dans Artifact Registry. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | L'accès externe passe par la Gateway (`enable_custom_domain`) et non par le Service, par défaut. |
| `workload_type` | `null` → `StatefulSet` | Se résout automatiquement car `stateful_pvc_enabled = true`. |
| `session_affinity` | `None` | Aucun routage persistant (sticky routing) configuré par défaut. |

### Groupe 7 — Configuration du StatefulSet {#group-7--statefulset-configuration}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | **Obligatoire** pour Cloudreve — sa base de données SQLite et ses téléversements doivent résider sur un volume en mode bloc, et non sur gcsfuse. |
| `stateful_pvc_size` | `20Gi` | Taille pour la base de données SQLite plus les fichiers téléversés ; à augmenter pour les bibliothèques plus volumineuses. |
| `stateful_pvc_mount_path` | `/cloudreve` | Répertoire de travail de Cloudreve — ne pas modifier sans mettre également à jour les attentes du chemin de données de l'application. |
| `stateful_pvc_storage_class` | `standard-rwo` | Balanced PD basé sur SSD ; passez à `rad-hdd-rwo` (HDD) si le quota strict `SSD_TOTAL_GB` constitue une contrainte (voir [App_GKE](App_GKE.md)). |
| `stateful_fs_group` | `3000` | Correspond à la convention `fsGroup` du chart Helm de Cloudreve (le conteneur s'exécute en tant qu'UID 1000/GID 2000) afin que le PVC dispose des droits d'écriture pour le groupe. |

### Groupe 9 — Fiabilité {#group-9--reliability}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Activé par défaut (chose inhabituelle parmi les modules d'application) pour protéger l'unique pod stateful. |
| `pdb_min_available` | `"1"` | Exige que l'unique pod reste disponible lors de perturbations volontaires. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `GET /`, `initial_delay=15s`, `failure_threshold=10` | Aucun point de terminaison de santé dédié — Cloudreve sert `/` une fois prêt. |
| `liveness_probe` | HTTP `GET /`, `initial_delay=30s`, `period=30s` | Même point de terminaison que la sonde de démarrage. |

### Groupe 14 — Cloud Storage {#group-14--cloud-storage}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `gcs_volumes` | `[]` | Le bucket auto-créé `storage` n'est monté sur `/cloudreve` que lorsque `stateful_pvc_enabled = false` ; sinon, il existe et reste inutilisé à moins d'être monté sur un chemin différent ici. |

### Groupe 15 — Redis {#group-15--redis}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` (valeur par défaut d'App_GKE) mais **remplacé par `false`** dans `main.tf` | Cloudreve n'utilise pas Redis ; la variable n'a aucun effet quel que soit son paramètre. |

### Groupe 16 — Configuration de la base de données {#group-16--database-configuration}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Fixé par `Cloudreve_Common` — Cloudreve ne possède pas de base de données SQL ; toutes les autres variables `database_*`/`db_*`/`sql_*` sont transmises uniquement pour des raisons de compatibilité d'interface du socle et n'ont aucun effet. |

### Groupe 19 — Domaine personnalisé, adresse IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Activé par défaut, contrairement à de nombreux autres modules d'application. |
| `reserve_static_ip` | `true` | Adresse externe stable d'un redéploiement à l'autre. |
| `network_tags` | `["nfsserver"]` | La valeur par défaut comporte le tag `nfsserver` même si `enable_nfs` définit par défaut `false` pour Cloudreve — inoffensif sauf si NFS est activé séparément. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster décide des tags de ses machines. |

Tous les autres entrées suivent le comportement standard d'[App_GKE](App_GKE.md).

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du Service Kubernetes. |
| `namespace` | Espace de noms (namespace) dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Table de correspondances des ClusterIP pour les services spécifiques à chaque étape. |
| `service_external_ip` | IP du LoadBalancer externe (lorsqu'une adresse IP statique est réservée). |
| `service_url` | URL pour accéder à Cloudreve. |
| `storage_buckets` | Buckets Cloud Storage créés (le bucket `storage`, monté uniquement si `stateful_pvc_enabled = false`). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut de la surveillance et canaux. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `initialization_jobs` | Noms de tous les jobs d'initialisation fournis par l'utilisateur (Cloudreve n'en injecte aucun par défaut). |
| `statefulset_name` | Nom du StatefulSet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails de la CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et statut CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

**L'adresse dans les liens de partage.** Cloudreve démarre avec `http://localhost` comme adresse propre. À chaque démarrage, le module remplace cette première valeur par l'adresse réelle du site (`GKE_SERVICE_URL`), de sorte que les liens de partage s'ouvrent correctement pour les personnes qui les reçoivent. Une adresse que vous enregistrez vous-même sous **Site URL** sur la page d'administration n'est jamais modifiée. Si vous utilisez votre propre domaine, configurez-le directement là-bas. Pour utiliser une autre adresse dès le départ, définissez `CLOUDREVE_SITE_URL` dans `environment_variables`.

> Niveau de risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et leurs combinaisons* au moment du plan — un `StatefulSet` forcé en même temps qu'un paramètre stateless, IAP sans identités autorisées, `quota_memory_*` fournis sous forme d'entiers bruts, ou un intervalle hors limites `container_port`/`backup_retention_days`. Une configuration non valide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou à l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | Critique | Le désactiver sans fournir de montage de stockage bloc équivalent permet à SQLite de résider sur gcsfuse (ou sur un disque éphémère), ce qui risque de corrompre la base de données ou d'entraîner une perte totale de données lors de la recréation du pod. |
| `stateful_pvc_mount_path` | `/cloudreve` | Critique | Modifier ce paramètre pour l'éloigner du répertoire de travail de Cloudreve déconnecte le volume persistant de l'endroit où l'application lit et écrit réellement sa base de données et ses téléversements. |
| Relocalisation du binaire dans le Dockerfile (`/usr/local/bin/cloudreve`) | Conserver tel quel | Critique | Revenir à `ENTRYPOINT ["./cloudreve"]` à l'intérieur de `/cloudreve` réintroduit le masquage de volume (volume-shadowing) : le montage du PVC bloc masque le binaire et le pod entre en CrashLoopBackOff avec l'erreur `exec ./cloudreve: no such file or directory`. |
| `max_instance_count` | `1` | Élevé | Cloudreve ne dispose pas de mode multi-nœud/clustering vérifié dans ce module ; un passage à plus d'un réplica risque de provoquer des écritures concurrentes sur le même fichier SQLite (un seul pod possède réellement le PVC en mode StatefulSet `OrderedReady`, mais ne supposez pas que des nombres plus élevés sont sûrs). |
| `stateful_pvc_storage_class` | `standard-rwo` (SSD) ; `rad-hdd-rwo` (HDD) en cas de pression sur les quotas | Moyen | Le SSD consomme le quota strict `SSD_TOTAL_GB`. La réduction à zéro ne libère pas le PVC — seule la suppression le permet. |
| Récupération du mot de passe admin | À capturer depuis `kubectl logs` immédiatement après le premier démarrage | Moyen | Le mot de passe administrateur généré n'est affiché dans les logs du conteneur qu'une seule fois ; le rater vous verrouille hors du compte super-admin du premier lancement jusqu'à ce qu'il soit réinitialisé via le conteneur. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Les entiers bruts sont traités comme des octets et bloquent toute planification de pod dans l'espace de noms. |
| `reserve_static_ip` | `true` | Moyen | Sans cela, l'adresse IP externe / de la Gateway peut changer d'un redéploiement à l'autre, ce qui casse le DNS et les liens mis en signet. |
| `gcs_volumes` sur `/cloudreve` alors que `stateful_pvc_enabled = true` | À éviter | Élevé | Un montage GCS FUSE et le PVC bloc ciblant tous deux `/cloudreve` entrent en conflit ; le module Common n'active le montage GCS que lorsque le PVC bloc est désactivé. |
| `backup_retention_days` | `7` (à augmenter pour la prod) | Moyen | Trop court pour une conservation conforme (compliance). |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, autoscaling, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir d'images —, reportez-vous à **[App_GKE](App_GKE.md)**. La configuration de l'application spécifique à Cloudreve partagée avec la variante Cloud Run est décrite dans le module `Cloudreve_Common` (`modules/Cloudreve_Common`) ; un guide `Cloudreve_Common.md` dédié n'existe pas encore dans cet ensemble de documentation.

## Guides associés {#related-guides}

- [Lab pratique : Cloudreve sur GKE Autopilot](../labs/Cloudreve_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Cloudreve sur Google Cloud Run](Cloudreve_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Cloudreve Common — Configuration d'application partagée](Cloudreve_Common.md) — la configuration partagée par les deux cibles de déploiement.
