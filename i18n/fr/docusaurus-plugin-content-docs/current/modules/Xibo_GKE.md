---
title: "Module Xibo GKE — Guide de configuration"
description: "Référence de configuration pour déployer Xibo sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Xibo_GKE.md @ 2ea88681 sha256:ce35e5a04685 -->

# Module Xibo GKE — Guide de configuration {#xibo-gke-module--configuration-guide}

Ce guide décrit chaque variable de configuration disponible dans le module `Xibo_GKE`. `Xibo_GKE` est un **module d'encapsulation (wrapper module)** qui combine le module d'infrastructure générique [`App_GKE`](./App_GKE.md) avec la configuration d'application partagée [`Xibo_Common`](./Xibo_Common.md) pour déployer le CMS [Xibo](https://xibosignage.com/) (une solution open source d'affichage dynamique qui planifie et distribue des mises en page, des listes de lecture et des médias à des réseaux de players) sur Google Kubernetes Engine (GKE) Autopilot.

La plupart des options de configuration de `Xibo GKE` correspondent directement aux mêmes options dans `App GKE`. Lorsqu'une variable se comporte de manière identique, ce guide renvoie au guide `App GKE` plutôt que de répéter la même documentation. Seules les variables et les valeurs par défaut **spécifiques à Xibo** sont décrites en détail ici.

> **Remarque :** Les variables marquées comme *gérées par la plateforme* sont définies et maintenues par la plateforme. Vous n'avez normalement pas besoin de les modifier.

> **GKE uniquement :** La médiathèque de Xibo (`/var/www/cms/library`) contient tous les fichiers importés ainsi que les certificats de signature OAuth des players, et Apache la dessert avec XSendFile, qui nécessite de sémantiques de fichiers POSIX réelles. C'est pourquoi Xibo est proposé sur GKE, où la bibliothèque peut résider sur un volume persistant, plutôt que sur Cloud Run.

> **La médiathèque se trouve par défaut sur le disque partagé du tenant** (depuis décembre 2026 ; auparavant, elle était perdue avec le pod). Lisez la [Section 7](#group-7-stateful-workloads) si vous préférez un disque dédié à la place.

---

## Ce que coûte Xibo sur RAD, et comparaison {#what-xibo-costs-on-rad-and-how-that-compares}

**Exécuter Xibo sur des pods GKE Autopilot dans votre propre projet Google Cloud coûte environ 110,13 $/mois en frais Google Cloud**, en plus d'une redevance unique de module RAD de 110 crédits facturée une seule fois au moment du déploiement. Xibo nécessite une base de données MySQL et une machine virtuelle de médiathèque partagée (son stockage de fichiers persistant pour les mises en page et les médias), qui constituent, avec le pod lui-même, les 110,13 $ mentionnés ci-dessus. Dans un projet géré par RAD, la redevance du module tombe à 99 crédits (10 % de moins) et le coût d'exécution est facturé à l'heure en crédits au lieu d'être facturé directement par Google — voir [Mettre en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous pour le seul avantage géré par RAD qu'un VPS auto-hébergé ne peut pas égaler. Xibo est proposé uniquement sur GKE — sa médiathèque nécessite de vraies sémantiques de fichiers POSIX que les montages NFS de Cloud Run ne fournissent pas, il n'y a donc pas de variante Cloud Run pour ce module.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module (unique) | 110 crédits | 99 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civil UTC) gratuites puis 2 crédits chacune, rien pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients constituent l'exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût d'exécution Google Cloud | 110,13 $/mois, facturé par Google au tarif public | ~118 crédits/jour, facturés au tarif public majoré de la marge de RAD |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit leur montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | USD/mois (tarif public Google, us-central1) |
|---|---|
| Pod GKE Autopilot, 1 vCPU / 2 Gio | 39,68 $ |
| Cloud SQL for MySQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ |
| Serveur de fichiers NFS / cache (petite VM) | 13,43 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (fonctionnalités supplémentaires, sauvegardes) | 1,00 $ |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre unique cluster, sinon ~73 $ |
| **Total** | **110,13 $** |

*Les frais de gestion du cluster GKE sont exclus du total ci-dessus car ils sont répartis entre toutes les applications GKE du projet — 0 $ s'il s'agit de la seule, sinon environ 73 $/mois répartis sur le nombre d'applications que vous exécutez.*

### Comparaison {#how-it-compares}

- Xibo vend un SaaS hébergé « Xibo in the Cloud », mais les prix de ses formules actuelles ne sont pas publiés sur sa page de tarifs (vérifiée le 8 octobre 2026) — seule une inscription à un essai gratuit est proposée —, aucun chiffre ne peut donc être cité ici avec certitude ; considérez ceci comme une comparaison avec une solution autogérée à la place.
- Une comparaison autogérée : un Hetzner CPX22 (2 vCPU / 4 Go) coûte environ 24 $/mois, un Droplet DigitalOcean 2 vCPU / 4 Go coûte également 24 $/mois, et un e2-standard-2 de GCP Compute Engine (2 vCPU / 8 Go) coûte environ 49 $/mois — de quoi exécuter ensemble le CMS Xibo, sa base de données MySQL et la machine virtuelle de médiathèque partagée, pour un prix d'appel inférieur à la pile GKE gérée de RAD.
- Ce que ce prix n'inclut pas : les sauvegardes, les correctifs de sécurité, le renouvellement des certificats TLS et le temps d'administration nécessaire pour maintenir un CMS accessible aux players — les services Cloud SQL, Secret Manager et de surveillance gérés par RAD s'occupent de tout cela pour vous.

### Mettre en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

C'est l'avantage phare d'un projet géré par RAD, et cela ne coûte rien pendant la mise en pause.
La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet — la suppression logique (soft delete) récupérable de Google pendant 30 jours. Contrairement à la suppression d'un seul module, cela **ne** détruit **pas** Cloud SQL, une quelconque machine virtuelle ou les ressources de calcul une par une : l'ensemble du projet s'arrête simplement, et rien n'est facturé pendant son attente, la facturation étant déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, sera utilisable après sa restauration ; par conséquent, on ne peut pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. En cas d'échec de la restauration ou si le projet restauré ne fonctionne pas, le recours de secours consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, réalisable dans un délai de 30 jours et uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous invite à exécuter une mise à jour (**Update**) sur chaque déploiement pour confirmer que tout est revenu. Étant donné que rien n'a été individuellement détruit, cette mise à jour retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification et non d'une reconstruction, et une mise à jour ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Ce dont cela nécessite : vous devez être propriétaire du projet (et non d'un projet dont RAD gère seulement la facturation), vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement — et la restauration est admise comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours atteindre le seuil minimum du palier (100 crédits pour le palier sandbox utilisé pour la plupart des études et démos). Google indique que la plupart des services fonctionnent de nouveau pleinement dans les 36 heures suivant une restauration.

