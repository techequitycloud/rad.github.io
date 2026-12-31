---
title: "Flarum sur GKE Autopilot"
description: "Référence de configuration pour le déploiement de Flarum sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Flarum_GKE.md @ 2ea88681 sha256:91ef1aa2d462 -->

# Flarum sur GKE Autopilot {#flarum-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Flarum_GKE.png" alt="Flarum sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Flarum est une plateforme de forum et de discussion gratuite et open-source — une alternative moderne et extensible aux logiciels de tableaux d'affichage traditionnels, construite sur PHP avec un frontal JavaScript/Mithril et une API REST. Ce module déploie Flarum sur **GKE Autopilot** au-dessus du socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Flarum et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, Ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, consultez le [guide du module socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Flarum sur RAD et comment cela se compare {#what-flarum-costs-on-rad-and-how-that-compares}

**Dans un projet Google Cloud dont vous êtes propriétaire, Flarum sur le module GKE Autopilot de RAD coûte environ 143 $ par mois, plus 11 $ une fois par déploiement, sans licence par utilisateur.** Pour un coût minimal, le [module Cloud Run](Flarum_CloudRun.md) exécute le même Flarum pour environ 84 $ par mois. Flarum est une plateforme de discussion et de forum communautaire gratuite et open-source avec des discussions en fil, des étiquettes et un système d'extensions. Les chiffres sont valables au 8 octobre 2026 ; les sources sont répertoriées à la fin de cette section.

Si cette application s'exécute dans un projet géré par RAD pour vous, il peut être supprimé et restauré dans les 30 jours sans frais supplémentaires au lieu de tourner en permanence — un déploiement à usage occasionnel ne coûte donc que quelques dollars par mois, au lieu des 387 $ par mois nécessaires pour le maintenir actif en continu. Voir **Mettre en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 110 crédits (11 $ au prix de la recharge) | 99 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civils UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients constituent l'exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **143 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Facturé à l'heure en crédits ; RAD publie **129 crédits par jour**, soit environ 3 870 par mois (environ 387 $ au prix de la recharge ; estimé à partir des prix publics de Google, et incluant les frais de cluster) |
| Propriété | Vous êtes propriétaire du projet et de sa facturation ; RAD le déploie et le met à jour | RAD est propriétaire du projet avec des garde-fous, des quotas et des alertes de budget ; vous obtenez l'accès à la console, et un solde minimum acheté est maintenu en réserve |

**Pourquoi les deux chiffres diffèrent.** Le montant géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ par mois) et le socle partagé du projet. Dans votre propre projet, le niveau gratuit de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre pour un projet propre. Il est estimé à partir des prix publics de Google, car l'historique GKE géré par RAD est encore insuffisant pour le mesurer ; la confirmation du déploiement ne l'affiche donc pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exempt des frais de module, quel que soit leur montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins sur un abonnement mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 2 vCPU / 2 Go, en fonctionnement permanent | 72 $ |
| Cloud SQL pour MySQL, 1 vCPU / 3,75 Go, zonal, SSD de 10 Go | 51 $ |
| Serveur de fichiers NFS/cache : une petite VM | 13 $ |
| Passerelle Cloud NAT et adresse IP | 5 $ |
| Cloud Storage pour les sauvegardes | 1 $ |
| **Total** | **environ 143 $** |

Le niveau gratuit de GKE couvre les frais de gestion d'un cluster Autopilot ou zonal par compte de facturation, le total ci-dessus suppose donc qu'il s'agit de ce cluster ; sinon, ajoutez environ 73 $ par mois.

### Comment cela se compare {#how-it-compares}

Nous n'avons pas trouvé de formule gérée/SaaS commerciale spécifique pour Flarum lui-même au 8 octobre 2026, la comparaison honnête consiste donc à l'exécuter vous-même :

