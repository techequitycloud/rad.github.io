---
title: "AdGuard Home sur GKE Autopilot"
description: "Référence de configuration pour déployer AdGuard Home sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/AdGuardHome_GKE.md @ 2ea88681 sha256:fbff1c10e432 -->

# AdGuard Home sur GKE Autopilot {#adguard-home-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/AdGuardHome_GKE.png" alt="AdGuard Home sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

> ⚠️ **CRITIQUE — à lire avant le déploiement.** La principale valeur d'AdGuard
> Home est le blocage des publicités et des traqueurs à l'échelle du réseau
> via le DNS, ce qui nécessite que les clients l'interrogent sur le port DNS 53
> (TCP+UDP). **Ce module utilise le modèle de passerelle HTTP(S) standard de GKE,
> qui ne peut pas exposer le port brut 53.** (Un second L4 brut `Service
> type=LoadBalancer` pour le port 53 est
> en principe possible sur GKE — contrairement à Cloud Run, qui ne le permet
> sous aucune configuration —, mais il est explicitement **hors du périmètre**
> pour cette première version du module.) Ce module déploie **uniquement la
> console d'administration web** d'AdGuard Home (port 3000) pour la gestion des
> listes de filtres, des règles personnalisées et de la configuration des
> clients. **L'instance déployée n'est PAS accessible en tant que
> résolveur DNS public.** Consultez la
> [§6 Pièges de configuration et valeurs par défaut judicieuses](#6-configuration-pitfalls--sensible-defaults)
> pour l'explication complète.

AdGuard Home est un serveur DNS open-source sous licence GPL-3.0 qui bloque les
publicités et les traqueurs au niveau du DNS et inclut des fonctionnalités de
contrôle parental. C'est un binaire statique Go sans base de données externe —
toute la configuration réside dans un fichier YAML plat créé lors du premier
démarrage. Ce module déploie la console d'administration web d'AdGuard Home sur
**GKE Autopilot** au-dessus du socle [App_GKE](App_GKE.md), qui provisionne et gère
l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par AdGuard Home et sur
la manière de les explorer et de les exploiter depuis la console Google
Cloud et la ligne de commande. Pour les mécanismes communs à toutes les
applications GKE — Workload Identity, ingress, mise à l'échelle automatique,
CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls et cycle de
vie du déploiement —, reportez-vous au
[guide du module socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte AdGuard Home sur RAD et comment cela se compare {#what-adguard-home-costs-on-rad-and-how-that-compares}

**Le module GKE Autopilot d'AdGuard Home sur RAD coûte environ 40 $ par mois dans un projet qui vous appartient, sans frais de licence pour le logiciel lui-même.** RAD facture des frais de module uniques de 40 crédits (4 $ au prix de la recharge) dans un projet qui vous appartient, et de 36 crédits (10 % de moins) dans un projet géré par RAD. GKE convient à AdGuard Home qui doit rester actif en continu ou s'étendre sur plusieurs réplicas (pods) ; pour un coût minimal, le [module Cloud Run](AdGuardHome_CloudRun.md) exécute le même AdGuard Home pour environ 17 $ par mois. Les chiffres sont valables au 8 octobre 2026 ; les sources sont répertoriées à la fin de cette section.

Si vous n'en avez besoin qu'occasionnellement — préparation d'une certification, démo, besoin saisonnier —, un projet géré par RAD peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires, ce qui fait que ces 40 $ par mois ne coûtent pratiquement plus rien. Voir **Mettre en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

Vous payez pour trois éléments :

| | Dans un projet Google Cloud qui vous appartient | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une seule fois par déploiement | 40 crédits (4 $ au prix de la recharge) | 36 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civils UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients constituent l'exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, environ 40 $ par mois pour la configuration par défaut (tableau ci-dessous) | Facturé à l'heure en crédits ; RAD publie **70 crédits par jour**, soit environ 2 100 par mois (environ 210 $ au prix de la recharge ; estimé à partir des prix publics de Google, et incluant les frais de cluster) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console et un solde minimum acheté est maintenu en réserve |

**Pourquoi les deux colonnes diffèrent.** Le chiffre géré par RAD comprend les frais de gestion du cluster GKE (environ 73 $ par mois) et le socle partagé du projet. Dans votre propre projet, le niveau gratuit de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre du projet propre. Il est estimé à partir des prix publics de Google, car l'historique GKE géré par RAD est encore insuffisant pour le mesurer, de sorte que la confirmation du déploiement ne l'affiche pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres réplicas (pods).

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quels qu'ils soient : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins sur un abonnement mensuel.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Réplica (pod) GKE Autopilot, 1 vCPU / 0,5 Go | 34,29 $ |
| Cloud NAT et réseau | 5 $ |
| Cloud Storage (compléments, sauvegardes) | 1 $ |
| Frais de gestion du cluster GKE | 0 $ s'il s'agit de votre unique cluster Autopilot/zonal sur le compte de facturation, sinon environ 73 $ (partagé entre toutes les applications GKE du projet) |
| **Total** | **environ 40 $** |

### Comment cela se compare {#how-it-compares}

- Le plan Pro de NextDNS — requêtes et appareils illimités, résolvant réellement le DNS pour votre réseau, ce que le déploiement de ce module axé uniquement sur la console web ne fait pas — coûte **1,79 £/mois** (environ 2,30 $). Cela achète un service de résolution clé en main ; cela ne vous procure pas la console d'auto-hébergement des listes de filtres et des paramètres clients que ce module exécute.
- **RAD exécute le projet open-source lui-même, et non l'infrastructure hébergée d'un fournisseur.** Vous obtenez le même logiciel, sous votre propre infrastructure (ou celle de RAD), au lieu d'un abonnement par utilisateur ou par utilisation qui augmente indépendamment de votre consommation réelle.
- **Par rapport à un serveur auto-géré nu (bare):** Il s'agit d'une charge de travail plus légère qu'un VPS standard de 2 vCPU, de sorte que l'exécuter vous-même sur une catégorie moins chère et plus modeste qu'un CPX22 de Hetzner ou un Droplet 2 vCPU / 4 Go de DigitalOcean (tous deux à environ 24 $/mois) conviendrait, pour un coût sensiblement inférieur. RAD n'est pas moins cher que cela en termes financiers — la différence réside dans la base de données gérée, Secret Manager et la surveillance qui accompagnent le module au lieu de constituer votre propre travail.

### Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si AdGuard Home s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer l'entièreté du projet et le restaurer dans les 30 jours pour presque rien.** Cela convient beaucoup mieux à un usage occasionnel — préparation d'une certification, démo, besoin saisonnier — que de faire tourner AdGuard Home en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; par conséquent, la restauration ne peut pas être considérée comme une méthode fiable pour récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet. Google ne le supprime pas immédiatement : il conserve le projet, récupérable, pendant 30 jours, et comme la facturation est déjà dissociée, aucun frais n'est facturé pendant cette période d'attente. Contrairement à la suppression d'un seul module, cela ne détruit pas la base de données, une machine virtuelle ou la ressource de calcul une par une — l'ensemble du projet s'arrête simplement et rien n'est facturé entre-temps.
- **La restauration est une vérification, pas un recompilation.** Dans les 30 jours, seul le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande d'exécuter **Update** (Mettre à jour) sur chaque déploiement pour confirmer que tout est revenu. Étant donné que rien n'a été détruit individuellement, cette mise à jour retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification, et non d'une recompilation, et une mise à jour ne facture jamais à nouveau les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement —, et la restauration est admise comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours atteindre le seuil plancher du palier (100 crédits pour le palier bac à sable utilisé par la plupart pour l'étude et les démos conviennent). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Une lacune réelle : les sauvegardes ne survivent pas.** Tout ce qu'AdGuard Home écrit dans un bucket de sauvegarde à l'intérieur du projet ne doit pas être considéré comme acquis une fois que vous supprimez le projet, même si le projet lui-même est récupérable pendant 30 jours — ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module). Toute personne ayant personnalisé le déploiement et souhaitant conserver ce travail doit copier une sauvegarde en dehors (sur Google Drive ou dans un bucket externe au projet) avant la suppression. Pour une installation par défaut sans élément irremplaçable, cela n'a pas d'importance.

### Payer uniquement pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

C'est la solution de repli pour un projet qui vous appartient, ou une fois que la fenêtre de restauration de 30 jours ci-dessus est dépassée : **supprimer le déploiement et le déployer à nouveau lorsque vous en aurez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 40 crédits (4,00 $) dans votre propre projet, ou 36 crédits dans un projet géré par RAD, car RAD reconstruit les ressources à partir de zéro. La suppression permet d'économiser de l'argent dès lors qu'AdGuard Home resterait autrement inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son propre coût de fonctionnement — environ 3 jours ou plus dans votre propre projet (1,34 $/jour) ou 1 jour ou plus dans un projet géré par RAD (70 crédits/jour).
- **Le cluster GKE lui-même est une infrastructure partagée.** Si une autre application utilise le même cluster Autopilot, supprimer AdGuard Home seul ne permet d'économiser que son propre réplica (pod) ; les frais de gestion du cluster ne baissent que lorsque plus rien d'autre dans le projet n'en a besoin.
- **Conservez d'abord vos données.** Tout ce qu'AdGuard Home écrit dans un bucket de sauvegarde à l'intérieur du déploiement est supprimé avec lui — copiez la dernière sauvegarde à l'extérieur (sur Google Drive ou dans un bucket que vous conservez) avant la suppression si vous souhaitez la garder.
- **RAD ne recrée pas un déploiement supprimé pour vous.** Vous saisissez à nouveau les paramètres lors du redéploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient AdGuard Home dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour son propre compte. Tout est supprimé à la fin de la session et les crédits inutilisés sont restitués au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute AdGuard Home pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille s'épuise, la facturation s'interrompt et les données sont conservées, de sorte que personne ne reçoit de frais imprévus. À la fin, le partenaire remet le projet et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, dont le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou mobile money.

**Sources (8 octobre 2026) :** Prix publics de Google Cloud provenant de l'API Cloud Billing Catalog ; frais de RAD et estimation des crédits quotidiens sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restauration ; [Tarification de NextDNS](https://nextdns.io/pricing). Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

AdGuard Home s'exécute sous la forme d'un unique réplica (pod) de binaire statique Go sur GKE Autopilot. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Unique réplica (pod) de binaire Go, 1 vCPU / 512 Mo par défaut, type de charge de travail `Deployment` |
| Base de données | Aucune | AdGuard Home n'a pas de base de données externe — la configuration est un fichier YAML plat |
| Stockage d'objets | Cloud Storage (×2, pilote CSI GCS Fuse) | Bucket `conf` (configuration) et bucket `work` (journal des requêtes/statistiques), tous deux montés en tant que volumes de système de fichiers |
| Secrets | Secret Manager | Un secret généré : le mot de passe de l'administrateur `admin` (sortie `admin_password_secret`) |
| Ingress | Cloud Load Balancing | Service LoadBalancer externe par défaut ; domaine personnalisé facultatif + certificat géré (pour la console web — voir la remarque CRITIQUE ci-dessus) |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Ce déploiement est une console de gestion de configuration, pas un résolveur DNS.** Le modèle de passerelle HTTP(S) standard de GKE utilisé ici ne peut pas exposer le DNS brut (port 53 TCP/UDP). Ne pointez pas de véritables clients DNS vers l'adresse IP ou le nom d'hôte de ce déploiement.
- **Pas de base de données externe.** `database_type = "NONE"` et ne doit pas être modifié.
- **Deux volumes GCS Fuse sont pré-câblés et provisionnés automatiquement** —
  `conf` sur `/opt/adguardhome/conf` et `work` sur `/opt/adguardhome/work` —, de sorte que la configuration et le journal des requêtes/statistiques persistent lors des redémarrages de réplicas (pods). Vous n'avez pas besoin de configurer `gcs_volumes` vous-même, et aucun StatefulSet/PVC de bloc n'est requis (`workload_type = "Deployment"`).
- **`container_port = 3000`** — le module définit le port web d'AdGuard Home sur 3000 au premier démarrage et le stocke dans `AdGuardHome.yaml`. Conservez le port web dans ce fichier à 3000, faute de quoi la sonde de santé de la plateforme et l'URL publique cesseront de correspondre au port sur lequel le réplica (pod) écoute réellement.
- **`service_type = "LoadBalancer"` par défaut.** La console d'administration est une interface utilisateur, elle est donc accessible publiquement comme toute autre application web de ce catalogue — contrairement à un outil d'administration de base de données interne.
- **L'administrateur est créé pour vous.** Le module génère un mot de passe et le stocke dans Secret Manager (sortie `admin_password_secret`). Un nouveau site est configuré avant de pouvoir être atteint, de sorte que personne ne voit d'assistant de configuration. Connectez-vous en tant que `admin` avec le mot de passe généré.

---

## 2. Services Google Cloud & Comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres identifiants sont indiqués dans les [Sorties du déploiement](#5-outputs).

### A. GKE Autopilot — la console d'administration web d'AdGuard Home {#a-gke-autopilot--the-adguard-home-web-admin-console}

AdGuard Home s'exécute en tant que `Deployment` à réplica unique sur Autopilot.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail AdGuard Home pour afficher les réplicas (pods), les révisions et les événements. Kubernetes Engine → Services & Ingress affiche l'adresse IP externe.
- **Ligne de commande (CLI) :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail (Deployment ou StatefulSet) sont gérés.

### B. Cloud Storage (GCS Fuse) — configuration et journal des requêtes/statistiques {#b-cloud-storage-gcs-fuse--config-and-query-logstats}

AdGuard Home stocke l'intégralité de sa configuration dans un fichier YAML plat (`AdGuardHome.yaml`) et sa base de données de journal des requêtes/statistiques dans un répertoire distinct. Tous deux s'appuient sur des buckets Cloud Storage dédiés montés via le pilote CSI GCS Fuse — `conf` et `work` — provisionnés automatiquement.

- **Console :** Cloud Storage → Buckets.
- **Ligne de commande (CLI) :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~adguardhome"
  gcloud storage ls gs://<conf-bucket>/           # bucket names are in the Outputs
  gcloud storage cat gs://<conf-bucket>/AdGuardHome.yaml   # inspect the live config
  ```

Consultez [App_GKE](App_GKE.md) pour les options CMEK et les détails des points de montage CSI GCS Fuse.

### C. Réseau & Ingress {#c-networking--ingress}

Par défaut, la charge de travail est exposée par le biais d'une adresse IP Cloud Load Balancing externe. **Il s'agit uniquement de l'URL de la console d'administration web — ce n'est pas l'adresse d'un serveur DNS.** Un domaine personnalisé avec un certificat géré par Google peut être activé, et une adresse IP statique peut être réservée pour que l'adresse survive aux redéploiements.

- **Console :** Network services (Services réseau) → Load balancing (Équilibrage de charge) ; VPC network (Réseau VPC) → IP addresses (Adresses IP).
- **Ligne de commande (CLI) :**
  ```bash
  kubectl get svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails des adresses IP statiques.

### D. Cloud Logging et Monitoring {#d-cloud-logging--monitoring}

La sortie standard et la sortie d'erreur (stdout/stderr) du réplica (pod) affluent vers Cloud Logging ; les métriques GKE affluent vers Cloud Monitoring. Des tests de disponibilité et des politiques d'alerte facultatifs sont disponibles.

- **Console :** Logging → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards (Tableaux de bord) / Alerting (Alertes).
- **Ligne de commande (CLI) :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

Le point d'entrée consigne une bannière de rappel de portée DNS à chaque démarrage — visible dans les premières lignes du journal d'un nouveau réplica (pod).

---

## 3. Comportement de l'application AdGuard Home {#3-adguard-home-application-behaviour}

- **Pas d'amorçage de base de données.** AdGuard Home n'a pas de base de données externe, il n'y a donc pas de valeur par défaut `initialization_jobs` — la liste est disponible uniquement pour les jobs personnalisés fournis par l'opérateur.
- **Premier démarrage.** Lorsqu'un nouveau site démarre pour la première fois (avant que `AdGuardHome.yaml` n'existe), le script de démarrage achève la configuration d'AdGuard Home sur l'adresse interne du conteneur, avant que le site ne puisse être atteint : nom d'administrateur `admin`, mot de passe généré, port web 3000, port DNS 53. Un site qui possède déjà un `AdGuardHome.yaml` n'est jamais modifié. Si le dossier de configuration ne peut pas être lu ou si le site est nouveau et qu'aucun mot de passe n'est disponible, le site ne démarre pas.
- **Connexion.** Connectez-vous en tant que `admin`. Lisez le mot de passe généré depuis Secret Manager :

  ```bash
  SECRET=$(gcloud secrets list --project "$PROJECT" \
    --filter="name~adguardhome-admin-password" --format="value(name.basename())")
  gcloud secrets versions access latest --secret="$SECRET" --project "$PROJECT"
  ```
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent `/` — il n'y a pas de point de terminaison de santé dédié ; la racine renvoie `200` à la fois avant et après la configuration initiale.
- **La résolution DNS n'est pas accessible.** L'écouteur DNS interne du réplica (pod) peut démarrer, mais rien en dehors du réplica (pod)/Service ne peut atteindre le port 53 via la passerelle HTTP(S) standard de GKE. Seule la console d'administration web est accessible.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour AdGuard Home sont répertoriés ; toutes les autres entrées sont héritées d'[App_GKE](App_GKE.md) avec son comportement et ses valeurs par défaut standards.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `adguardhome` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Balise de suivi de déploiement. Correspond à l'ARG de build spécifique à l'application `ADGUARDHOME_VERSION` dans le Dockerfile (et non au paramètre générique `APP_VERSION`). `latest` compile la version v1.0.3 ; les paramètres de la version 0.107 sont conservés. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `min_instance_count` | `1` | Nombre minimal de réplicas. |
| `max_instance_count` | `1` | Nombre maximal de réplicas. |
| `container_port` | `3000` | Le port de la console d'administration web, défini au premier démarrage. **Pas le port DNS 53.** |
| `container_resources` | `{cpu_limit="1000m", memory_limit="512Mi"}` | Limites de ressources du réplica (pod). |
| `enable_cloudsql_volume` | `false` | Non utilisé — pas de base de données. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Accessible publiquement par défaut — une interface utilisateur, et non un outil de base de données interne. |
| `workload_type` | `Deployment` | Aucun StatefulSet nécessaire ; la persistance est assurée par GCS Fuse. |

