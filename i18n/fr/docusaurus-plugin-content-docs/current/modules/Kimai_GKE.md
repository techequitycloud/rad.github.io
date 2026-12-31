---
title: "Kimai sur GKE Autopilot"
description: "Référence de configuration pour le déploiement de Kimai sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Kimai_GKE.md @ 2ea88681 sha256:cea76dfb7a60 -->

# Kimai sur GKE Autopilot {#kimai-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Kimai_GKE.png" alt="Kimai sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Kimai est une application de suivi du temps open source gratuite (Symfony/PHP) utilisée par les indépendants et les agences pour le suivi des heures facturables, les feuilles de temps et les rapports alimentant la facturation. Ce module déploie Kimai sur **GKE Autopilot** par-dessus le socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Kimai et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du module socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Kimai sur RAD et comment cela se compare {#what-kimai-costs-on-rad-and-how-that-compares}

**Kimai sur le module GKE Autopilot de RAD coûte environ 97 $ par mois dans un projet Google Cloud qui vous appartient, plus des frais de module uniques de 110 crédits (11,00 $).** GKE convient à Kimai s'il doit rester disponible pour une agence plus importante ; pour un coût minimal, le [module Cloud Run](Kimai_CloudRun.md) exécute le même Kimai pour environ 70 $ par mois. Si vous n'en avez besoin que de temps en temps, un projet géré par RAD peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires, ce qui fait passer ces 97 $ à quelques dollars par mois. Consultez la section **Suspendre gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud qui vous appartient | Dans un projet géré par RAD |
|---|---|---|
| Frais de module, une fois par déploiement | 110 crédits (11,00 $ au tarif de recharge) | 99,0 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civils UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients constituent l'exception : ils sont toujours facturés au temps de build à la minute | Idem |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **97 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Comptabilisé à l'heure en crédits ; RAD publie **123 crédits par jour**, soit environ 3 690 par mois (environ 369 $ au tarif de recharge ; estimé à partir des prix publics de Google, et incluant les frais de cluster) |
| Propriété | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console, et un solde minimum acheté est maintenu en réserve |