| Option | Par mois | Qui l'exécute |
|---|---|---|
| Hetzner CPX22 (2 vCPU/4Go) | ~24 $ | Vous : OS, mises à jour, sauvegardes, correctifs de sécurité |
| DigitalOcean Droplet 2 vCPU/4Go | 24 $ | Vous : OS, mises à jour, sauvegardes, correctifs de sécurité |
| GCP Compute Engine e2-standard-2 (2 vCPU/8Go) | ~49 $ | Vous : OS, mises à jour, sauvegardes, correctifs de sécurité |
| **RAD, GKE Autopilot, votre propre projet** | **143 $**, plus 11 $ une fois | L'automatisation de RAD, dans votre projet |
| RAD, Cloud Run | environ 84 $ ; consultez le [guide Cloud Run](Flarum_CloudRun.md) | RAD |

- **RAD n'est généralement pas moins cher en espèces qu'un VPS nu — la différence réside dans ce qui est géré pour vous.** Le prix d'un VPS n'inclut pas le temps propre de l'administrateur pour les sauvegardes, les correctifs de sécurité et les mises à niveau du système d'exploitation ; Cloud SQL géré par RAD (où cette application utilise une base de données), Secret Manager et la surveillance prennent cela en charge à la place.
- **Flarum est une plateforme de discussion et de forum communautaire gratuite et open-source avec des discussions en fil, des étiquettes et un système d'extensions.** Cela détermine quelle colonne importe : un fonctionnement prévisible et sans intervention vaut plus pour la plupart des équipes exécutant ce type d'outil que d'économiser quelques dollars sur la facture mensuelle.

### Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Flarum s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une option allant au-delà de la réduction d'échelle : **supprimer l'ensemble du projet et le restaurer dans les 30 jours pour un coût quasi nul.** Cela convient beaucoup mieux à un déploiement dont vous n'avez besoin qu'occasionnellement — préparation d'une certification, démonstration, besoin saisonnier — que de le faire tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; on ne peut donc pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir pris des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si la restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne le supprime pas immédiatement : il le conserve, récupérable, pendant 30 jours, et comme la facture est déjà dissociée, rien n'est facturé pendant cette attente. Contrairement à la suppression d'un seul module, cela ne démonte pas Cloud SQL, la machine virtuelle ou GKE Autopilot un par un — tout le projet, et tout ce qu'il contient, s'arrête tout simplement.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Étant donné que rien n'a été détruit individuellement, cette mise à jour trouve les mêmes ressources déjà présentes — c'est une vérification, pas un rebuild, et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ainsi, un mois d'utilisation occasionnelle peut coûter quelques dollars, au lieu des 387 $ par mois nécessaires pour le maintenir en fonctionnement.** Déployez Flarum, utilisez-le pour une session, supprimez le projet. Restaurez-le la prochaine fois que vous le souhaitez, confirmez avec Update et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que pour les frais de module une seule fois et pour les heures où il a réellement été en ligne.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet apporté par vos soins pour lequel RAD gère uniquement la facturation), et vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement. La restauration est admise comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours respecter le plancher du palier (100 crédits pour le palier bac à sable utilisé par la plupart des sessions d'étude/démo conviennent). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Une lacune réelle : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique de Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même est récupérable pendant 30 jours. Si vous avez personnalisé ce déploiement et que vous souhaitez conserver ce travail, copiez une sauvegarde à l'extérieur (sur Google Drive ou dans un bucket hors du projet) avant la suppression. Pour une installation par défaut sans élément irremplaçable, cela n'a pas d'importance.

### Ne payer que pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

GKE conserve au moins un pod en cours d'exécution, de sorte que Flarum ne réduit jamais automatiquement sa taille à zéro tout seul. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la période de 30 jours écoulée, la solution pour arrêter de payer consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéployement.** Les frais de module à nouveau (les builds sont inclus) : 110 crédits (11,00 $). La suppression permet d'économiser de l'argent si Flarum devait autrement rester inutilisé pendant environ 3 jours ou plus dans votre propre projet (environ 4,75 $ par jour), ou environ 1 jour ou plus dans un projet géré par RAD (129 crédits par jour).
- **Tout supprimer de ce que Flarum utilise.** La majeure partie du coût de fonctionnement est généralement constituée de la base de données et de toute machine virtuelle de fichiers/cache partagée. Celles-ci ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, de sorte que la suppression de cette application alors qu'une autre partage le projet n'économise que la partie de calcul propre à cette application.
- **Conserver les données en premier.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde à l'extérieur avant la suppression si vous souhaitez la conserver.
- **Notez vos paramètres.** RAD ne recrée pas un déploiement supprimé pour vous ; vous saisissez à nouveau les paramètres lors du déploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient Flarum dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans le cadre d'un quota fixé par le formateur. Alternativement, le formateur crée un environnement partagé pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille s'épuise, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de frais imprévus. À la fin, le partenaire remet le projet et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou mobile money.

