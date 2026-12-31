---
title: "Netdata sur GKE Autopilot"
description: "Documentation de configuration pour le déploiement de Netdata sur GKE Autopilot avec le module RAD : variables, architecture, réseau et exploitation."
---

<!-- translated-from: docs/modules/Netdata_GKE.md @ 2ea88681 sha256:d9ef2633b67c -->

# Netdata sur GKE Autopilot {#netdata-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Netdata_GKE.png" alt="Netdata sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Netdata est un agent de surveillance des performances et de la santé en temps réel, open source, qui collecte des milliers de métriques par seconde (CPU, mémoire, disque, réseau, conteneurs, services) sans aucune configuration et les visualise sur un tableau de bord web interactif intégré. Il est écrit en C pour un impact minimal et expose une API REST pour interroger les données collectées. Ce module déploie Netdata sur **GKE Autopilot** au-dessus du socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Netdata ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, mise à l'échelle automatique (autoscaling), CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Netdata sur RAD, et comment cela se compare {#what-netdata-costs-on-rad-and-how-that-compares}

**Netdata sur le module GKE Autopilot de RAD coûte environ 42 à 115 $US par mois, les frais de module étant prélevés une seule fois en crédits RAD.** GKE Autopilot convient à Netdata qui doit rester actif, s'étendre sur plusieurs pods ou tourner à côté d'autres charges de travail Kubernetes ; pour un coût minimal, le [module Cloud Run](Netdata_CloudRun.md) exécute le même Netdata pour environ 19 $US par mois. Si vous n'en avez besoin qu'occasionnellement (une démo, un projet saisonnier, un outil en cours d'évaluation), un projet géré par RAD peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires au lieu de payer pour le laisser inactif. Voir **Mettre en pause gratuitement**, ci-dessous. Les chiffres sont valables au 8 octobre 2026 ; les sources sont indiquées à la fin de cette section.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

RAD déploie **Netdata**, qui est open source, il n'y a donc pas de frais de licence par utilisateur. Vous payez pour
trois éléments :

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 75 crédits (8 $US au prix de la recharge) | 67,5 crédits (10 % de réduction) |
| Builds | Inclus dans le prix : aucun frais de build à la création, 5 mises à jour par mois (mois civil UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **42 $US par mois** pour la configuration par défaut (tableau ci-dessous) — davantage si ce n'est pas votre seul cluster Autopilot | Comptabilisé à l'heure en crédits ; RAD publie **75 crédits par jour**, soit environ 2 250 par mois (environ 225 $US au prix de la recharge ; estimé à partir des prix publics de Google, frais de cluster inclus) |
| Qui possède quoi | Vous êtes propriétaire du projet et de sa facturation ; RAD le déploie et le met à jour | RAD est propriétaire du projet avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console et un solde minimum acheté est maintenu en réserve |

**Pourquoi les deux colonnes diffèrent.** Le montant géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $US par mois) et le socle partagé du projet. Dans votre propre projet, le niveau gratuit de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre de votre propre projet. Il est estimé à partir des prix publics de Google car il n'y a pas encore assez d'historique GKE géré par RAD pour le mesurer, de sorte que la confirmation du déploiement ne l'affiche pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit leur montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $US lors d'une recharge ponctuelle, et moins sur une formule par abonnement. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas un deuxième jeu de ces ressources.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 1 vCPU / 1 Gio | 36,08 $US |
| Cloud NAT et réseau | 5 $US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $US |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ si c'est votre seul cluster, sinon ~73 |
| **Total** | **environ 42 $US** (environ 115 $US si ce n'est pas votre seul cluster Autopilot) |

### Comment cela se compare {#how-it-compares}

| Option | Prix | Qui l'exécute |
|---|---|---|
| Netdata Cloud, formule Business | 4,50 $/nœud/mois, facturé annuellement | Netdata. Métriques, journaux et rétention illimités ; RBAC, SSO et journaux d'audit |
| Netdata Cloud, formule Community | Gratuit | Netdata. Limité à 5 nœuds connectés et 1 tableau de bord personnalisé par pièce |
| **RAD, Cloud Run, votre propre projet** | **Environ 19 $US**, plus 4 $US une fois par déploiement | L'automatisation de RAD, dans votre projet |
| **RAD, Cloud Run, un projet géré par RAD** | **Environ 270 crédits (22 à 27 $US)** | RAD |
| RAD, GKE Autopilot | Voir le [guide GKE](Netdata_GKE.md) | RAD |

La formule Cloud de Netdata est facturée par nœud connecté, ce qui convient à un parc de serveurs ; ce module déploie une seule instance Netdata qui se surveille elle-même (ainsi que les cibles qui lui sont assignées), la comparaison s'établit donc entre un nœud et le tarif Business de Netdata à 4,50 $/nœud/mois. **Un nœud auto-hébergé est de toute façon affranchi de la propre licence de Netdata** (l'agent est open source) ; ce que les frais de RAD rétribuent, c'est le déploiement, la mise à jour et la surface opérationnelle de niveau Cloud SQL que la formule Business obligerait sinon à acquérir séparément sur votre propre serveur.

### Mettre en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Netdata s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une seconde option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer le tout, et le restaurer dans les 30 jours pour un coût quasi nul.** Cela convient bien mieux à un usage occasionnel de Netdata (une démo, une évaluation, un projet saisonnier) que de le faire tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après leur restauration ; on ne peut donc pas compter sur cette fonction pour récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir réalisé les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées hors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, le recours de secours consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas le projet immédiatement : il le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est généré pendant cette attente. Contrairement à la suppression d'un module isolé, cela ne détruit pas le cluster ou la ressource de calcul un par un — c'est le projet entier et tout ce qu'il contient qui s'arrête simplement.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous invite à lancer une **Update** (mise à jour) sur chaque déploiement pour confirmer que tout est revenu. Rien n'ayant été individuellement détruit, cette mise à jour constate que les mêmes ressources sont déjà présentes — il s'agit d'une vérification et non d'un rebuild, et une mise à jour ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Un mois d'utilisation occasionnelle peut donc coûter quelques dollars, et non les 225 $US mensuels nécessaires pour le maintenir en marche.** Déployez Netdata, utilisez-le un moment, supprimez le projet. Restaurez-le la prochaine fois que vous en avez besoin, confirmez avec Update, et supprimez-le à nouveau une fois terminé. Vous ne payez que les frais de module uniques et le temps où Netdata a réellement été actif.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet apporté par vos soins pour lequel RAD gère uniquement la facturation), et vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement. La restauration est admise de la même façon que la création d'un nouveau projet : votre solde de crédits achetés doit toujours couvrir le plancher du palier (les 100 crédits du palier sandbox utilisés pour la plupart des études et démos suffisent). Google indique que la plupart des services refonctionnent pleinement dans les 36 heures suivant une restauration.
- **Une lacune notable : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un compartiment (bucket) à l'intérieur du projet, et ce compartiment ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois le projet supprimé — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Netdata et souhaitez conserver ce travail, copiez une sauvegarde à l'extérieur (sur Google Drive ou dans un compartiment hors du projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.

### Ne payer que pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

L'option ci-dessus s'applique uniquement à un projet géré par RAD ; **dans votre propre projet, ou une fois le délai de 30 jours écoulé, la méthode pour stopper les frais consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 75 crédits (7,50 $US) dans votre propre projet, ou 67,5 crédits dans un projet géré par RAD. La suppression permet d'économiser de l'argent dès lors que Netdata serait autrement resté inutilisé pendant environ 6 jours ou plus dans votre propre projet (environ 1,40 $US par jour), ou environ 1 jour ou plus dans un projet géré par RAD (75 crédits par jour).
- **L'essentiel du coût de fonctionnement provient généralement de la base de données et de toute machine virtuelle de fichiers/cache partagée.** Celles-ci ne s'arrêtent que lorsque plus rien dans le projet ne les utilise, supprimer Netdata alors qu'une autre entité partage le projet n'économise donc que la part de calcul propre à cette application.
- **Conservez vos données au préalable.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, veillez donc à copier la sauvegarde la plus récente avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements managés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour un groupe. Chaque participant dispose de Netdata dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant règle sa propre participation. Tout est supprimé à la fin de la session et les crédits inutilisés reviennent au formateur.
- **Environnements managés, pour les cabinets de conseil.** Un partenaire exécute Netdata pour un client à partir d'un portefeuille cloisonné qu'il alimente, et règle directement avec le client. Si le solde du portefeuille faibli, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de facture inattendue. À la fin, le partenaire transmet le projet et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 devises, incluant XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou mobile money.

**Sources (8 octobre 2026) :** Prix publics de Google Cloud issus de l'API Cloud Billing Catalog ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de récupération de 30 jours et ce qu'elle indique concernant les objets Cloud Storage sans suppression logique (soft delete) ; tarifs RAD et estimations de crédits journaliers issus de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Tarification de Netdata Cloud](https://www.netdata.cloud/pricing/). Les prix sont sujets à modification ; vérifiez chaque source avant de vous baser sur un chiffre.

## 1. Vue d'ensemble {#1-overview}

Netdata s'exécute sous la forme d'une charge de travail Kubernetes unique. Le déploiement assemble un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Un pod Netdata unique sur le port `19999`, 1 vCPU / 1 Gio par défaut |
| Base de données | Aucune | `database_type = "NONE"` — Netdata conserve sa propre base de données de métriques interne (dbengine) sur disque ; aucune instance Cloud SQL n'est créée |
| Persistance des fichiers | PVC de bloc par pod (par défaut) | `stateful_pvc_enabled = true` provisionne un PVC `standard-rwo` de 20 Gio (SSD) à `/var/cache/netdata` ; `/var/lib/netdata` (identité et paramètres) est conservé sur le même disque ; Cloud Filestore (NFS) est disponible mais désactivé par défaut |
| Stockage objet | Cloud Storage | Un bucket `storage` est toujours provisionné, mais monté uniquement à `/var/lib/netdata` via GCS FUSE lorsque le PVC de bloc est désactivé |
| Secrets | Secret Manager | Le mot de passe de l'utilisateur du tableau de bord `admin`, généré par défaut (`enable_admin_password = true`) |
| Ingress | Service Kubernetes (`LoadBalancer` par défaut) | Domaine personnalisé optionnel via Kubernetes Gateway ; `ClusterIP`/`NodePort` disponibles |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Aucune base de données.** Netdata ne s'appuie pas sur Cloud SQL — tout l'état (le stockage de métriques dbengine, le journal des alarmes/santé et la configuration) réside sur le volume persistant monté. La variante GKE redirige directement `enable_cloudsql_volume = false` et aucun job `db-init` n'est exécuté.
- **Le PVC en stockage bloc est le mécanisme de persistance par défaut.** `stateful_pvc_enabled = true` (et, aucun `workload_type` n'étant défini, cela résout automatiquement la charge de travail en un **StatefulSet** — voir la section « StatefulSet auto-select » dans les conventions du dépôt). Le PVC utilise la StorageClass `standard-rwo` (sur support SSD) par défaut, d'une taille de `20Gi`, monté à `/var/cache/netdata`. Le script de démarrage y conserve également `/var/lib/netdata`. Des sémantiques de véritables périphériques de bloc sont requises car les fichiers dbengine de Netdata sont corrompus par GCS FUSE.
- **Le bucket GCS `storage` est créé dans tous les cas mais n'est monté qu'en secours.** `Netdata_GKE` définit son `main.tf` sur `enable_gcs_storage_volume = !stateful_pvc_enabled`, de sorte qu'avec le PVC par défaut (`true`), le montage GCS FUSE est ignoré pour éviter un double montage sur le même chemin. Désactivez `stateful_pvc_enabled` pour basculer vers le bucket GCS au lieu d'un PVC de bloc.
- **Redis est désactivé de force.** Le paramètre `main.tf` de `Netdata_GKE` code en dur `enable_redis = false` dans l'appel à `App_GKE`, contournant la valeur par défaut de la variable `true` — Netdata n'utilise pas Redis.
- **Réplica unique par défaut.** `min_instance_count = 1`, `max_instance_count = 1`. Netdata écrit sa base de données de métriques sur un seul PVC ; l'exécution de plusieurs réplicas sur le même volume n'est pas prise en charge.
- **Le tableau de bord demande une connexion.** Avec `enable_admin_password = true` (la valeur par défaut), le module génère un mot de passe, le conserve dans Secret Manager, et un petit proxy intégré à l'image du module le réclame : nom d'utilisateur `admin`, pour tous les chemins sauf `/api/v1/info`, dont les sondes de santé ont besoin. Netdata lui-même ne comporte pas d'authentification, de sorte qu'avec `false`, toute personne accédant à l'adresse voit toutes les métriques. Une adresse publique sans authentification est refusée au moment du plan, à moins que `enable_iap = true`.
- **`service_type` est défini par défaut sur `LoadBalancer`** (accès externe), le tableau de bord est donc accessible depuis l'extérieur du cluster via une IP externe dès que le Service est provisionné, derrière l'authentification décrite ci-dessus. Définissez `service_type = ClusterIP` et `enable_custom_domain = false` pour le limiter à un usage interne uniquement. Définissez `application_domains` pour votre propre domaine.
- **L'image est un build personnalisé léger.** `Netdata_Common` fournit un `Dockerfile` minimal (`FROM netdata/netdata:${NETDATA_VERSION}`) uniquement pour permettre au socle de mettre en miroir l'image amont dans Artifact Registry ; `application_version = "latest"` épingle le build à une balise (tag) stable connue (`v2.13.1`) via l'ARG de build spécifique à l'application `NETDATA_VERSION`.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Netdata {#a-gke-autopilot--the-netdata-workload}

Netdata s'exécute sous la forme d'un pod unique planifié sur Autopilot, qui facture le processeur et la mémoire réellement demandés par le pod. Avec la configuration `stateful_pvc_enabled
= true` par défaut, la charge de travail est un **StatefulSet** doté d'une identité de pod stable et d'un PVC dédié par pod.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Netdata pour consulter les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche l'adresse ClusterIP ou l'IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" -l app=<application-name>
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail (Deployment ou StatefulSet) sont gérés.

### B. Stockage persistant — PVC de bloc (par défaut) ou NFS {#b-persistent-storage--block-pvc-default-or-nfs}

Le magasin de métriques dbengine de Netdata et le journal des alarmes résident sous `/var/cache/netdata` ; son identité, ses désactiveurs d'alertes et les paramètres configurés dans son interface web se trouvent sous `/var/lib/netdata`. Les deux résident sur un seul disque (le second dans le dossier `var-lib-netdata`), ils survivent donc à un redémarrage et sont inclus dans la sauvegarde. Un site créé avant cette évolution se voit attribuer une nouvelle identité une fois de plus, lors de la mise à jour : ses anciennes mesures restent dans la liste sous une seconde entrée marquée comme obsolète.

Un site restauré à partir d'une sauvegarde hérite de l'identité du site dont il est issu, ce qui convient lorsqu'il remplace ce site. Si les deux doivent coexister, attribuez au nouveau sa propre identité. Supprimer le fichier ne suffit pas (Netdata réécrit l'ancienne identité à son arrêt) ; écrivez-en une nouvelle et redémarrez :

```bash
POD="$(kubectl get pods -n "$NAMESPACE" -o name | grep -- '-0$')"
kubectl exec -n "$NAMESPACE" "$POD" -- sh -c \
  'cat /proc/sys/kernel/random/uuid | tr -d "\n" > /var/lib/netdata/registry/netdata.public.unique.id'
kubectl delete -n "$NAMESPACE" "$POD"
```

Cela modifie uniquement l'identité de la machine. La liaison à Netdata Cloud (`/var/lib/netdata/cloud.d`) figure également dans la sauvegarde et est reprise par le site restauré ; si les deux sites subsistent, connectez à nouveau le nouveau à Netdata Cloud (non testé ici).

Par défaut, le disque est un **PVC de stockage bloc** par pod (`standard-rwo` StorageClass `stateful_pvc_enabled = true`, `20Gi`) — requis car le format de fichier de dbengine nécessite de véritables sémantiques de périphériques de bloc (GCS FUSE le corrompt). Cloud Filestore (NFS) est disponible en tant que montage partagé alternatif (`false`, valeur par défaut `enable_nfs`) mais ne constitue pas la voie recommandée pour les fichiers de données propres à Netdata.

- **Console :** Kubernetes Engine → Storage (Stockage) → Persistent Volume Claims ; Filestore → Instances (uniquement si NFS est activé).
- **CLI :**
  ```bash
  kubectl get pvc -n "$NAMESPACE"
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  ```

Consultez [App_GKE](App_GKE.md) pour le provisionnement de PVC StatefulSet, le compromis HDD/SSD `stateful_pvc_storage_class` et la découverte NFS.

### C. Cloud Storage (chemin de secours) {#c-cloud-storage-fallback-path}

Un bucket **Cloud Storage** (portant le suffixe `storage`) est provisionné automatiquement indépendamment du paramètre PVC, et le compte de service de la charge de travail se voit accorder l'accès à celui-ci. Il n'est monté dans le pod (via GCS FUSE) que lorsque `stateful_pvc_enabled = false`, en tant que mécanisme de persistance de secours pour `/var/lib/netdata`.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~netdata"
  ```

Consultez [App_GKE](App_GKE.md) pour les options CMEK et les montages GCS Fuse.

### D. Secret Manager {#d-secret-manager}

Le seul secret est `NETDATA_ADMIN_PASSWORD` (`enable_admin_password`, par défaut `true`) : le mot de passe de l'utilisateur `admin` sur le tableau de bord, une valeur aléatoire de 32 caractères stockée dans Secret Manager et injectée en tant que Secret Kubernetes natif (via `explicit_secret_values`, et non via le chemin Secret Store CSI / SecretSync).

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~netdata-admin-password"
  gcloud secrets versions access latest --secret=<admin-password-secret-name> --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour l'intégration de Secret Store CSI et la rotation.

### E. Réseau et ingress {#e-networking--ingress}

Par défaut, la charge de travail est exposée en externe via une IP éphémère ou réservée (`service_type = LoadBalancer`, `reserve_static_ip = true`). Définissez `service_type = ClusterIP` et `enable_custom_domain = false` pour la limiter à un usage interne uniquement, ou configurez `application_domains` (avec `enable_custom_domain`, par défaut `true`) pour un accès routé par passerelle (Gateway) avec un certificat géré.

- **Console :** Network services (Services réseau) → Load balancing ; VPC network (Réseau VPC) → IP addresses (Adresses IP).
- **CLI :**
  ```bash
  kubectl get svc,gateway -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails des adresses IP statiques.

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

La sortie standard (stdout/stderr) des pods est acheminée vers Cloud Logging ; les métriques GKE vont vers Cloud Monitoring. Des tests de disponibilité (uptime checks) et des règles d'alerte optionnels sont disponibles (`uptime_check_config`, désactivés par défaut ; `alert_policies`).

- **Console :** Logging → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Netdata {#3-netdata-application-behaviour}

- **Aucun job d'initialisation par défaut.** `initialization_jobs` est défini par défaut sur `[]` — Netdata initialise sa propre base de données de métriques sur disque au premier démarrage ; il n'y a aucun job `db-init` ni de migration à attendre. Des jobs personnalisés peuvent être fournis pour des tâches de chargement/migration de données si nécessaire.
- **Aucun assistant de premier lancement.** Le tableau de bord est entièrement fonctionnel (sous réserve de `service_type`/ingress) dès que le pod est Ready. Connectez-vous en tant que `admin` avec le mot de passe provenant de Secret Manager.
- **Les sondes de santé ciblent `/api/v1/info`.** La sonde de démarrage (startup probe) (`startup_probe` : `initial_delay=15s`, `timeout=5s`, `period=10s`, `failure_threshold=10`) et la sonde de vivacité (liveness probe) (`liveness_probe` : `initial_delay=30s`, `timeout=5s`, `period=30s`, `failure_threshold=3`) sont toutes deux des requêtes HTTP `GET /api/v1/info`, sans authentification. Le même chemin est celui défini par défaut pour les variables du socle `health_check_config`, `startup_probe_config` et `uptime_check_config`.
  {/* TODO: vérifier le contrat exact du corps de réponse / du statut de /api/v1/info dans l'image déployée — les descriptions de variables y font référence comme étant "l'endpoint de vivacité dédié" de Netdata mais ne précisent pas la charge utile (payload). */}
- **Mise à l'échelle à instance unique.** `min_instance_count = 1` / `max_instance_count = 1` par défaut — la base de données de métriques sur le PVC est écrite par un seul processus ; ne dépassez pas 1 réplica sans avoir vérifié la configuration distribuée/de streaming de Netdata.
- **Épinglage de la version de l'image.** `application_version = "latest"` se résout par défaut à la valeur du Dockerfile épinglé `v2.13.1` au moment du build (l'ARG de build spécifique à l'application `NETDATA_VERSION`, et non le générique `APP_VERSION` injecté par le socle) — définissez une version explicite pour suivre une autre release.
- **Vérifier la charge de travail en cours d'exécution :**
  ```bash
  kubectl get pods,pvc -n "$NAMESPACE"
  kubectl exec -n "$NAMESPACE" <pod-name> -- wget -qO- http://127.0.0.1:19999/api/v1/info
  kubectl port-forward -n "$NAMESPACE" svc/<service-name> 19999:19999
  # then browse http://127.0.0.1:19999
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Netdata sont répertoriés ; chaque autre entrée est héritée de [App_GKE](App_GKE.md) avec son comportement et ses valeurs par défaut standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `netdata` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Balise (tag) d'image `netdata/netdata` utilisée comme base de build personnalisé ; `latest` est épinglé à une balise stable connue (`v2.13.1`) lors du build. |
| `enable_admin_password` | `true` | Demander une connexion sur le tableau de bord : utilisateur `admin`, mot de passe généré dans Secret Manager. La désactivation sur une adresse publique est refusée au moment du plan, à moins que `enable_iap = true`. |

### Groupe 4 — Runtime et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `cpu_limit` | `1000m` | 1 vCPU. |
| `memory_limit` | `1Gi` | À augmenter pour un plus grand nombre de métriques collectées ou une rétention plus longue. |
| `min_instance_count` | `1` | À maintenir à 1 pour éviter les démarrages à froid (cold starts). |
| `max_instance_count` | `1` | **À maintenir à 1** — un PVC, un rédacteur (writer). |
| `container_port` | `19999` | Figé par `Netdata_Common` ; cette variable est purement informative et n'est pas transmise à `App_GKE`. |
| `enable_cloudsql_volume` | `false` | Netdata n'a pas de base de données Cloud SQL — conservez `false`. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | IP publique par défaut ; définissez `ClusterIP` et `enable_custom_domain = false` pour restreindre à un usage interne. |
| `workload_type` | `null` → `StatefulSet` | Se résout automatiquement en StatefulSet car `stateful_pvc_enabled = true`. |
| `session_affinity` | `None` | Aucun routage affinitaire (sticky) n'est nécessaire avec un réplica unique. |

### Groupe 7 — Configuration du StatefulSet {#group-7--statefulset-configuration}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | Provisionne un PVC de bloc par pod — requis pour que les fichiers dbengine de Netdata bénéficient de véritables sémantiques de périphériques de bloc (GCS FUSE les corrompt). |
| `stateful_pvc_size` | `20Gi` | Taille pour contenir votre fenêtre de rétention de collecte plus une marge. |
| `stateful_pvc_mount_path` | `/var/cache/netdata` | Emplacement où Netdata persiste sa base de données de métriques et son journal des alarmes. Avec cette valeur par défaut, son identité et ses paramètres y sont également conservés. |
| `stateful_pvc_storage_class` | `standard-rwo` (SSD) | Balanced-PD, sur support SSD. Consomme le quota `SSD_TOTAL_GB` — remplacez par `rad-hdd-rwo` (HDD) en cas de contrainte de quota, mais pas par `standard`, dont les disques ne peuvent pas être sauvegardés ; le modèle d'écriture de Netdata ne requiert pas des IOPS SSD. |
| `stateful_fs_group` | `3000` | Rend le PVC inscriptible par le groupe ; Netdata s'exécute sous l'UID 1000 / GID 2000. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` / `liveness_probe` | HTTP `GET /api/v1/info` | Sondes au niveau du conteneur acheminées via `Netdata_Common`. |
| `health_check_config` / `startup_probe_config` | HTTP `GET /api/v1/info` | Configuration des sondes au niveau du socle (même endpoint). |
| `uptime_check_config` | désactivé, chemin `/api/v1/info` | Activer pour un `google_monitoring_uptime_check_config` externe, utile uniquement une fois que le Service est publiquement accessible. |

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | Désactivé par défaut — la persistance est gérée par le PVC de bloc du StatefulSet à la place. À n'activer que si vous avez besoin d'un montage NFS partagé dans un but autre que les données dbengine de Netdata. |
| `nfs_mount_path` | `/mnt/nfs` | Ne correspond pas au même chemin que le montage du PVC (`/var/cache/netdata`) — évitez de pointer NFS vers le chemin du PVC. |

### Groupe 15 — Redis (non utilisé) {#group-15--redis-not-used}

Netdata n'utilise pas Redis. `enable_redis` définit par défaut `true` au niveau des variables, mais le paramètre `main.tf` de `Netdata_GKE` transmet inconditionnellement `enable_redis = false` à `App_GKE`, de sorte que la valeur par défaut de la variable est sans effet pour ce module — aucune connexion Redis n'est jamais injectée.

### Groupe 16 — Backend de base de données (non utilisé) {#group-16--database-backend-not-used}

`database_type` est figé sur `NONE` par `Netdata_Common` ; aucune instance Cloud SQL, base de données ou utilisateur n'est créé. Les variables `application_database_name` (`netdatadb`) / `application_database_user` (`netdatauser`) et les variables `db_*` associées ne sont déclarées que pour assurer la compatibilité avec la mise en miroir des variables du socle et n'ont aucun effet.

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Active le routage basé sur Gateway, mais n'a aucun effet tant que `application_domains` n'est pas renseigné. |
| `application_domains` | `[]` | Noms d'hôtes personnalisés + certificat géré. |
| `reserve_static_ip` | `true` | Adresse IP externe stable lors des redéploiements, dès lors que `service_type = LoadBalancer` ou une passerelle (Gateway) est utilisé. |

Toutes les autres entrées suivent le comportement standard de [App_GKE](App_GKE.md).

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du Service Kubernetes. |
| `namespace` | Espace de noms dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | Adresse ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Table de correspondances des ClusterIPs pour les services spécifiques aux environnements (stages). |
| `service_external_ip` | IP externe du LoadBalancer (lorsque `service_type = LoadBalancer` et qu'une IP statique est réservée). |
| `service_url` | URL pour accéder à Netdata. |
| `netdata_admin_password_secret_id` | ID de secret Secret Manager pour les identifiants du mot de passe administrateur ; vide lorsque `enable_admin_password = false`. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut de la surveillance et canaux. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `initialization_jobs` | Noms de tout job d'initialisation fourni par l'utilisateur (aucun par défaut). |
| `statefulset_name` | Nom du StatefulSet (lorsque `stateful_pvc_enabled = true`). |
| `cicd_enabled` / `cicd_configuration` | Statut et détails CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journaux d'audit et statut CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service
> dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration
> au moteur de socle [App_GKE](App_GKE.md), qui valide
> les valeurs *et les combinaisons* au moment du plan — un `StatefulSet` activé en même temps
> qu'un paramètre sans état, IAP sans identités autorisées, `quota_memory_*`
> indiqué sous forme d'entiers bruts, un `container_port`/
> `backup_retention_days` hors limites. `Netdata_GKE` protège en outre
> `min_instance_count <= max_instance_count` et IAP activé sans identifiants
> OAuth au moment du plan (voir `validation.tf`). Une configuration non valide fait échouer
> le **plan** avec une erreur claire et explicite avant qu'une quelconque ressource
> ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont
> plutôt qu'au moment du apply ou à l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `service_type` (défaut `LoadBalancer`) + `enable_admin_password` | Conserver la connexion active, ou définir `service_type = ClusterIP` et `enable_custom_domain = false` pour rester strictement interne | Critique | Sans la connexion, quiconque accède à l'adresse voit toutes les métriques des hôtes et des conteneurs. Le plan refuse une adresse publique sans cette protection, sauf si `enable_iap = true`. |
| `stateful_pvc_enabled` | `true` | Critique | La désactivation bascule sur GCS FUSE, ce qui corrompt les fichiers de métriques dbengine de Netdata — perte de données / boucle de plantage (crash-looping). |
| `max_instance_count` | `1` | Élevé | Le dbengine de Netdata est écrit par un processus unique sur une seule PVC ; un scaling au-delà de 1 risque de corrompre les fichiers ou de provoquer des conflits de verrouillage. |
| `stateful_pvc_storage_class` | `standard-rwo` (SSD) | Moyen | Consomme le quota régional strict de `SSD_TOTAL_GB` ; basculez sur `rad-hdd-rwo` (HDD) sur les projets aux quotas limités — le modèle d'écriture de Netdata ne nécessite pas les IOPS d'un SSD. |
| `enable_nfs` | `false` (laisser désactivé) | Moyen | NFS n'est pas le chemin pris en charge pour les propres fichiers de données de Netdata (`/var/cache/netdata`, `/var/lib/netdata`) ; ne l'activez que pour un montage partagé sans rapport situé sur un autre chemin. |
| `application_version` | `latest` (→ `v2.13.1` épinglé) | Moyen | Épingler une balise (tag) arbitraire qui n'existe pas en amont fait échouer l'étape de build/mise en miroir d'image de Cloud Build. |
| `memory_limit` | `1Gi` (à augmenter pour un grand nombre de collectes) | Moyen | Netdata conserve les métriques récentes en mémoire ; un dimensionnement insuffisant entraîne des redémarrages dus à une saturation de la mémoire (OOM) sous une forte charge de collecte. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Les entiers bruts sont traités comme des octets et bloquent toute planification de pod dans l'espace de noms. |
| `enable_custom_domain` (défaut `true`) avec un `application_domains` vide | Renseigner `application_domains` ou laisser les deux tels quels | Faible | `enable_custom_domain=true` seul n'a aucun effet tant qu'aucun domaine n'est listé — ce n'est pas un risque fonctionnel, mais cela peut prêter à confusion lors de l'audit de l'exposition. |
| `backup_retention_days` | `7` (à augmenter en production) | Moyen | Trop court pour la conservation requise par la conformité. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload
Identity, mise à l'échelle automatique (autoscaling), Ingress et certificats, CI/CD, Cloud Armor, IAP,
Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez
**[App_GKE](App_GKE.md)**. La configuration d'application spécifique à Netdata
partagée avec la variante Cloud Run est décrite dans
**[Netdata_Common](Netdata_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Netdata sur GKE Autopilot](../labs/Netdata_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Netdata sur Google Cloud Run](Netdata_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Netdata Common — Configuration d'application partagée](Netdata_Common.md) — la configuration partagée par les deux cibles de déploiement.