### Groupe 10 — IAP et VPC-SC {#group-10--iap--vpc-sc}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Recommandé d'activer — place l'authentification d'identité Google en amont de la console de politique de filtrage DNS. |

> Une personne autorisée à accéder à une application avec IAP passe également la connexion Google des autres applications avec IAP dans le même projet :
> n'en utilisez qu'une par projet, ou les mêmes personnes pour toutes. Pour en savoir plus, consultez [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Groupe 11 — Domaine personnalisé et réseau {#group-11--custom-domain--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `reserve_static_ip` | `true` | Adresse IP externe stable lors des redéploiements. |
| `enable_custom_domain` | (valeur par défaut du socle) | Provisionner l'Ingress pour les noms d'hôtes personnalisés + le certificat géré. |

### Groupe 14 — Cloud Storage {#group-14--cloud-storage}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Crée les buckets toujours provisionnés `conf`/`work` ainsi que ceux de `storage_buckets`. |
| `gcs_volumes` | `[]` | Laisser vide pour utiliser les points de montage `conf`/`work` propres au module. |

### Groupe 16 — Configuration de la base de données {#group-16--database-configuration}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Fixe — ne doit pas être modifié. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe_config` / `health_check_config` | HTTP `/` | Aucun point de terminaison de santé dédié. `/` répond par une redirection, ce que Kubernetes accepte. L'équilibreur de charge n'accepte qu'un code `200`, il vérifie donc le port. |
| `uptime_check_config` | désactivé | Test de disponibilité Cloud Monitoring facultatif. |

### Groupe 11 — Jobs et tâches planifiées {#group-11--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Aucun job par défaut — AdGuard Home ne nécessite pas d'amorçage de base de données. |

### Groupe 22 — Contrôles de service VPC et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |

### Groupe 7 — StatefulSet {#group-7--statefulset}

Non utilisé par défaut — la persistance s'effectue via des volumes GCS Fuse, et non via un PVC de bloc. `stateful_pvc_enabled` a pour valeur par défaut `null` (désactivé).

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du Service Kubernetes. |
| `namespace` | Espace de noms dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | Adresse ClusterIP interne au cluster. |
| `service_external_ip` | Adresse IP externe LoadBalancer (lorsqu'une adresse IP statique est réservée). |
| `service_url` | URL pour accéder à la console d'administration d'AdGuard Home (**pas** une adresse de résolveur DNS). |
| `storage_buckets` | Buckets Cloud Storage créés (`conf`, `work`). |
| `admin_password_secret` | Secret Secret Manager qui contient le mot de passe généré de l'administrateur `admin`. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | État de la surveillance et canaux. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `kubernetes_ready` | Indique si le cluster/la charge de travail est prêt. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État VPC-SC. |

---

## 6. Pièges de configuration & Valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment de la planification.** Ce module transmet sa configuration par l'intermédiaire du moteur du socle [App_GKE](App_GKE.md), qui valide les valeurs et les combinaisons au moment de la planification (plan). Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| Attendre une résolution DNS réelle de ce déploiement | Ne pas y compter | **Critique** | Le modèle de passerelle HTTP(S) standard de GKE utilisé par ce module ne peut pas exposer le port brut 53 TCP/UDP — les clients pointés vers l'adresse IP/le nom d'hôte de ce déploiement pour le DNS n'obtiendront aucune réponse. Un second L4 brut `Service type=LoadBalancer` pour le port 53 est en principe possible sur GKE (contrairement à Cloud Run), mais il est explicitement hors du périmètre pour cette première version du module. |
| `container_port` modifié, ou le port web modifié dans `AdGuardHome.yaml` | Conserver les deux à `3000` | Critique | Le port de l'interface utilisateur web d'exécution d'AdGuard Home provient de `AdGuardHome.yaml` (défini sur 3000 au premier démarrage) — s'il diverge de `container_port`, la sonde de santé de la plateforme et l'URL publique cessent de correspondre au port sur lequel le réplica (pod) écoute réellement, et le réplica (pod) ne devient jamais Prêt (Ready) après le premier redémarrage. |
| `database_type` | `NONE` (ne pas modifier) | Critique | AdGuard Home n'a aucune intégration de base de données ; définir un véritable moteur ici n'a aucun effet mais signale une incompréhension du module. |
| `gcs_volumes` | Laisser vide (valeur par défaut du module) | Critique | Le remplacer sans monter également `conf`/`work` entraîne la perte de la configuration et de l'historique des requêtes d'AdGuard Home à chaque redémarrage de réplica (pod). |
| Console d'administration laissée sans IAP | Activer `enable_iap` | Élevé | La console d'administration contrôle la politique de filtrage DNS ; une console ouverte et non authentifiée permet à toute personne disposant de l'adresse IP LoadBalancer de reconfigurer le filtrage ou de lire les journaux de requêtes. |
| `workload_type` modifié en `StatefulSet` | Conserver `Deployment` (valeur par défaut du module) | Moyen | Non nécessaire — la persistance s'effectue via GCS Fuse, et non via un PVC de bloc ; un StatefulSet ajoute de la complexité sans aucun avantage ici. |
| `memory_limit` en dessous de `512Mi` | Conserver à `512Mi` | Moyen | Une mémoire sous-dimensionnée risque de provoquer des arrêts sur OOM (OOM kills) sous l'effet de l'empaquetage des réplicas (bin-packing) d'Autopilot. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration de l'application spécifique à AdGuard Home partagée avec la variante Cloud Run est décrite dans **[AdGuardHome_Common](AdGuardHome_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : AdGuardHome sur GKE Autopilot](../labs/AdGuardHome_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase.
- [AdGuard Home sur Google Cloud Run](AdGuardHome_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [AdGuardHome Common — Configuration d'application partagée](AdGuardHome_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Headscale sur GKE Autopilot](Headscale_GKE.md), [TechnitiumDNS sur GKE Autopilot](TechnitiumDNS_GKE.md), [Gatus sur GKE Autopilot](Gatus_GKE.md) dans la solution **Réseau Zero-trust et DNS**.