**Sources (8 octobre 2026) :** Prix publics de Google Cloud provenant de l'API Cloud Billing Catalog ; tarifs propres de RAD et estimation des crédits quotidiens sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour le mécanisme de mise en pause/restauration. Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Flarum s'exécute sous la forme d'un workload unique nginx + php-fpm construit à partir de l'image de la communauté `mondedie/flarum`. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Pod nginx/php-fpm sur le port 8888, 1 vCPU / 2 Go par défaut |
| Base de données | Cloud SQL pour MySQL 8.0 | Obligatoire — le moteur est fixé à `MYSQL_8_0` |
| Persistance des fichiers | Cloud Filestore (NFS) | Les avatars et pièces jointes téléchargés par les utilisateurs persistent sous `/flarum/app/public/assets`, partagés entre les pods |
| Stockage d'objets | Cloud Storage | Un bucket `flarum-assets` est provisionné automatiquement (non monté par défaut — voir ci-dessous) |
| Secrets | Secret Manager | `FLARUM_ADMIN_PASS` généré automatiquement ; mot de passe de base de données géré séparément |
| Ingress | Cloud Load Balancing | LoadBalancer externe avec une adresse IP statique réservée ; domaine personnalisé optionnel + certificat géré |

**Valeurs par défaut judicieuses à connaître dès le départ :**

- **MySQL 8.0 est obligatoire.** `Flarum_Common` intègre en dur `database_type =
  "MYSQL_8_0"` dans sa configuration de sortie ; la variable `database_type` de cette variante ne prend effet que si elle est explicitement modifiée par rapport à sa valeur par défaut `null`.
- **Cloud SQL est atteint via le proxy d'authentification (Auth Proxy) en boucle locale (loopback).** `Flarum_Common` remplace explicitement `DB_HOST = "127.0.0.1"` car le propre installateur de l'image mondedie/flarum lit directement `DB_HOST` ; un sidecar cloud-sql-proxy (`enable_cloudsql_volume = true`) écoute sur `127.0.0.1:3306`.
- **Réplica unique par défaut.** `min_instance_count = 1`, `max_instance_count = 1`. Le workload utilise NFS comme stockage (`enable_nfs = true`), de sorte que, conformément au comportement partagé du socle, un redéploiement utilise la stratégie de déploiement `Recreate` plutôt que `RollingUpdate` — n'augmentez pas `max_instance_count` sans vérifier le comportement de Flarum sous plusieurs pods simultanés partageant le même volume d'actifs NFS et la même base de données.
- **NFS est activé par défaut** (`enable_nfs = true`, monté sur `/flarum/app/public/assets`) afin que les avatars et pièces jointes des utilisateurs persistent et soient partagés entre les pods.
- **Sauvegardez le dossier partagé en même temps que la base de données.** Si le dossier est perdu, le forum redémarre avec tout ce qui se trouve dans la base de données, mais les fichiers téléchargés ont disparu.
- **Un bucket GCS `flarum-assets` est créé mais n'est monté nulle part par défaut.** `Flarum_Common` provisionne un bucket Cloud Storage (sortie `storage_buckets`, suffixe `flarum-assets`), mais aucune entrée par défaut de `gcs_volumes` n'y fait référence — il reste inutilisé à moins que vous n'en ajoutiez une explicitement. C'est NFS, et non GCS Fuse, qui prend réellement en charge le répertoire des actifs par défaut.
- **L'affinité de session est `ClientIP`** afin que les requêtes d'un client atteignent le même pod.
- **Installation automatique au premier démarrage (aucun job de migration séparé).** Le point d'entrée s6-overlay propre à l'image de base exécute l'installateur de Flarum au premier démarrage du conteneur, en lisant `DB_HOST`/`DB_PORT`/`DB_NAME`/`DB_USER`/`DB_PASS`/`DB_PREF`, `FORUM_URL` et les variables `FLARUM_ADMIN_*`. Il n'y a pas de job de migration séparé — le Dockerfile est un wrapper fin et non modifié par-dessus `mondedie/flarum` (uniquement `EXPOSE 8888` et un tag de base sélectionné par argument de build).
- **`FLARUM_ADMIN_PASS` est généré automatiquement** et stocké dans Secret Manager. Le nom d'utilisateur et l'e-mail de l'administrateur sont **fixés par les valeurs par défaut de `Flarum_Common`** (`admin` / `admin@example.com`) — ils ne sont pas exposés en tant que variables de module d'application sur cette variante, récupérez donc le mot de passe généré avant la première connexion plutôt que d'espérer configurer le nom d'utilisateur/l'e-mail.
- **`FORUM_URL` est défini au démarrage du conteneur.** Le script de démarrage le récupère à partir de l'adresse que la plateforme attribue au service. Définissez `FORUM_URL` dans `environment_variables` lorsque le forum dispose de son propre domaine ; votre valeur l'emporte toujours.