Une véritable lacune : les sauvegardes nocturnes sont écrites dans un compartiment (bucket) à l'intérieur du projet, et ce compartiment ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même est récupérable pendant 30 jours. Si vous avez personnalisé Xibo et souhaitez conserver ce travail, copiez une sauvegarde à l'extérieur (sur Google Drive ou dans un compartiment hors du projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Ne payer que lorsque vous l'utilisez, autrement : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois les 30 jours écoulés sur un projet géré par RAD, il n'y a pas de pause gratuite — la suppression supprime définitivement les ressources, et ramener Xibo implique de tout redéployer depuis le début. Cela coûte 110 crédits (les frais de module ; les builds sont inclus).

La suppression ne fait réaliser des économies que si Xibo devait par ailleurs rester inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son propre coût d'exécution — pour Xibo, cela représente environ 4 jours ou plus.
La majeure partie de ce coût d'exécution provient généralement de la base de données et de toute machine virtuelle partagée de fichiers/cache — celles-ci ne s'arrêtent que lorsque plus rien dans le projet ne les utilise, de sorte que supprimer cette application alors qu'une autre partage le projet n'économise que sa propre part de calcul.

Conservez d'abord les données : les sauvegardes nocturnes vont dans un compartiment situé à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde à l'extérieur avant de supprimer si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

Sessions de lab, pour la formation : un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant une durée allant de 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour son propre compte.
Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.

Environnements gérés, pour les cabinets de conseil : un partenaire exécute l'application pour un client à partir d'un portefeuille isolé qu'il alimente, et règle directement avec le client. Si le solde du portefeuille baisse, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou paiement mobile.

**Sources (8 octobre 2026) :** Prix publics de l'API Google Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les frais propres de RAD et les estimations de crédits journaliers ; [documentation de Google sur la suppression et la restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les affirmations concernant la pause et la restauration.

---

## Référence de configuration standard {#standard-configuration-reference}

Les domaines de configuration suivants sont fournis par le module sous-jacent `App_GKE`. Consultez les sections liées du [Guide de configuration d'App_GKE](./App_GKE.md) pour une documentation complète.

| Domaine de configuration | Section du guide App_GKE | Notes spécifiques à Xibo |
|---|---|---|
| Projet et identité | Group 1 — Project & Identity | Identique. |
| Identité de l'application | Group 3 — Application Identity | Les valeurs par défaut du nom d'affichage sont des résidus de scaffolding ; voir la [Section 3](#group-3-application-identity). |
| Exécution et mise à l'échelle | Group 4 — Runtime & Scaling | Build personnalisé à partir de `ghcr.io` ; `container_port = 80` ; voir la [Section 4](#group-4-runtime--scaling). |
| Variables d'environnement et secrets | Group 5 — Environment Variables & Secrets | Variables `MYSQL_*` / `CMS_*` définies par le module ; voir la [Section 5](#group-5-environment-variables--secrets). |
| Configuration du backend GKE | Group 6 — GKE Backend Config | `service_type = "ClusterIP"` ; voir la [Section 6](#group-6-gke-backend-configuration). |
| Charges de travail avec état (Stateful Workloads) | Group 7 — StatefulSet / PVC | Uniquement pour une bibliothèque sur un disque dédié ; voir la [Section 7](#group-7-stateful-workloads). |
| Jobs d'initialisation et CronJobs | Group 11 — Workload Automation | `db-init` fourni par `Xibo Common` ; voir la [Section 11](#group-11-workload-automation). |
| Stockage — NFS | Group 13 — NFS Storage | **Héberge la médiathèque** ; monté sur `/var/www/cms/library` ; voir la [Section 13](#group-13-nfs). |
| Stockage — GCS | Group 14 — Cloud Storage | Deux compartiments créés, non utilisés par Xibo ; voir la [Section 14](#group-14-cloud-storage). |
| Configuration de la base de données | Group 16 — Database Configuration | **MySQL 8.0, fixe** ; voir la [Section 16](#group-16-database). |
| Planning et rétention des sauvegardes | Group 17 — Backup & Maintenance | Identique. |
| Scripts SQL personnalisés | Group 18 — Custom SQL Scripts | Identique. |
| Observabilité et contrôles de santé | Group 10 — Observability | Sondes sur `/clock`, atteignant le conteneur déployé ; voir la [Section 10](#group-10-observability--health). |
| WAF Cloud Armor | Group 21 — Cloud Armor & CDN | Identique. |
| Identity-Aware Proxy | Group 20 — Identity-Aware Proxy | Les players doivent toujours pouvoir joindre le CMS ; voir les [Sections 20–22](#groups-2022-iap-cloud-armor-vpc-service-controls). |
| Binary Authorization | Group 12 — CI/CD | Identique. |
| VPC Service Controls | Group 22 — VPC Service Controls & Audit Logging | Identique. |
| Pilote CSI Secrets Store | Group 5 — Environment Variables & Secrets | Toujours activé — aucune configuration requise. |
| Trafic et Ingress | Group 19 — Access & Networking | Identique. |
| Domaine personnalisé et IP statique | Group 19 — Access & Networking | Définissez `CMS_SERVER_NAME` pour un domaine personnalisé ; voir la [Section 19](#group-19-custom-domain--networking). |
| Déclencheurs Cloud Build | Group 12 — CI/CD | Identique. |
| Pipeline Cloud Deploy | Group 12 — CI/CD | Identique. |
| Mise en miroir des images | Group 4 — Runtime & Scaling | Identique. |
| Budgets de perturbation de pods (PDB) | Group 9 — Reliability | Activé par défaut. |
| Rotation automatique des mots de passe | Group 16 — Database Configuration | Voir la [Section 16](#group-16-database). |
| Cache Redis | Group 15 — Redis Cache | Non utilisé par Xibo. |
| Importation de sauvegarde | Group 17 — Backup & Maintenance | Identique. |

---

## Relation entre Xibo GKE et App GKE {#how-xibo-gke-relates-to-app-gke}

`Xibo GKE` transmet ses variables à `App GKE` et ajoute un sous-module `Xibo Common` qui fournit la configuration spécifique à Xibo. Les principaux effets sont les suivants :

1. **Une image personnalisée légère provenant de ghcr.io.** `Xibo Common` fournit un Dockerfile, `FROM ghcr.io/xibosignage/xibo-cms:${XIBO_VERSION}`, qui ajoute un point d'entrée (entrypoint) encapsulé. `XIBO_VERSION` est défini à partir de `application_version` (un argument de build spécifique à l'application, de sorte que l'élément générique `APP_VERSION` du socle ne peut pas l'ignorer). L'image `xibosignage/xibo-cms` de Docker Hub est abandonnée (dernier tag `release23` en 2023) et n'a jamais reçu Xibo 4.x.
2. **MySQL 8.0 est fixe.** `Xibo Common` définit `database_type = "MYSQL_8_0"` dans la configuration de l'application, ce que `App GKE` provisionne peu importe ce qu'indique le paramètre `database_type` propre au wrapper.
3. **TCP vers l'IP privée et non vers le socket.** Le point d'entrée du wrapper exporte `MYSQL_HOST = $DB_IP`, `MYSQL_PORT = ${DB_PORT:-3306}`, `MYSQL_DATABASE`, `MYSQL_USER` et `MYSQL_PASSWORD`, puis passe la main au script `/entrypoint.sh` de Xibo. `DB_HOST` peut être un répertoire de sockets, que Xibo ne peut pas utiliser. `Xibo Common` corrige par conséquent `enable_cloudsql_volume = false`.
4. **Installation non interactive.** Le point d'entrée de Xibo crée la base de données si elle est absente et exécute l'installation/la mise à niveau complète de phinx à chaque démarrage. Le job `db-init` n'existe que pour créer l'utilisateur et la base de données MySQL en gérant correctement le paramètre `caching_sha2_password` de Cloud SQL MySQL 8.
5. **Trois valeurs d'image par défaut corrigées.** `MYSQL_ATTR_SSL_VERIFY_SERVER_CERT = "false"` (l'image exige une vérification sans CA, ce qui pousse PDO à refuser Cloud SQL dans son état d'origine) ; `CMS_PHP_COOKIE_SECURE = "On"` (le conteneur ne voit que du HTTP derrière la passerelle de terminaison TLS) ; `CMS_SERVER_NAME` dérivé de l'URL du service au lieu du paramètre `localhost` d'origine.
6. **Sondes sur `/clock`.** Xibo ne possède pas de point de terminaison de santé (health endpoint) ; l'élément générique `/healthz` du socle renvoie 404 et redémarrerait un pod en bonne santé. `/login` redirige dès que l'option « Force HTTPS » est activée dans les paramètres de Xibo, et Kubernetes redémarrerait alors le conteneur indéfiniment ; `/clock` répond 200 dans les deux cas. Un paramètre `/login` enregistré est traité comme `/clock`. `Xibo GKE` transmet `startup_probe_config`/`health_check_config` dans `Xibo Common`, ce sont donc les sondes réellement déployées.
7. **Le Service web est de type ClusterIP.** Le CMS est publié via la passerelle L7 ; un Service de type `LoadBalancer` gaspillerait une seconde adresse IP externe sur la même surface HTTP.

---

## Groupe 1 : Projet et identité {#group-1-project--identity}

Identique à `App_GKE`. Voir [App_GKE](./App_GKE.md#group-1--project--identity). `project_id` (obligatoire), `tenant_id` (`"demo"`), `region` (`"us-central1"`, valeur de repli lorsque la découverte de sous-réseau ne renvoie rien).

---

## Groupe 2 : Environnement de déploiement {#group-2-deployment-environment}

Identique à `App_GKE` : `support_users` (`[]`), `resource_labels` (`{}`).

---

## Groupe 3 : Identité de l'application {#group-3-application-identity}

| Variable | Valeur par défaut pour Xibo GKE | Notes |
|---|---|---|
| `application_name` | `"xibo"` | Nom de base pour toutes les ressources. **Ne le modifiez pas après le déploiement.** |
| `application_display_name` | `"Wiki.js"` | **Résidu de scaffolding** provenant du module à partir duquel ce wrapper a été cloné. Il est transmis à `Xibo Common` en tant que `display_name` et devient le nom d'affichage de l'application. Définissez-le sur une valeur telle que `"Xibo CMS"`. |
| `application_description` | `"Wiki.js - The most powerful and extensible open source Wiki software"` | Également un résidu de scaffolding ; modifiez-le librement. |
| `application_version` | `"release-4.5.2"` | Tag sur `ghcr.io/xibosignage/xibo-cms`, utilisé comme `XIBO_VERSION` du build. Épinglez une version exacte : un nouveau build sous un tag inchangé ne produit aucun delta Terraform et par conséquent aucun déploiement progressif (rollout). |

---

## Groupe 4 : Exécution et mise à l'échelle {#group-4-runtime--scaling}

| Variable | Valeur par défaut pour Xibo GKE | Notes |
|---|---|---|
| `container_image_source` | `"custom"` | Compile l'image du wrapper via Cloud Build. |
| `container_image` | `"ghcr.io/xibosignage/xibo-cms"` | Référence de l'image de base. |
| `container_port` | `80` | Fixé par `Xibo Common` — Apache sur le port 80 ; le point d'entrée ne lit jamais `$PORT`. |
| `container_resources` | `{ cpu_limit = "1000m", memory_limit = "2Gi" }` | Seules les limites (limits) sont transmises. |
| `min_instance_count` | `1` | — |
| `max_instance_count` | `3` | **Défini sur `1`.** Plusieurs réplicas n'ont pas été testés ; avec un disque dédié, chacun aurait une bibliothèque séparée (voir la Section 7). |
| `enable_cloudsql_volume` | `true` | **N'a aucun effet.** `Xibo Common` fixe la configuration de l'application à `false` et Xibo se connecte en TCP. |

Les variables d'exécution restantes (`deploy_application`, `container_build_config`, `enable_image_mirroring`, `cloudsql_volume_mount_path`, `service_annotations`, `service_labels`) se comportent comme décrit dans le guide [App_GKE](./App_GKE.md#group-4--runtime--scaling).

---

## Groupe 5 : Variables d'environnement et secrets {#group-5-environment-variables--secrets}

`Xibo Common` définit ces variables sur le conteneur ; les entrées de `environment_variables` sont fusionnées **par-dessus**, de sorte que vous pouvez remplacer n'importe laquelle d'entre elles.

| Variable | Valeur | Objectif |
|---|---|---|
| `MYSQL_PORT` | `"3306"` | Port de la base de données (le point d'entrée le réexporte depuis `DB_PORT` lorsqu'il est défini). |
| `MYSQL_ATTR_SSL_VERIFY_SERVER_CERT` | `"false"` | Le certificat d'IP privée de Cloud SQL ne peut pas être vérifié depuis le conteneur ; l'option `true` d'origine de l'image sans autorité de certification (CA) pousse PDO à refuser la connexion. Le trafic reste sur la plage privée du VPC. |
| `CMS_PHP_COOKIE_SECURE` | `"On"` | Cookies de session sécurisés derrière la passerelle de terminaison TLS. |
| `CMS_PHP_MEMORY_LIMIT` | `"512M"` | Limite de mémoire PHP (la valeur par défaut de 256M échoue lors de l'importation de mises en page volumineuses). |
| `CMS_PHP_CLI_MEMORY_LIMIT` | `"512M"` | Idem, pour PHP CLI. |

**Définies par le point d'entrée du wrapper au démarrage :**

| Variable | Source |
|---|---|
| `MYSQL_HOST` | `DB_IP` (IP privée) |
| `MYSQL_DATABASE`, `MYSQL_USER`, `MYSQL_PASSWORD` | `DB_NAME`, `DB_USER`, `DB_PASSWORD` (injectés par `App GKE`) |
| `CMS_SERVER_NAME` | Uniquement lorsqu'il n'est pas défini ou vaut `localhost` : la partie hôte de `CLOUDRUN_SERVICE_URL`, `GKE_SERVICE_URL` ou `SERVICE_URL` (la première présente) |

Le point d'entrée échoue rapidement si `DB_IP`, `DB_NAME`, `DB_USER` ou `DB_PASSWORD` est manquant.

**Substitutions utiles (overrides) :**

| Variable | Quand l'utiliser |
|---|---|
| `CMS_SERVER_NAME` | Hébergement sur un domaine personnalisé — Xibo l'écrit dans la configuration des players et les liens sortants. |
| `CMS_PHP_MEMORY_LIMIT` / `CMS_PHP_CLI_MEMORY_LIMIT` | Importations très volumineuses. |
| `XMR_HOST` | Uniquement si vous exécutez le serveur push XMR de Xibo séparément — ce module n'en déploie pas. |

**Secrets.** Le module génère le mot de passe du premier administrateur (`XIBO_ADMIN_PASSWORD`, secret `…-admin-password`). Les autres identifiants sont le mot de passe de la base de données (`DB_PASSWORD`) et le mot de passe root utilisé par `db-init`, tous deux créés et injectés par `App GKE`. `secret_environment_variables`, `secret_rotation_period`, `secret_propagation_delay` et `protect_sensitive_environment_variables` se comportent comme décrit dans [App_GKE](./App_GKE.md#group-5--environment-variables--secrets).

---

## Groupe 6 : Configuration du backend GKE {#group-6-gke-backend-configuration}

| Variable | Valeur par défaut pour Xibo GKE | Notes |
|---|---|---|
| `service_type` | `"ClusterIP"` | La passerelle (Gateway) fournit déjà l'adresse externe. Un paramètre `LoadBalancer` ici gaspille une seconde adresse IP externe — ce qui, sur un projet atteignant son quota d'adresses, peut laisser le répartiteur de charge (load balancer) d'un autre module `<pending>`. |
| `workload_type` | `null` | Résout vers `"StatefulSet"` lorsque `stateful_pvc_enabled = true`, sinon `"Deployment"`. |
| `session_affinity` | `"ClientIP"` | — |
| `deployment_strategy` | `null` | Déclaré mais non référencé — aucun effet. |

`namespace_name`, `enable_network_segmentation` et `termination_grace_period_seconds` (`30`) se comportent comme décrit dans [App_GKE](./App_GKE.md#group-6--gke-backend-config).

---

## Groupe 7 : Charges de travail avec état (Stateful Workloads) {#group-7-stateful-workloads}

**Optionnel : un disque dédié pour la médiathèque.**

Xibo conserve tout ce qui importe sur le disque sous `/var/www/cms/library` : tous les médias importés, le répertoire `certs/` contenant les clés de signature OAuth des players, `brand/`, `playersoftware/` et `temp/`. La base de données stocke l'*emplacement* ; les fichiers eux-mêmes ne se trouvent que sur le disque.

Avec les valeurs par défaut du module, ce répertoire se trouve sur le disque partagé du tenant (`enable_nfs = true`, voir la [Section 13](#group-13-nfs)) et survit à un redémarrage. Si vous définissez `enable_nfs = false`, la bibliothèque réside sur le propre système de fichiers du conteneur et est perdue avec le pod, à moins de lui attribuer un disque dédié.

**Pour utiliser un disque dédié, définissez ceci dès le premier déploiement :**

```hcl
stateful_pvc_enabled       = true
stateful_pvc_mount_path    = "/var/www/cms/library"
stateful_pvc_size          = "20Gi"      # size for your media
stateful_pvc_storage_class = "standard-rwo"
max_instance_count         = 1
```

Le modèle de réclamation de volume (volume claim template) d'un StatefulSet ne peut pas être modifié en place, choisissez donc la taille et la classe dès le départ. L'activation du PVC sur un déploiement existant remplace `Deployment` par `StatefulSet` dont la bibliothèque commence vide ; les fichiers restent sur le disque partagé mais Xibo ne les lit plus. GCS Fuse (`gcs_volumes`) ne constitue pas un substitut adapté pour la bibliothèque car XSendFile nécessite des sémantiques POSIX.

`stateful_pvc_storage_class` (`"standard-rwo"`), `stateful_headless_service`, `stateful_pod_management_policy`, `stateful_update_strategy` et `stateful_fs_group` (`0`) se comportent comme décrit dans [App_GKE](./App_GKE.md#group-7--statefulset--pvc).

---

## Groupe 9 : Politiques de fiabilité {#group-9-reliability-policies}

`enable_pod_disruption_budget` est défini par défaut sur `true` et `pdb_min_available` sur `"1"`. Avec un unique réplica, les évictions volontaires (mises à niveau de nœuds) attendent le pod de remplacement.

---

## Groupe 10 : Observabilité et contrôles de santé {#group-10-observability--health}

`startup_probe_config` et `health_check_config` sont transmis à `Xibo Common` en tant que `startup_probe`/`liveness_probe` du conteneur, ce sont donc les sondes réellement déployées.

| Sonde | Chemin | Délai initial | Délai d'attente (timeout) | Période | Seuil d'échec |
|---|---|---|---|---|---|
| Démarrage (Startup, `startup_probe_config`) | `/clock` (HTTP) | 60s | 5s | 10s | 3 |
| Vivacité (Liveness, `health_check_config`) | `/clock` (HTTP) | 60s | 5s | 30s | 3 |

Ne modifiez pas le chemin vers `/healthz` — Xibo y renvoie une erreur 404. `/` et `/login` ne fonctionnent que tant que l'option « Force HTTPS » est désactivée dans les paramètres de Xibo.

`uptime_check_config` est défini par défaut sur `{ enabled = false, path = "/" }` ; `alert_policies` se comporte comme décrit dans [App_GKE](./App_GKE.md#group-10--observability).

---

## Groupe 11 : Automatisation des charges de travail {#group-11-workload-automation}

Lorsque `initialization_jobs` est vide, `Xibo Common` fournit un job :

| Champ | Valeur |
|---|---|
| Nom du job | `db-init` |
| Image | `mysql:8.0-debian` |
| Script | `Xibo_Common/scripts/db-init.sh` |
| Exécutions | À l'apply (`execute_on_apply = true`) |
| Timeout / essais | 600s / 3 |
| CPU / Mémoire | `1000m` / `512Mi` |

Il attend MySQL sur le port 3306, crée (ou réinitialise le mot de passe de) l'utilisateur `xibo`, crée la base de données `xibo`, lui octroie tous les privilèges, vérifie que l'utilisateur peut se connecter, puis signale au sidecar Cloud SQL Proxy dans le pod du job de se terminer afin que le job puisse s'achever. Les jobs que vous ajoutez s'exécutent parallèlement aux jobs intégrés ; un job portant le même nom remplace le job intégré. `cron_jobs` et `additional_services` se comportenent comme décrit dans [App_GKE](./App_GKE.md#group-11--workload-automation).

---

## Groupe 12 : CI/CD et intégration GitHub {#group-12-cicd--github-integration}

Identique à `App_GKE`. Voir [App_GKE](./App_GKE.md#group-12--cicd).

---

## Groupe 13 : NFS {#group-13-nfs}

`enable_nfs` est défini par défaut sur `true` et monte le partage NFS `Services_GCP` sur `nfs_mount_path` (`"/var/www/cms/library"`), où Xibo conserve sa médiathèque et les certificats de signature des players. Un déploiement qui conserve l'ancienne valeur `/mnt/nfs`, que Xibo n'a jamais lue, est déplacé vers la bibliothèque, à moins que son propre disque n'y soit déjà monté. Les fichiers importés avant cette mise à jour ne sont pas récupérés. Les autres variables se comportent comme décrit dans [App_GKE](./App_GKE.md#group-13--nfs-storage).

---

## Groupe 14 : Cloud Storage {#group-14-cloud-storage}

Avec `create_cloud_storage = true`, deux compartiments sont créés : `storage` (déclaré par `Xibo Common`) et `data` (la valeur par défaut `storage_buckets` du wrapper). Une entrée dans `storage_buckets` dotée du même `name_suffix` remplace le préréglage. Xibo n'utilise aucun de ces deux compartiments. Les variables de rétention d'image et CMEK se comportent comme décrit dans [App_GKE](./App_GKE.md#group-14--cloud-storage).

---

## Groupe 15 : Redis {#group-15-redis}

`enable_redis` est défini par défaut sur `false`. Xibo n'est pas configuré pour utiliser Redis par ce module.

---

## Groupe 16 : Base de données {#group-16-database}

| Variable | Valeur par défaut pour Xibo GKE | Notes |
|---|---|---|
| `database_type` | `"MYSQL_8_0"` | Alimente uniquement les contrôles de validation au moment du plan (plan-time). Le moteur est fixé à MySQL 8.0 par `Xibo Common`. |
| `application_database_name` | `"xibo"` | Transmis à `Xibo Common` en tant que `db_name`. **Ne le modifiez pas après le déploiement** — une nouvelle base de données vide serait créée. |
| `application_database_user` | `"xibo"` | Transmis en tant que `db_user`. Ne le modifiez pas après le déploiement. |
| `database_password_length` | `32` | Sa modification régénère le mot de passe d'un utilisateur de base de données actif. |
| `enable_auto_password_rotation` | `false` | La rotation redémarre les pods après `rotation_propagation_delay_sec` (`90`). |

`enable_mysql_plugins`/`mysql_plugins` et les alias `db_*_env_var_name` se comportent comme décrit dans [App_GKE](./App_GKE.md#group-16--database-configuration). Les variables d'extension PostgreSQL ne s'appliquent pas.

---

## Groupes 17–18 : Sauvegarde et maintenance, scripts SQL personnalisés {#groups-1718-backup--maintenance-custom-sql}

Identique à `App_GKE`. Les sauvegardes couvrent **la base de données uniquement** — les médias de la bibliothèque résident sur le volume du pod (lorsque vous en configurez un), et non dans Cloud SQL. `backup_schedule` (`"0 2 * * *"`), `backup_retention_days` (`7`), `enable_backup_import` (`false`), `backup_source` (`"gcs"`), `backup_file` (`"backup.sql"`), `backup_format` (`"sql"`) et les variables `custom_sql_scripts_*`.

---

## Groupe 19 : Domaine personnalisé et réseau {#group-19-custom-domain--networking}

Identique à `App_GKE`. Voir [App_GKE](./App_GKE.md#group-19--access--networking). Avec `application_domains = []`, la passerelle obtient un nom d'hôte gratuit `nip.io` à partir de son IP réservée, et `CMS_SERVER_NAME` en est dérivé.

> **Sur un domaine personnalisé**, définissez également `CMS_SERVER_NAME = "<your-domain>"` dans `environment_variables`. Le point d'entrée ne le dérive que lorsqu'il n'est pas défini ou vaut `localhost`, et Xibo l'écrit dans la configuration que reçoivent les players.

---

## Groupes 20–22 : IAP, Cloud Armor, VPC Service Controls {#groups-2022-iap-cloud-armor-vpc-service-controls}

Identique à `App_GKE` — voir [App_GKE](./App_GKE.md#group-20--identity-aware-proxy). Si vous activez IAP, rappelez-vous que les players d'affichage appellent également le CMS et ne peuvent pas finaliser une connexion Google.

> Une personne autorisée sur une application avec IAP passe également la connexion Google des autres applications avec IAP dans le même projet :
> n'en prévoyez qu'une par projet, ou les mêmes personnes sur toutes. Plus de détails dans [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

---

## Exploration du déploiement {#exploring-the-deployment}

### Console Google Cloud {#google-cloud-console}

- **Kubernetes Engine → Workloads**, filtré sur l'espace de noms : la charge de travail du CMS (un `Deployment`, ou un `StatefulSet` lorsqu'un PVC est activé) et le Job `db-init`.
- **Kubernetes Engine → Gateways, Services & Ingress** : le Service ClusterIP et la passerelle avec son IP externe.
- **SQL** : l'instance Cloud SQL MySQL 8.0 et la base de données `xibo`.
- **Cloud Build → History** : le build de l'image à partir du Dockerfile `Xibo_Common`.
- **Security → Secret Manager** : le secret du mot de passe de la base de données.

### gcloud CLI et kubectl {#gcloud-cli-and-kubectl}

```bash
gcloud container clusters get-credentials CLUSTER_NAME --region=REGION --project=PROJECT_ID

kubectl get deploy,statefulset,pods,pvc,jobs -n NAMESPACE

# Start-up line printed by the wrapper entrypoint: db host:port/name and server_name
kubectl logs -n NAMESPACE POD_NAME | grep "\[startup\]"

# db-init job output
kubectl logs -n NAMESPACE job/JOB_NAME

# Is anything mounted at the library?
kubectl exec -n NAMESPACE POD_NAME -- df -h /var/www/cms/library

# The login page through the Gateway
curl -s -o /dev/null -w "%{http_code}\n" SERVICE_URL/login
```

---

## Sorties du module {#module-outputs}

`Xibo GKE` expose les sorties standard de `App_GKE`, notamment :

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes |
| `service_url` | URL du service (l'URL `nip.io` de la passerelle lorsqu'aucun domaine personnalisé n'est défini) |
| `service_external_ip` | IP externe du LoadBalancer (si une IP statique est réservée) |
| `namespace` | Espace de noms Kubernetes |
| `database_instance_name` | Nom de l'instance Cloud SQL |
| `database_name` / `database_user` | Base de données et utilisateur de l'application |
| `database_password_secret` | Nom du secret Secret Manager pour le mot de passe de la base de données |
| `storage_buckets` | Compartiments GCS créés |
| `container_image` | Image de conteneur utilisée pour le déploiement |
| `initialization_jobs` | Noms des jobs d'initialisation créés |
| `kubernetes_ready` | `true` lorsque le point de terminaison du cluster était accessible et que les ressources Kubernetes ont été déployées |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (nom d'utilisateur : xibo_admin). |

---

## Pièges de configuration et valeurs par défaut judicieuses {#configuration-pitfalls--sensible-defaults}

> Niveaux de risque : **Critique** (perte de données, panne totale, faille de sécurité) — **Élevé** (service indisponible ou dégradation importante) — **Moyen** (fonctionnalité dégradée ou coût accru) — **Faible** (impact mineur).

| Variable | Valeur par défaut judicieuse | Risque | Conséquence d'une valeur incorrecte |
|---|---|---|---|
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | **Ne restaure que dans une base de données vide**, effectuez donc la restauration sur un nouveau site. Sur un site contenant des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les journaux du job nomme l'autorisation ponctuelle qui remplace intentionnellement les données. |
| `project_id` | _(requis)_ | **Critique** | Aucune valeur par défaut — le déploiement échoue immédiatement. |
| `stateful_pvc_enabled` + `stateful_pvc_mount_path` | désactivé, ou `true` + `"/var/www/cms/library"` | **Élevé** | Avec un disque dédié à un autre chemin, la bibliothèque reste sur le disque partagé et le disque dédié demeure inutilisé. Un basculement ultérieur commence avec une bibliothèque vide. |
| `max_instance_count` | `1` | **Élevé** | Plus d'un réplica attribue à chacun sa propre bibliothèque ; les médias importés via un pod sont absents sur les autres. |
| `application_database_name` / `application_database_user` | `"xibo"` | **Critique** | Une modification après le déploiement pointe le CMS vers une nouvelle base de données vide. |
| `database_password_length` | `32` | **Élevé** | Sa modification régénère un identifiant actif ; un décalage entre le secret et les privilèges de la base de données bloque l'accès au CMS. |
| `application_version` | `"release-4.5.2"` | **Élevé** | Doit exister sur `ghcr.io/xibosignage/xibo-cms`. La réutilisation d'un tag après un nouveau build ne produit aucun rollout. |
| `startup_probe_config.path` / `health_check_config.path` | `"/clock"` | **Élevé** | `/healthz` renvoie 404 et la sonde redémarre en boucle un pod en bonne santé. |
| `environment_variables.MYSQL_ATTR_SSL_VERIFY_SERVER_CERT` | `"false"` (défini par le module) | **Élevé** | Le remplacer par `true` pousse PDO à refuser la connexion Cloud SQL. |
| `CMS_SERVER_NAME` sur un domaine personnalisé | votre domaine | **Moyen** | S'il est laissé dérivé, les players et les liens sortants utilisent l'hôte `nip.io`. |
| Connexion en HTTP non sécurisé | utiliser HTTPS | **Moyen** | `CMS_PHP_COOKIE_SECURE = "On"` : le navigateur ne renverra pas le cookie de session en HTTP, la connexion semblera donc ne pas persister. |
| Mot de passe `xibo_admin` | généré | **Élevé** | Stocké dans Secret Manager (`…-admin-password`). Il s'agit uniquement du premier mot de passe : modifier le secret ultérieurement ne change pas le compte. Un mot de passe que vous avez choisi n'est jamais modifié. **Mise à jour d'un site existant :** si vous vous connectez toujours avec le mot de passe par défaut public, celui-ci cesse de fonctionner au premier démarrage suivant la mise à jour ; utilisez celui provenant de Secret Manager. |
| `application_display_name` | `"Xibo CMS"` | **Faible** | La valeur par défaut `"Wiki.js"` s'affiche sur la plateforme. |
| `service_type` | `"ClusterIP"` | **Moyen** | `"LoadBalancer"` gaspille une seconde adresse IP externe pour la même surface HTTP. |
| `enable_cloudsql_volume` | (n'importe laquelle) | **Faible** | N'a aucun effet pour Xibo. |
| `enable_nfs` | `true` | **Critique** | Le disque partagé héberge la médiathèque. Sans lui, et sans disque dédié, chaque importation est perdue avec le pod. |
| `create_cloud_storage` | `true` | **Faible** | Les compartiments sont provisionnés mais non utilisés par Xibo — un coût minime évitable. |
| `backup_retention_days` | `7` | **Moyen** | Sauvegardes de base de données uniquement ; les médias présents sur le volume de la bibliothèque ne sont pas inclus. |

## Guides associés {#related-guides}

- [Lab pratique : Xibo sur GKE Autopilot](../labs/Xibo_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase.
- [Xibo Common — Configuration d'application partagée](Xibo_Common.md) — la configuration spécifique à Xibo sur laquelle s'appuie ce module.