**Pourquoi les deux colonnes diffèrent.** Le chiffre géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ par mois) et le socle partagé du projet. Dans votre propre projet, le niveau gratuit de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre pour un projet propre. Ce montant est estimé à partir des prix publics de Google, car il n'y a pas encore assez d'historique GKE géré par RAD pour le mesurer, de sorte que la confirmation de déploiement ne l'affiche pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quels qu'ils soient : une fois par compte, pour un module que vous déployez et payez vous-même (dans le cadre d'une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins sur une formule mensuelle. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas de deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 1 vCPU / 2 Go | 39,68 $ |
| Cloud SQL pour MySQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (extensions, sauvegardes) | 1,00 $ |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre seul cluster, sinon ~73 |
| **Total** | **environ 97 $** |

### Comment cela se compare {#how-it-compares}

- **Kimai Cloud** (Standard 3,99 €/utilisateur/mois, 2,99 € par an ; Professionnel 4,99 €/utilisateur/mois, 3,99 € par an — [kimai.org/en/pricing](https://www.kimai.org/en/pricing)) reste moins cher en espèces pour la plupart des tailles d'équipe que le chiffre GKE ci-dessus, pour la même raison : il évolue en fonction des utilisateurs, contrairement à notre solution.
- **Le coût de RAD n'augmente pas par utilisateur**, et un déploiement GKE reste disponible en continu au lieu de dépendre de la disponibilité d'un tiers.
- Une instance Compute Engine e2-standard-2 (2 vCPU / 8 Go, environ 49 $/mois) est la comparaison gérée par vos soins la plus proche en termes de taille, moins la base de données gérée, les sauvegardes et les correctifs inclus par RAD.
- Ou consultez le [guide Cloud Run](Kimai_CloudRun.md) pour l'option la moins coûteuse.

### Suspendre gratuitement : supprimer un projet géré par RAD, le restaurer lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Kimai s'exécute dans **un projet géré par RAD**, vous disposez d'une seconde option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer le projet entier et le restaurer dans les 30 jours pour presque rien.** Cette méthode convient bien mieux à Kimai dont vous n'avez besoin qu'occasionnellement — un projet de cours, une démo, une évaluation de courte durée — que de le faire tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront exploitables après sa restauration ; il ne faut donc pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas le projet immédiatement : il le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est appliqué pendant cette période. Contrairement à la suppression d'un module unique, cela ne détruit pas Cloud SQL ou le calcul propre de Kimai un par un — c'est tout le projet, et tout ce qu'il contient, qui s'arrête simplement.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous invite à exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Rien n'ayant été détruit individuellement, cette mise à jour (Update) retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification, pas d'un rebuild, et un Update ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet apporté par vos soins pour lequel RAD gère uniquement la facturation), et vous devez le restaurer vous-même dans les 30 jours — après quoi Google le supprime définitivement. La restauration est admise de la même manière que la création d'un nouveau projet : votre solde de crédits achetés doit toujours atteindre le seuil minimal du palier (100 crédits pour le palier sandbox utilisé pour la plupart des études et démos). Google indique que la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.
- **Une lacune réelle : le bucket de sauvegarde ne survit pas.** Les sauvegardes nocturnes de Kimai sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous avez supprimé le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Kimai et souhaitez conserver ce travail, copiez une sauvegarde (vers Google Drive, ou un bucket en dehors du projet) avant de supprimer, de la même manière que pour le workflow de redéploiement ci-dessous. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Ne payer que pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

GKE maintient au moins un pod en cours d'exécution, de sorte qu'il ne descend jamais à zéro de lui-même. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la période de 30 jours écoulée, la façon d'arrêter de payer consiste à supprimer le déploiement et à le redeployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 110 crédits (11,00 $), car RAD recrée le projet et les services partagés avant Kimai. La suppression ne fait réaliser des économies que si Kimai devait par ailleurs rester inutilisé pendant environ quatre jours ou plus, à la fois dans votre propre projet (environ 3,22 $ par jour) et dans un projet géré par RAD (123 crédits par jour).
- **Supprimer tout ce que Kimai utilise.** La majeure partie du coût d'exécution provient généralement de la base de données. Elle ne s'arrête que lorsque plus rien d'autre dans le projet ne l'utilise, de sorte que la suppression de Kimai alors qu'un autre élément partage le projet n'économise que la partie calcul propre à Kimai.
- **Conservez vos données en premier.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui ; copiez donc la dernière sauvegarde avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session Kimai pour une classe. Chaque participant obtient Kimai dans son propre projet Google Cloud pendant une durée de 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur construit un environnement partagé pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place à l'avance, soit chaque participant paie pour lui-même. Tout est supprimé à la fin de la session, et les crédits non utilisés sont restitués au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute Kimai pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le solde du portefeuille devient insuffisant, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de frais imprévus. À la fin de la mission, le partenaire remet le projet au client et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou mobile money.

**Sources (8 octobre 2026) :** Prix publics de Google Cloud issus de l'API Cloud Billing Catalog ; frais RAD et estimation quotidienne de 93 crédits issus de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de récupération de 30 jours et ce qu'elle indique concernant les objets Cloud Storage sans suppression logique. [Tarifs de Kimai Cloud](https://www.kimai.org/en/pricing). Les prix sont susceptibles d'échanger ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Kimai s'exécute sous la forme d'un pod Symfony/PHP (l'image officielle `kimai/kimai2`, encapsulée dans un build personnalisé léger) sur GKE Autopilot. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pod Symfony/PHP, 1 vCPU / 2 Go par défaut ; un seul réplica par défaut (GKE ne gère pas la mise à l'échelle à zéro) |
| Base de données | Cloud SQL pour MySQL 8.0 | Obligatoire — `Kimai_Common` fixe le moteur ; PostgreSQL n'est pas pris en charge |
| Stockage d'objets | Cloud Storage | Un bucket `storage`, monté via GCS-FUSE à l'emplacement `/opt/kimai/var/data` pour les factures et les modèles téléchargés |
| Secrets | Secret Manager | `APP_SECRET` (clé de signature Symfony) et `ADMINPASS` (mot de passe administrateur) générés automatiquement ; mot de passe de la base de données |
| Ingress | Cloud Load Balancing | LoadBalancer externe ; domaine personnalisé et IP statique réservée pris en charge (voir la section 4 pour les valeurs par défaut réellement utilisées par le propre déploiement en direct de ce module) |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **MySQL 8.0 est obligatoire.** Le moteur de base de données est figé par `Kimai_Common` ; la sélection de tout autre moteur rompt le déploiement.
- **Une image de wrapper personnalisée est requise, non optionnelle.** `container_image_source
  = "custom"` construit une image légère `FROM kimai/kimai2` dont le point d'entrée compose l'unique chaîne de connexion `DATABASE_URL` de Kimai au démarrage du conteneur à partir de valeurs de secrets injectées par le socle (voir la section 3).
- **`container_port = 8001`**, et non le port 80 — confirmé par des tests locaux `docker run` et un déploiement en direct. Il s'agit du port d'écoute réel de l'image.
- **`enable_cloudsql_volume = true`** — c'est le **contraire de la valeur par défaut** de `Kimai_CloudRun`. Un sidecar Cloud SQL Auth Proxy est injecté dans le pod et écoute sur `127.0.0.1` ; l'alias `DB_IP` du point d'entrée du wrapper résout ici vers cette adresse de boucle locale, plutôt que vers l'IP privée brute utilisée par Cloud Run.
- **Deux secrets Secret Manager, générés une seule fois.** `APP_SECRET` (clé de signature CSRF/session Symfony) et `ADMINPASS` (mot de passe super-admin initial) — tous deux réinjectés depuis Secret Manager à chaque démarrage du conteneur, de sorte qu'aucun volume persistant n'est nécessaire juste pour les conserver de manière stable.
- **Pas de mise à l'échelle à zéro.** `min_instance_count = 1`, `max_instance_count = 1` par défaut ; GKE Autopilot maintient le nombre de réplicas d'un déploiement au niveau ou au-dessus de son minimum configuré.
- **`enable_nfs` prend par défaut `true` mais est fonctionnellement inutilisé.** Il monte un partage Cloud Filestore NFS sur `/var/lib/kimai`, mais le véritable chemin de stockage persistant est le bucket `storage` monté via GCS-FUSE à l'emplacement `/opt/kimai/var/data`. Rien n'écrit sur le montage NFS. Peut être désactivé en toute sécurité.
- **Pas de job de migration séparé.** Le script de démarrage installe ou met à niveau les tables, un conteneur à la fois. Si cela échoue, ou si la base de données provient d'une version plus récente de Kimai, Kimai ne démarre pas. Consultez [Kimai_Common](Kimai_Common.md).

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Kimai {#a-gke-autopilot--the-kimai-workload}

Kimai s'exécute par défaut en tant que déploiement à réplica unique. Autopilot facture le processeur et la mémoire réellement demandés par le pod. Un sidecar Cloud SQL Auth Proxy s'exécute aux côtés du conteneur principal (`enable_cloudsql_volume = true`).

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Kimai pour les pods, les événements et les journaux. Kubernetes Engine → Services & Ingress affiche l'IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100 -c <service-name>
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail (Deployment vs StatefulSet) sont gérés.

### B. Cloud SQL pour MySQL 8.0 {#b-cloud-sql-for-mysql-80}

Kimai stocke toutes les données de l'application (projets, activités, feuilles de temps, utilisateurs, factures) dans une instance Cloud SQL pour MySQL 8.0 gérée. Le pod y accède de manière privée via un **sidecar Cloud SQL Auth Proxy** écoutant sur `127.0.0.1`. Lors du premier déploiement, un job `db-init` crée la base de données de l'application et l'utilisateur ; `kimai:install` crée ensuite le schéma lors du tout premier démarrage du conteneur.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret Secret Manager contenant le mot de passe se trouvent tous dans les [Sorties](#5-outputs). Consultez [App_GKE](App_GKE.md) pour le modèle de connexion, les sauvegardes automatisées et la rotation des mots de passe.

### C. Cloud Storage {#c-cloud-storage}

Deux buckets GCS peuvent exister pour ce déploiement : un bucket `storage` provisionné par `Kimai_Common` et monté via GCS-FUSE à l'emplacement `/opt/kimai/var/data` (factures et modèles téléchargés), et un bucket **séparé**, générique au niveau du socle (`storage_buckets`, pointant par défaut vers un bucket nommé `data`) que Kimai ne lit ni n'écrit à moins que vous ne le connectiez explicitement.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les options CMEK et les montages CSI GCS Fuse.

### D. Secret Manager {#d-secret-manager}

Deux secrets sont générés automatiquement et stockés dans Secret Manager : `APP_SECRET` (clé de signature CSRF/session Symfony) et `ADMINPASS` (le mot de passe initial du compte super-admin). Le mot de passe de la base de données est géré séparément par le socle.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~kimai"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour l'intégration et la rotation CSI de Secret Store.

### E. Réseau et ingress {#e-networking--ingress}

Par défaut, la charge de travail est exposée via une IP de Cloud Load Balancing externe ; un Ingress Kubernetes pour les domaines personnalisés et une IP statique réservée peuvent être superposés (les deux valeurs par défaut du module sont `true`, bien que le propre déploiement en direct de ce module ait été exécuté avec les deux définis à `false` — voir les [Sorties](#5-outputs) et la section 4).

- **Console :** Network services (Services réseau) → Load balancing (Équilibrage de charge) ; VPC network (Réseau VPC) → IP addresses (Adresses IP).
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les détails sur les domaines personnalisés, Cloud CDN et l'IP statique.

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

La sortie standard et la sortie d'erreur standard (stdout/stderr) du pod sont acheminées vers Cloud Logging ; les métriques de GKE et Cloud SQL sont acheminées vers Cloud Monitoring, avec des tests de disponibilité (uptime checks) et des règles d'alerte facultatifs.

- **Console :** Logging → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards (Tableaux de bord) / Alerting (Alertes).
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Kimai {#3-kimai-application-behaviour}

- **Une unique chaîne `DATABASE_URL` composée entièrement à l'exécution, et non transmise via Terraform.** La couche Doctrine DBAL de Kimai lit une seule chaîne de connexion, `DATABASE_URL=mysql://user:pass@host:port/db?charset=utf8mb4&serverVersion=8.0`, et non des variables `DB_*` distinctes. `Kimai_Common` construit une image de wrapper personnalisée légère `FROM kimai/kimai2` dont le point d'entrée `entrypoint.sh` compose `DATABASE_URL` au démarrage du conteneur à partir des variables d'environnement injectées par le socle `DB_USER`/`DB_NAME`/`DB_PASSWORD`/`DB_IP` — en encodant le mot de passe pour l'URL avec `php -r 'echo rawurlencode(...)'` — avant que `rad-setup.php` ne prépare la base de données et que le script de démarrage officiel ne prenne le relais.
- **`DB_IP` résout vers la boucle locale du sidecar Auth Proxy sur GKE.** Le wrapper lit l'hôte à partir de `$DB_IP` (aliasé via `db_host_env_var_name =
  "DB_IP"`). Sur GKE, avec `enable_cloudsql_volume = true` (par défaut), cela résout vers l'adresse `127.0.0.1` du sidecar cloud-sql-proxy — un hôte simple sans deux-points, tout comme l'IP privée brute qu'utilise la variante Cloud Run de ce même module. C'est pourquoi le même code de point d'entrée du wrapper fonctionne sans modification sur les deux plateformes.
- **Vérifié localement avant même de toucher au cloud.** L'étape d'encodage du mot de passe dans l'URL et la vérification préalable de la disponibilité de la base de données propre au fournisseur ont toutes deux été confirmées en construisant l'image du wrapper et en l'exécutant localement face à un véritable conteneur MySQL doté d'un mot de passe contenant des caractères spéciaux (`@:/?`), permettant de détecter et de corriger les problèmes avant la première tentative de déploiement dans le cloud.
- **Comportement des sondes de santé.** Les sondes de démarrage et de vivacité ciblent toutes deux `GET /en/login` (la page de connexion de Kimai), qui renvoie `200` une fois que l'application est prête.
  ```bash
  EXTERNAL_IP=$(kubectl get svc -n "$NAMESPACE" -o jsonpath='{.items[0].status.loadBalancer.ingress[0].ip}')
  curl -s -o /dev/null -w "%{http_code}\n" "http://${EXTERNAL_IP}/en/login"   # expect 200
  ```
- **L'administrateur est créé une seule fois**, lorsque le site ne possède aucun compte : nom `admin`, adresse `admin_email`, mot de passe provenant de Secret Manager. Les démarrages ultérieurs ne créent ni ne modifient jamais de compte.
- **Inspecter l'exécution du job :**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<db-init-job-name>
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Kimai sont répertoriés ; toutes les autres entrées sont héritées de [App_GKE](App_GKE.md) avec leur comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région du cluster et des ressources régionales. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `kimai` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_display_name` | `Kimai` | Nom explicite affiché dans la console. |
| `application_description` | `Kimai time tracking on GKE` | Description de la charge de travail Kubernetes. |
| `application_version` | `latest` | Version de Kimai. `latest` installe la version 2.77.0 ; n'importe quelle version telle que `2.76.0` peut être fournie. Une version plus récente met à niveau la base de données au prochain démarrage ; un retour en arrière nécessite une sauvegarde de la base de données. |
| `admin_email` | `admin@example.com` | Adresse e-mail du compte super-admin, injectée en tant que `ADMINMAIL`. Le premier compte est nommé `admin`. Utilisé une seule fois, pour un site dépourvu de tout compte. |
| `enable_gcs_storage_volume` | `true` | Monte le bucket `storage` via GCS-FUSE à l'emplacement `/opt/kimai/var/data`. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `container_image_source` | `custom` | Construit l'image de wrapper composant `DATABASE_URL` via Cloud Build — requis, non optionnel, pour ce module. |
| `min_instance_count` / `max_instance_count` | `1` / `1` | GKE ne prend pas en charge la mise à l'échelle à zéro ; un seul réplica par défaut. |
| `container_port` | `8001` | L'image de Kimai écoute sur le port 8001, confirmé par des tests locaux et un déploiement en direct. |
| `cpu_limit` / `memory_limit` | `1000m` / `2Gi` | Limites de ressources par pod. |
| `php_memory_limit` | `512M` | PHP `memory_limit` (le point d'entrée du fournisseur lit directement la variable d'environnement en minuscules `memory_limit`). |
| `enable_cloudsql_volume` | `false` | Sidecar Cloud SQL Auth Proxy sur `127.0.0.1`. **Conservez `true` sur GKE** — l'alias `DB_IP` du wrapper en dépend. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | IP externe par défaut. |
| `session_affinity` | `ClientIP` | Achemine les requêtes d'un client vers le même pod. |
| `workload_type` | `null` | Résout automatiquement vers `Deployment` (Kimai n'a pas besoin d'identité PVC par pod). |

### Groupe 11 — Jobs et tâches planifiées {#group-11--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour utiliser le job unique intégré `db-init`. Il n'y a pas de job de migration séparé : `scripts/rad-setup.php` installe ou met à niveau les tables lorsque le conteneur démarre. |

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | **Fonctionnellement inutilisé** — monté à l'emplacement `/var/lib/kimai`, mais le véritable stockage persistant de Kimai est le bucket `storage` monté via GCS-FUSE à l'emplacement `/opt/kimai/var/data`. Peut être désactivé en toute sécurité. |

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `storage_buckets` | `[{ name_suffix = "data" }]` | Bucket générique au niveau du socle. Ni lu ni écrit par Kimai. |
| `gcs_volumes` | `[]` | Montages de volumes GCS Fuse supplémentaires, fusionnés avec le montage du bucket `storage`. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `null` (résout vers `MYSQL_8_0`) | Figé par `Kimai_Common`. |
| `application_database_name` / `application_database_user` | `kimai` | Préfixé par le locataire (tenant) au moment du déploiement. Immuable après le premier déploiement. |
| `db_host_env_var_name` | `DB_IP` | Attribue un alias à l'hôte de la base de données afin que la composition `DATABASE_URL` du wrapper lise un hôte simple, sans deux-points — résout vers la boucle locale du sidecar Auth Proxy sur GKE. |
| `db_user_env_var_name` / `db_name_env_var_name` / `db_port_env_var_name` / `db_password_env_var_name` | `""` (tous les quatre) | **Inutilisés par Kimai** — le wrapper lit directement les variables standard `DB_USER`/`DB_NAME`/`DB_PASSWORD` et code en dur le port `3306`. |

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Ingress Kubernetes avec `application_domains`. Le déploiement vérifié en direct de ce module a défini cette valeur à `false` (voir `config/deploy.tfvars`). |
| `reserve_static_ip` | `true` | Une IP stable qui survit aux redéploiements. Le déploiement vérifié en direct de ce module a également défini cette valeur à `false`. |
| `network_tags` | `["nfsserver"]` | Ciblage de pare-feu ; requis pour la connectivité NFS lorsque `enable_nfs = true`. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les tags de ses machines. |

### Groupe 15 — Redis {#group-15--redis}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Kimai n'a pas d'intégration Redis intégrée utilisée par ce module — son backend de cache par défaut est le système de fichiers local. |

Toutes les autres entrées (métadonnées du groupe 0, environnement du groupe 2, secrets du groupe 5, StatefulSet du groupe 7, quota de ressources du groupe 8, fiabilité du groupe 9, observabilité du groupe 10, CI/CD du groupe 12, sauvegarde du groupe 17, SQL personnalisé du groupe 18, IAP du groupe 20, Cloud Armor du groupe 21, VPC-SC du groupe 22) se comportent exactement comme documenté dans [App_GKE](App_GKE.md).

---

## 5. Sorties {#5-outputs}

Renvoyées lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms Kubernetes. |
| `service_cluster_ip` / `service_external_ip` | IP interne / externe. |
| `service_url` | URL du service. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données de l'application / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` | `127.0.0.1` via le sidecar Cloud SQL Auth Proxy. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `initialization_jobs` | Nom du job d'installation (`db-init`). |
| `kubernetes_ready` | Indique si l'endpoint du cluster est disponible et si toutes les ressources K8s sont déployées. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (nom d'utilisateur : admin). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation planifiée héritée.** Ce module transmet sa configuration au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment du plan. Une configuration invalide provoque l'échec de la commande **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | **La restauration s'effectue uniquement dans une base de données vide**, restaurez donc dans un nouveau site. Sur un site contenant des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les journaux du job nomme l'autorisation ponctuelle qui remplace intentionnellement les données. |
| `container_image_source` | `custom` | **Critique** | Passer à `prebuilt` déploie l'image standard `kimai/kimai2` sans point d'entrée de wrapper — `DATABASE_URL` n'est jamais composé, de sorte que le pod ne peut pas joindre MySQL du tout. |
| `enable_cloudsql_volume` | `true` sur GKE | **Critique** | Définir `false` supprime le sidecar Auth Proxy dont dépend l'alias `DB_IP` du point d'entrée du wrapper pour joindre Cloud SQL — le pod ne peut pas se connecter. |
| `container_port` | `8001` | Critique | L'image écoute sur le port 8001, et non sur le port 80 — pointer la plateforme vers le mauvais port rend le service inaccessible même si le conteneur est sain. |
| `application_database_name` / `application_database_user` | Dééfini une fois | Critique | Immuable après le premier déploiement ; le renommage recrée la base de données/l'utilisateur et détruit toutes les feuilles de temps, projets et factures. |
| `APP_SECRET` (généré automatiquement) | Ne jamais modifier manuellement dans Secret Manager après le premier démarrage | Élevé | Kimai utilise ceci comme clé de signature de sécurité Symfony ; la modifier invalide les jetons CSRF et les sessions actives. |
| Compte administrateur par défaut (nom d'utilisateur toujours `admin`, mot de passe dans le secret `ADMINPASS`) | Récupérer le mot de passe généré depuis Secret Manager et se connecter rapidement | Élevé | Le mot de passe administrateur est un secret généré réel, spécifique à chaque déploiement, et non une valeur par défaut publique bien connue — mais il convient tout de même de vérifier qui dispose d'un accès en lecture au secret. |
| `max_instance_count` | `1` sauf vérification contraire | Élevé | Mettre à l'échelle au-delà d'1 pod sans vérifier le comportement des sessions de Kimai sous plusieurs pods risque d'entraîner des sessions utilisateur incohérentes entre les pods. |
| `enable_nfs` | `false` sauf si nécessaire à un autre usage | Faible / coût | Par défaut à `true` et provisionne un partage Filestore que Kimai n'utilise jamais — un coût récurrent inutile ; le véritable stockage persistant est le bucket `storage` monté via GCS-FUSE. |
| `enable_cloud_armor` | Activer pour la production | Moyen | Le service est publiquement accessible sans protection WAF par défaut. |

---

Pour le comportement du socle mentionné tout au long de ce document — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration de l'application spécifique à Kimai partagée avec la variante Cloud Run est décrite dans **[Kimai_Common](Kimai_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Kimai sur GKE Autopilot](../labs/Kimai_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Kimai sur Google Cloud Run](Kimai_CloudRun.md) — la même application sur Cloud Run, pour lorsque vous avez besoin de l'autre cible de déploiement.
- [Kimai Common — Configuration d'application partagée](Kimai_Common.md) — la configuration partagée par les deux cibles de déploiement.