> Un site installé pour la première fois avant la version 13.8 conserve l'administrateur avec lequel il a été créé. Sauf si vous aviez saisi une autre adresse, il s'agit de `admin@techequity.cloud`.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — le workload Flarum {#a-gke-autopilot--the-flarum-workload}

Le pod de Flarum est planifié sur Autopilot, qui facture le processeur et la mémoire que le pod demande réellement. Le workload étant adossé à NFS, les mises à jour utilisent la stratégie `Recreate` (une mise à jour propagée exécuterait simultanément deux pods sur le même volume d'actifs NFS et la même base de données partagée).

- **Console :** Kubernetes Engine → Workloads → sélectionnez le workload Flarum pour les pods, révisions et événements. Kubernetes Engine → Services & Ingress affiche l'adresse IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" -l app=<application-name>
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de workload (Deployment vs StatefulSet) sont gérés.

### B. Cloud SQL pour MySQL 8.0 {#b-cloud-sql-for-mysql-80}

Flarum stocke toutes les données du forum (discussions, publications, utilisateurs, étiquettes) dans une instance Cloud SQL pour MySQL 8.0 gérée, avec des tables préfixées par `flarum_`. Les pods l'atteignent via le sidecar **Cloud SQL Auth Proxy** sur `127.0.0.1:3306` ; aucune adresse IP publique n'est exposée. Lors du premier déploiement, le job `db-init` crée la base de données de l'application, l'utilisateur et les privilèges ; l'installateur de Flarum crée ensuite le schéma au premier démarrage du pod.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les drapeaux (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret de Secret Manager contenant le mot de passe se trouvent tous dans les [Sorties](#5-outputs). Consultez [App_GKE](App_GKE.md) pour le modèle de connexion, les sauvegardes automatisées et la rotation des mots de passe.

### C. Cloud Storage et persistance des fichiers {#c-cloud-storage--file-persistence}

Un bucket **Cloud Storage** (suffixe `flarum-assets`) est provisionné automatiquement et le compte de service du workload se voit accorder l'accès, mais il n'est pas monté dans le pod par défaut — ajoutez une entrée à `gcs_volumes` si vous souhaitez l'utiliser. Par ailleurs, les avatars et pièces jointes téléchargés par les utilisateurs de Flarum résident sur **NFS (Cloud Filestore)** à l'adresse `/flarum/app/public/assets`, partagée entre les pods.

- **Console :** Cloud Storage → Buckets ; Filestore → Instances.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~flarum-assets"
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  kubectl get pvc -n "$NAMESPACE"
  ```

Consultez [App_GKE](App_GKE.md) pour les options CMEK et les montages GCS Fuse.

### D. Secret Manager {#d-secret-manager}

Un secret Flarum est généré automatiquement et stocké dans Secret Manager : `FLARUM_ADMIN_PASS` (le mot de passe administrateur de première exécution, ≥ 8 caractères). Le nom d'utilisateur et l'e-mail de l'administrateur sont fixés à `admin` / `admin@example.com` et ne sont pas stockés en tant que secrets. Le mot de passe de la base de données est géré séparément par le socle. Sur GKE, les secrets sont projetés dans les pods via le pilote CSI Secret Store.

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~flarum"
  gcloud secrets versions access latest --secret=<admin-password-secret-name> --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour l'intégration et la rotation CSI de Secret Store.

### E. Réseau et Ingress {#e-networking--ingress}

Par défaut, le workload est exposé via une adresse IP Cloud Load Balancing externe (`service_type = LoadBalancer`, `reserve_static_ip = true` afin que l'adresse survive aux redéploiements). Un domaine personnalisé avec un certificat géré par Google peut être activé (`enable_custom_domain = true` par défaut, sans domaine configuré tant que vous n'en ajoutez pas un).

- **Console :** Network services → Load balancing ; VPC network → IP addresses.
- **CLI :**
  ```bash
  kubectl get svc,gateway -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails des adresses IP statiques.

### F. Cloud Logging et surveillance {#f-cloud-logging--monitoring}

La sortie standard et les erreurs standard (stdout/stderr) des pods affluent vers Cloud Logging ; les métriques de GKE et Cloud SQL affluent vers Cloud Monitoring. Des tests de disponibilité et des règles d'alerte facultatifs sont disponibles.

- **Console :** Logging → Logs Explorer ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Flarum {#3-flarum-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Le job `db-init` exécute `db-init.sh` en utilisant `mysql:8.0-debian`. Il se connecte à Cloud SQL (en privilégiant le socket Unix sous `/cloudsql` fourni par le sidecar Auth Proxy, en interrogeant l'apparition du socket jusqu'à 30 s, et en se repliant sur TCP contre `DB_IP`/`DB_HOST` sinon), crée de manière idempotente la base de données de l'application (`CREATE
  DATABASE IF NOT EXISTS`) et l'utilisateur (`CREATE USER IF NOT EXISTS` suivi d'un `ALTER USER ... IDENTIFIED BY` inconditionnel afin que le mot de passe reste toujours synchronisé) ainsi que les privilèges (`GRANT ALL PRIVILEGES ON <db>.* TO <user>@'%'`), vérifie que l'utilisateur de l'application peut se connecter, puis arrête proprement le sidecar proxy via `/quitquitquit`. Le job peut être réexécuté sans risque (`execute_on_apply = true`, `max_retries = 3`).
- **Installation automatique au premier démarrage (aucun job de migration séparé).** Le point d'entrée s6-overlay propre à l'image `mondedie/flarum` exécute l'installateur de Flarum au premier démarrage du pod, créant le schéma dans la base de données vide. Le Dockerfile personnalisé est un wrapper fin et non modifié par-dessus l'image de base — il ne surcharge ni `ENTRYPOINT` ni n'ajoute d'étape de migration.
- **Compte administrateur.** L'installateur crée un administrateur de première exécution dont le nom d'utilisateur est `admin` et l'e-mail est `admin@example.com` (valeurs par défaut fixes `Flarum_Common`, non exposées en tant que variables de module) et dont le mot de passe est le secret généré `FLARUM_ADMIN_PASS`. Récupérez-le avant la première connexion.
- **Routage des variables d'environnement de la base de données.** L'appel au socle par `Flarum_GKE` via `main.tf` définit `db_user_env_var_name = "DB_USER"`, `db_password_env_var_name =
  "DB_PASS"` et `db_name_env_var_name = "DB_NAME"` — les noms de variables exacts attendus par l'installateur mondedie/flarum — de sorte qu'aucun point d'entrée d'alias n'est nécessaire. `Flarum_Common` définit en outre `DB_PORT = "3306"` et `DB_PREF = "flarum_"` directement dans `environment_variables`, et remplace `DB_HOST = "127.0.0.1"` pour le sidecar Auth Proxy.
- **Les déploiements adossés à NFS utilisent `Recreate`.** Les mises à jour mettent fin à l'ancien pod avant de démarrer le nouveau, évitant ainsi que deux pods ne se bloquent mutuellement sur le volume d'actifs NFS partagé et les verrous de la base de données.
- **`FORUM_URL`.** En l'absence d'une valeur propre, le script de démarrage utilise l'adresse du service. Si vous utilisez votre propre domaine, définissez `FORUM_URL = "https://forum.example.com"` dans `environment_variables`.
- **Chemins de santé.** La sonde `startup_probe` spécifique à l'application utilise par défaut une vérification **TCP** sur le port du conteneur (8888) avec une période de grâce généreuse `failure_threshold = 20` à `period_seconds = 15` (cinq minutes de grâce) pour s'adapter à l'installateur du premier démarrage. La sonde `liveness_probe` spécifique à l'application utilise par défaut **HTTP** `GET /` avec un délai `initial_delay_seconds
  = 300` (cinq minutes) avant la première vérification — là encore pour éviter d'interrompre le pod en cours d'installation.
- **Redis (facultatif).** `enable_redis` a pour valeur par défaut `false`. Lorsqu'il est activé sans `redis_host` explicite, la validation au moment du plan nécessite `enable_nfs = true` (le serveur NFS partagé héberge également Redis, et le socle injecte son adresse IP sous forme de `REDIS_HOST`) — sinon, l'apply échoue avec une erreur claire plutôt que de déployer un forum qui ne peut pas atteindre Redis.
- **Inspecter le job d'initialisation et la configuration en cours d'exécution :**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<db-init-job-name>
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep -E '^(DB_|FORUM_URL|FLARUM_ADMIN)'
  ```

### Ajouter une extension {#add-an-extension}

Les extensions de Flarum sont ajoutées à l'intérieur du pod en cours d'exécution. Le module conserve la liste des extensions ajoutées avec les fichiers téléchargés sur le disque partagé, et chaque nouveau pod les installe à nouveau avant de démarrer :

```bash
POD=$(kubectl get pods -n "$NAMESPACE" --field-selector=status.phase=Running -o name | head -1)
kubectl exec -n "$NAMESPACE" "$POD" -c <application_name> -- extension require "fof/links:*"
kubectl exec -n "$NAMESPACE" "$POD" -c <application_name> -- extension list
kubectl exec -n "$NAMESPACE" "$POD" -c <application_name> -- extension remove fof/links
```

Activez ensuite l'extension dans la page d'administration de Flarum. Indiquez une version telle qu'affichée (`:*` prend la plus récente qui convient) : sans cela, la version la plus récente est tentée, ce qui nécessite souvent Flarum 2. En présence de plusieurs pods, redémarrez ensuite le déploiement afin que chaque pod l'installe. Chaque démarrage télécharge les extensions, ce qui prend un peu plus de temps et nécessite un accès à Internet.

> **Sites déployés avant le 25/12/2026 :** la liste était conservée dans le conteneur et a été perdue avec lui. Avant de mettre à jour, exécutez `extension list` et notez les noms ; ajoutez-les ensuite une nouvelle fois.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Flarum sont répertoriés ; chaque autre entrée est héritée de [App_GKE](App_GKE.md) avec son comportement et ses valeurs par défaut standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `flarum` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Version de Flarum à exécuter, sous forme de tag exact de son image. `latest` désigne la version testée `1.3.0`, de sorte qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et appliquez. Un tag mobile tel que `stable` suit chaque nouvelle version sans test et n'est pas recommandé. |

### Groupe 4 — Exécution et mise à l'échelle (Runtime & Scaling) {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `cpu_limit` | `1000m` | 1 vCPU pour nginx + php-fpm. |
| `memory_limit` | `2Gi` | Minimum de 512 Mo appliqué par le concept de plancher de la génération 2 sur Cloud Run ; sur GKE, dimensionner pour le workload PHP. |
| `php_memory_limit` | `512M` | Mémoire maximale qu'une requête de page unique de Flarum peut utiliser. Doit être inférieure à la mémoire du conteneur (memory_limit). (par ex., '256M', '512M', '1G') |
| `upload_max_filesize` / `post_max_size` | `64M` | Fichiers individuels les plus volumineux et requête de téléchargement la plus volumineuse ; le premier ne doit pas dépasser le second. |
| `min_instance_count` | `1` | Maintenir à 1 pour que le forum reste accessible. |
| `max_instance_count` | `1` | **Maintenir à 1** à moins que le partage NFS/BD multi-pod ne soit vérifié ; la validation au moment du plan nécessite `min_instance_count ≤ max_instance_count`. |
| `container_port` | `8888` | mondedie/flarum sert nginx + php-fpm sur le port 8888. |
| `enable_cloudsql_volume` | `true` | Sidecar Auth Proxy (boucle locale) — requis sur GKE tant que `database_type != "NONE"` (appliqué au moment du plan). |
| `container_image_source` | `custom` | Build mince (thin build) DE `mondedie/flarum`, retagué via l'argument de build `FLARUM_VERSION`. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Adresse IP externe pour l'interface utilisateur de Flarum. |
| `workload_type` | `null` → `Deployment` | Déploiement (adossé à NFS, stratégie `Recreate`). |
| `session_affinity` | `ClientIP` | Routage avec affinité (sticky routing) afin qu'un client atteigne le même pod. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | `{ type = "TCP", path = "/", initial_delay_seconds = 30, period_seconds = 15, failure_threshold = 20 }` | Sonde de démarrage spécifique à Flarum — vérification du port TCP avec une fenêtre de grâce de cinq minutes pour l'installateur du premier démarrage. |
| `liveness_probe` | `{ type = "HTTP", path = "/", initial_delay_seconds = 300, period_seconds = 60, failure_threshold = 3 }` | Sonde de vivacité spécifique à Flarum — délai initial de cinq minutes pour éviter de tuer le pod en cours d'installation. |

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | NFS est activé par défaut afin que les avatars et pièces jointes téléchargés persistent et soient partagés. |
| `nfs_mount_path` | `/flarum/app/public/assets` | Emplacement où Flarum stocke les actifs téléchargés par les utilisateurs. |

### Groupe 15 — Redis {#group-15--redis}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Backend de cache d'objets optionnel. |
| `redis_host` / `redis_port` | `""` / `6379` | Lorsque `redis_host` est laissé vide, nécessite `enable_nfs = true` (validé au moment du plan) afin de pouvoir utiliser l'adresse IP Redis partagée injectée par le socle. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `null` → `MYSQL_8_0` | `Flarum_Common` intègre MySQL 8.0 en dur ; cette variable n'a d'importance que si elle est explicitement modifiée. |
| `application_database_name` | `flarum` | Nom de la base de données. Immuable après le premier déploiement. |
| `application_database_user` | `flarum` | Utilisateur de la base de données de l'application ; mot de passe généré automatiquement dans Secret Manager. |

### Groupe 16 — Cloud Storage {#group-16--cloud-storage}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `storage_buckets` | `[{ name_suffix = "data" }]` | Buckets supplémentaires configurables par l'utilisateur — créés en plus (et non à la place) du bucket `flarum-assets` fourni par le socle commun. |
| `gcs_volumes` | `[]` | Aucun bucket n'est monté dans le pod par défaut ; ajoutez une entrée ici pour réellement utiliser `flarum-assets` ou `data` comme point de montage du système de fichiers. |

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `reserve_static_ip` | `true` | Adresse IP externe stable lors des redéploiements. |
| `enable_custom_domain` | `true` | Provisionne un Ingress ; `application_domains` est vide par défaut. |
| `application_domains` | `[]` | Noms d'hôtes personnalisés + certificat géré. |

Toutes les autres entrées suivent le comportement standard de [App_GKE](App_GKE.md).

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le
plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Table de correspondances des ClusterIP pour les services spécifiques à un stage. |
| `service_external_ip` | IP externe du LoadBalancer (quand une IP statique est réservée). |
| `service_url` | URL pour accéder à Flarum. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données de l'application / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (127.0.0.1 via l'Auth Proxy) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut de la surveillance et canaux. |
| `initialization_jobs` / `db_import_job` | Noms du job de configuration (`db-init`) et (optionnel) d'import. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails de la CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation de l'audit et statut CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (nom d'utilisateur : admin). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service
> dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration
> par le biais du moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs
> *et les combinaisons* au moment du plan — un `StatefulSet` forcé en même
> temps qu'un paramètre sans état, l'IAP sans identités autorisées, des `quota_memory_*`
> saisis comme entiers bruts, un `container_port`/`backup_retention_days`
> hors limites. Flarum possède en outre ses propres conditions préalables
> (`min_instance_count ≤ max_instance_count`, `enable_redis` nécessitant
> `redis_host` ou `enable_nfs`, l'IAP nécessitant les deux identifiants OAuth,
> `enable_cloudsql_volume` nécessitant un véritable moteur de base de données, et
> `upload_max_filesize ≤ post_max_size`). Une configuration non valide fait échouer le
> **plan** avec une erreur claire et explicite avant qu'aucune ressource ne
> soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en
> amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | **Ne restaure que dans une base de données vide**, effectuez donc la restauration sur un nouveau site. Sur un site contenant des données, l'import s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les journaux du job nomme l'autorisation ponctuelle qui remplace intentionnellement les données. |
| `database_type` | `null` (→ `MYSQL_8_0`) | Critique | Sélectionner un moteur autre que MySQL perturbe l'installateur et toutes les requêtes. |
| `application_database_name` / `application_database_user` | Dééfini une seule fois | Critique | Immuable après le premier déploiement ; le renommage recrée la base de données/l'utilisateur et isole toutes les données. |
| `FORUM_URL` | Vide (l'adresse du service est utilisée), ou l'URL de votre propre domaine | Élevé | Une valeur erronée rompt les liens, les URL des assets et les redirections. |
| `enable_nfs` | `true` | Élevé | Sa désactivation rend les avatars/pièces jointes importés éphémères — perdus lors de la recréation d'un pod. Les utilisateurs, discussions et messages se trouvent dans la base de données et sont conservés. |
| `enable_cloudsql_volume` | `true` (avec un véritable `database_type`) | Élevé | Le sidecar Auth Proxy sur `127.0.0.1:3306` est requis pour la connectivité à la base de données sur GKE ; l'activer avec `database_type = "NONE"` fait échouer la validation au moment du plan. |
| `max_instance_count` | `1` | Élevé | Un dimensionnement supérieur à 1 sans comportement de stockage partagé/verrouillage vérifié risque de provoquer des sessions partagées et des conflits de verrouillage NFS/DB. |
| `session_affinity` | `ClientIP` | Élevé | Sans affinité de session (stickiness), les requêtes rebondissent entre les pods et perturbent les sessions authentifiées. |
| `enable_redis` + `redis_host` | Ne laissez `redis_host` vide que si `enable_nfs = true` | Élevé | Violer cette combinaison fait échouer la validation au moment du plan plutôt que de déployer un forum incapable de joindre Redis. |
| `memory_limit` | `2Gi` | Élevé | Sous-dimensionner PHP-FPM sous charge risque de provoquer des arrêts par le mécanisme OOM (OOM kills). |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Les entiers bruts sont traités comme des octets et bloquent la planification de tous les pods dans l'espace de noms. |
| `FLARUM_ADMIN_PASS` (généré automatiquement) | À récupérer avant la première connexion | Moyen | Ne pas le connaître vous bloque l'accès au premier compte administrateur jusqu'à une réinitialisation via la base de données. |
| `gcs_volumes` (vide par défaut) | Ajouter une entrée pour réellement utiliser `flarum-assets` | Moyen | Le bucket `flarum-assets` est facturé et créé, mais ne fait rien s'il n'est pas explicitement monté. |
| `reserve_static_ip` | `true` | Moyen | Sans cela, l'IP externe peut changer d'un redéploiement à l'autre, cassant le DNS et `FORUM_URL`. |
| `backup_retention_days` | `7` (à augmenter pour la prod) | Moyen | Trop court pour la rétention exigée par la conformité. |

---

Pour tout ce qui concerne le comportement du socle mentionné tout au long de ce
document — IAM et Workload Identity, mise à l'échelle automatique, ingress et
certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes
et mise en miroir des images — consultez **[App_GKE](App_GKE.md)**. La
configuration d'application spécifique à Flarum partagée avec la variante Cloud
Run est décrite dans **[Flarum_Common](Flarum_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Flarum sur GKE Autopilot](../labs/Flarum_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Flarum sur Google Cloud Run](Flarum_CloudRun.md) — la même application sur Cloud Run, si vous avez besoin de l'autre cible de déploiement.
- [Flarum Common — Configuration d'application partagée](Flarum_Common.md) — la configuration partagée par les deux cibles de déploiement.
