---
title: "Coder on Google Cloud Run"
description: "Configuration reference for deploying Coder on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/Coder_CloudRun.md @ 3ab7d334 sha256:5c8e23c04c74 -->

# Coder on Google Cloud Run {#coder-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Coder_CloudRun.png" alt="Coder sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Coder est une plateforme open-source auto-hébergée permettant de provisionner des environnements de développement distants (workspaces) définis comme du code avec Terraform. Les développeurs disposent ainsi d'environnements cohérents et prêts à coder, tandis que les équipes d'infrastructure gardent le code source et les dépendances sur leur propre infrastructure. Ce module déploie le plan de contrôle de Coder sur **Cloud Run v2**, au-dessus du module socle [App_CloudRun](App_CloudRun.md) qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Coder ainsi que sur la manière de les explorer et de les exploiter depuis la Google Cloud Console et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité du service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du module socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Coder sur RAD, et comment cela se compare {#what-coder-costs-on-rad-and-how-that-compares}

**Le module Cloud Run de Coder sur RAD coûte environ 167,44 $ US par mois dans un projet Google Cloud que vous possédez, plus des frais de module uniques de 175 crédits (17,50 $ US).** Coder est le plan de contrôle open source pour le provisionnement d'espaces de travail de développement à distance définis par Terraform. GKE Autopilot convient à Coder qui doit rester opérationnel, s'adapter à plusieurs pods ou s'exécuter aux côtés d'autres charges de travail Kubernetes ; pour le coût le plus bas, ce module Cloud Run est généralement le bon choix — consultez le [guide GKE](Coder_GKE.md) si vous avez besoin de l'autre.

Si Coder n'est nécessaire qu'occasionnellement — une démo, un essai, une charge de travail saisonnière ou d'étude — un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, de sorte que les 167,44 $ US deviennent quelques dollars par mois à la place. Voir **Mettez-le en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet que RAD gère pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 175 crédits (17,50 $ US au prix de la recharge) | 157,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation, environ **167,44 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **107 crédits par jour**, soit environ 3 210 par mois (environ 321 $ US au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

10 crédits coûtent 1 $ US pour une recharge unique, moins sur un abonnement. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par chaque application du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (par défaut du module) | Par mois |
|---|---|
| Cloud Run, 2x vCPU / 4 Gio (alwaysOn) | 110,42 $ US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| **Total** | **environ 167,44 $ US** |

### Comment cela se compare {#how-it-compares}

- Si vous l'exécutez vous-même, un VPS exécutant le plan de contrôle Coder et PostgreSQL vous coûtera moins cher en espèces : dimensionné à environ 2 vCPU/4 Gio, un VPS comparable (Hetzner ou DigitalOcean) coûte environ 24 à 48 $ par mois, ou une VM GCP de classe `e2-standard-2` environ 49 $ — plus votre propre temps pour les sauvegardes, les correctifs de sécurité et les mises à niveau, que Cloud SQL géré, Secret Manager et la surveillance de RAD couvrent pour vous.
- RAD ne prétend jamais être moins cher que l'infrastructure nue en termes d'argent — ce n'est généralement pas le cas. La différence est ce que RAD gère pour vous : les correctifs, les sauvegardes, les secrets et la surveillance, ainsi que la possibilité de mettre Coder en pause gratuitement plutôt que de payer pour une capacité inactive (voir ci-dessous).
- La majeure partie du coût d'exécution ci-dessus est la base de données PostgreSQL gérée (et, le cas échéant, le serveur de fichiers partagé) — la partie qu'une comparaison avec un VPS nu doit exécuter et sauvegarder à la main.

### Pausez-le gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Coder s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une seconde option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer l'entiereté du projet et le restaurer dans un délai de 30 jours pour un coût quasi nul.** Cette méthode convient bien mieux à un Coder dont vous n'avez besoin que occasionnellement qu'à un fonctionnement continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration. Par conséquent, la restauration ne peut pas être considérée comme un moyen infaillible de récupérer un projet supprimé. Avant de procéder à la suppression, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application, et de les avoir stockées en dehors du projet. En cas d'échec de la restauration ou de dysfonctionnement du projet restauré, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment ça fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas le projet immédiatement : il le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est généré pendant cette période. Contrairement à la suppression d'un seul module, cette opération ne détruit pas les ressources Cloud SQL ou Cloud Run une par une : l'ensemble du projet, et tout ce qu'il contient, s'arrête tout simplement.
- **La restauration est une vérification, pas une reconstruction.** Dans un délai de 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattaché son compte de facturation, puis vous invite à lancer **Update** sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucun élément n'a été individuellement détruit, cet Update retrouve les mêmes ressources déjà présentes : il s'agit d'une vérification et non d'une reconstruction, et un Update ne refacture jamais les frais de module. Les updates sont inclus dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Un mois d'utilisation occasionnelle peut donc coûter quelques dollars, et non les 321 $ par mois nécessaires pour le maintenir en marche.** Déployez Coder, utilisez-le, supprimez le projet. Restaurez-le la prochaine fois que vous en avez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois et les heures où il a réellement été actif.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet « bring-your-own » pour lequel RAD ne gère que la facturation), et vous devez le restaurer vous-même dans les 30 jours, après quoi Google le supprime définitivement. La restauration est admise de la même manière que la création d'un nouveau projet : le solde de vos crédits achetés doit toujours atteindre le seuil minimal du palier (100 crédits pour le palier bac à sable (sandbox) que la plupart des environnements d'étude et de démonstration utilisent). Selon Google, la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Une lacune importante : le bucket de sauvegarde ne survit pas.** Les sauvegardes nocturnes sont écrites dans un bucket situé à l'intérieur du projet, et ce bucket conserve les objets supprimés pendant seulement 7 jours (suppression logicielle Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous avez supprimé le projet, même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Coder et que vous souhaitez conserver ce travail, copiez une sauvegarde en dehors (sur Google Drive ou dans un bucket externe au projet) avant de procéder à la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Cloud Run maintient le CPU toujours alloué, il ne se met donc jamais à l'échelle zéro de lui-même. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la fenêtre de 30 jours passée, la façon d'arrêter de payer est de supprimer le déploiement et de le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** Les frais de module à nouveau (les builds sont inclus) : 175 crédits (17,50 $ US) dans votre propre projet. La suppression ne permet d'économiser de l'argent que si Coder restait inutilisé pendant environ 4 jours ou plus, que ce soit dans votre propre projet ou dans un projet géré par RAD.
- **La majeure partie du coût d'exécution est généralement la base de données.** Elle ne s'arrête que si rien d'autre dans le projet ne l'utilise, donc la suppression de Coder alors que quelque chose d'autre partage le projet n'économise que la partie calcul de cette application.
- **Conservez d'abord vos données.** Les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde avant de la supprimer si vous voulez la conserver.
- **Notez vos paramètres.** RAD ne recrée pas un déploiement supprimé pour vous ; vous entrez à nouveau les paramètres lorsque vous déployez.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing Catalog ; frais propres à RAD et estimations de crédits quotidiens de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de récupération de 30 jours et ce qu'elle dit sur les objets Cloud Storage sans suppression logicielle. Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Coder s'exécute sous la forme d'un unique binaire Go (`coder server`) dans un conteneur sur Cloud Run v2. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | Cloud Run v2 | Service de plan de contrôle Go, 2 vCPU / 4 Gio par défaut, CPU toujours alloué |
| Base de données | Cloud SQL for PostgreSQL 15 | Obligatoire — Coder nécessite PostgreSQL 13+ ; MySQL est rejeté au moment de l'apply |
| Stockage d'objets | Cloud Storage | Un bucket `storage` provisionné automatiquement (disponible pour l'opérateur) |
| Build d'image | Cloud Build + Artifact Registry | Wrapper personnalisé léger construit DEPUIS `ghcr.io/coder/coder` |
| Secrets | Secret Manager | Mot de passe de la base de données et mot de passe généré du premier propriétaire |
| Ingress | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut, équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Coder nécessite PostgreSQL 13+ ; une validation au moment de l'apply rejette les moteurs MySQL.
- **Le plan de contrôle est sans état (stateless).** Tout l'état — templates, espaces de travail, utilisateurs, sessions, file d'attente de build et clés de signature auto-générées de Coder — réside dans PostgreSQL. Pas de NFS, pas de Redis, pas de secret d'application géré par Common.
- **`cpu_always_allocated = true` et `min_instance_count = 1`.** `coder server` exécute des démons provisionneurs intégrés en interne qui interrogent en continu la base de données pour détecter les builds d'espaces de travail en attente et terminent les connexions des agents d'espaces de travail — ce travail en arrière-plan stagne en cas de limitation (throttling) du CPU basée sur les requêtes ou de mise à l'échelle à zéro (scale-to-zero).
- **L'URL de connexion est assemblée au moment de l'exécution.** Le point d'entrée personnalisé construit `CODER_PG_CONNECTION_URL` (une URL `postgres://` avec un mot de passe encodé en URL) à partir des variables `DB_*` injectées par le module socle (Foundation), en privilégiant le chemin TCP IP privée avec `sslmode=require` sur Cloud Run.
- **`CODER_ACCESS_URL` est défini automatiquement** à partir de l'URL du service Cloud Run injectée, de sorte que les URL de connexion des espaces de travail / agents et les URI de redirection OAuth sont corrects dès le départ.
- **Un job `db-init` s'exécute à chaque apply** pour créer de manière idempotente la base de données Coder et le rôle associé ; Coder exécute ses propres migrations de schéma au démarrage du serveur.
- **Les sondes de santé ciblent `/healthz`** (sans authentification) avec un délai initial de 60 secondes pour la migration du schéma au premier démarrage.
- Le **mot de passe de la base de données** est généré automatiquement et stocké dans Secret Manager.
- **`application_version = "latest"` pointe vers un tag épinglé** (`v2.24.1`) via l'ARG de build `CODER_VERSION` spécifique à l'application — les tags GHCR de Coder ont un préfixe semver.

> Ce module déploie le **plan de contrôle** Coder. Le provisionnement d'espaces de travail réels nécessite en outre un provisionneur configuré et une cible de calcul (par exemple un cluster Kubernetes ou un template de VM cloud), configurés après le déploiement via le système de templates de Coder.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de services et de ressources sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Coder {#a-cloud-run--the-coder-service}

Coder s'exécute comme un service Cloud Run v2 avec un CPU toujours alloué et une instance minimale chaude, de sorte que les démons de provisionnement intégrés continuent d'interroger les builds d'espaces de travail même sans requêtes entrantes. Chaque déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour des déploiements sûrs.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les logs et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Coder stocke l'ensemble des données — utilisateurs, organisations, modèles, état des espaces de travail, file d'attente des jobs de provisionnement et clés de signature — dans une instance Cloud SQL pour PostgreSQL 15 managée. Le service se connecte via une IP privée avec `sslmode=require` (le DSN au format URL de Coder ne peut pas transporter le chemin de socket Unix) ; le job `db-init` crée la base de données applicative et le rôle lors du premier apply.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les flags et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Consultez [App_CloudRun](App_CloudRun.md) pour en savoir plus sur le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Cloud Storage {#c-cloud-storage}

Un bucket **Cloud Storage** dédié (suffixe `storage`) est provisionné automatiquement. Coder n'en a pas besoin pour le fonctionnement du plan de contrôle — le plan de contrôle ne conserve aucun fichier sur disque — mais il est disponible pour les ressources de modèle ou l'utilisation par l'opérateur.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<storage-bucket>/        # bucket name is in the Outputs
  ```

### D. Cloud Build et Artifact Registry {#d-cloud-build--artifact-registry}

`container_image_source = "custom"` déclenche un Cloud Build qui enveloppe `ghcr.io/coder/coder:<version>` avec le point d'entrée cloud et pousse le résultat vers Artifact Registry (l'image de base est d'abord mise en miroir, `enable_image_mirroring = true`).

- **Console :** Cloud Build → Historique ; Artifact Registry → Dépôts.
- **CLI :**
  ```bash
  gcloud builds list --project "$PROJECT" --limit 5
  gcloud artifacts docker images list <region>-docker.pkg.dev/$PROJECT/<repo> --limit 5
  ```

### E. Secret Manager {#e-secret-manager}

Le déploiement comporte deux secrets : le mot de passe généré du premier propriétaire (sortie `admin_password_secret`) et le mot de passe de la base de données, stockés dans Secret Manager et injectés au moment de l'exécution sous forme de `DB_PASSWORD`, puis encodés en URL dans l'URL de connexion par le point d'entrée (entrypoint). Coder génère lui-même ses clés de signature et les conserve dans PostgreSQL ; il n'y a donc aucun secret de session ou d'application à gérer.

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour plus de détails sur l'injection et la rotation.

### F. Réseau et ingress {#f-networking--ingress}

Le service est accessible à son URL `run.app` par défaut ; le point d'entrée exporte cette URL sous le nom `CODER_ACCESS_URL`, à partir de laquelle Coder construit les URL de connexion des espaces de travail et des agents. Un équilibreur de charge HTTPS externe avec un domaine personnalisé, Cloud CDN et Cloud Armor peuvent être superposés ; les paramètres d'ingress et le contrôle d'egress VPC contrôlent la connectivité.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les logs de conteneur (structurés, vers STDOUT) sont acheminés vers Cloud Logging ; les métriques Cloud Run et Cloud SQL sont acheminées vers Cloud Monitoring, avec des tests de disponibilité et des stratégies d'alerte optionnels.

- **Console :** Logging → Explorateur de logs ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Coder {#3-coder-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job `db-init` (`postgres:15-alpine`) se connecte en tant que superutilisateur `postgres` et crée de manière idempotente le rôle Coder (`LOGIN CREATEDB`), crée la base de données, accorde tous les privilèges et réattribue la propriété du schéma `public` au rôle de l'application (les migrations de Coder y créent tous les objets). Le job s'exécute à chaque apply et peut être relancé en toute sécurité.
- **Exécution des migrations au démarrage.** Coder applique ses propres migrations de schéma à chaque démarrage de `coder server` — les mises à niveau de version ne nécessitent aucune étape de migration manuelle. Le premier démarrage sur une base de données vide prend plus de temps ; la sonde de démarrage (startup) autorise jusqu'à environ 8 minutes avant d'abandonner.
- **Assemblage du DSN à l'exécution.** Le point d'entrée cloud construit `CODER_PG_CONNECTION_URL` à partir de `DB_HOST`/`DB_IP`/`DB_USER`/`DB_PASSWORD`/`DB_NAME` : sur Cloud Run, il privilégie l'IP privée avec `sslmode=require` (le chemin du socket Cloud SQL ne peut pas figurer dans l'autorité d'une URL) ; le mot de passe est encodé en pourcent pour que les caractères spéciaux ne rompent jamais l'URL. Une variable `CODER_PG_CONNECTION_URL` fournie explicitement a la priorité.
- **URL d'accès.** `CODER_ACCESS_URL` est défini à partir de `CLOUDRUN_SERVICE_URL` injecté. Coder construit les URL de connexion aux espaces de travail/agents et les URI de redirection OAuth à partir de celle-ci — si vous placez un domaine personnalisé devant le service, définissez `CODER_ACCESS_URL` dans `environment_variables` sur ce domaine.
- **Aucune clé à gérer.** Coder génère et conserve ses clés de signature dans PostgreSQL. La recréation de conteneurs, le scaling et les nouveaux déploiements ne posent aucun problème ; rien ne se désynchronise.
- **L'administrateur existe avant que le site ne soit accessible.** Sur un nouveau site, le conteneur démarre d'abord Coder uniquement sur `127.0.0.1`, crée le compte propriétaire `admin_email` avec un mot de passe généré, puis le lance pour tout le monde. L'élément de sortie `admin_password_secret` indique le secret contenant ce mot de passe. Si un compte existe déjà, rien n'est modifié. La vérification s'exécute à chaque démarrage et le rallonge légèrement ; sans réponse claire de Coder, le conteneur redémarre au lieu d'ouvrir un site sans propriétaire.
- **Le provisionnement des espaces de travail est une étape de type "day-2".** Le plan de contrôle seul n'exécute aucun espace de travail. Créez un modèle (Terraform) pointant vers une cible de calcul — par exemple un cluster GKE ou des VM GCE — et assurez-vous que le provisioner dispose des identifiants nécessaires.
- **Une image d'espace de travail a besoin de `curl` sur Cloud Run.** Chaque espace de travail télécharge l'agent de Coder (47 Mo) depuis le site. Cloud Run refuse toute réponse supérieure à 32 Mio, et seule la variable `curl` demande la version compressée (17 Mo). Avec une image ne disposant que de `wget`, et dans un espace de travail Windows, le téléchargement échoue avec une erreur 500 et l'espace de travail ne se connecte jamais. Cette limite est propre à Cloud Run ; le module GKE ne s'exécute pas de la même manière (non testé).
- **Après une mise à jour, les espaces de travail ouverts peuvent être injoignables pendant un maximum de `timeout_seconds`** (300, cinq minutes). Leur connexion reste rattachée à l'ancienne copie de Coder jusqu'à ce que Cloud Run y mette fin, bien que la page indique déjà "connected". Augmenter cette limite prolonge cette attente ; la réduire provoque des coupures de terminaux plus fréquentes.
- **Chemin de santé.** Les sondes de démarrage (startup), de vivacité (liveness) et de disponibilité (readiness) ciblent `/healthz`, que Coder sert sans authentification avec un code HTTP 200 une fois le serveur opérationnel.

Vérification :

```bash
SERVICE_URL=$(gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)')
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/healthz"     # expect 200
curl -s "$SERVICE_URL/api/v2/buildinfo"                             # Coder version info
```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Coder sont listés ; toutes les autres entrées sont héritées de [App_CloudRun](App_CloudRun.md) avec son comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `coder` | Nom de base des ressources. Ne le modifiez pas après le premier déploiement. |
| `display_name` | `Coder` | Nom convivial affiché dans la console. |
| `application_version` | `latest` | Tag de release de Coder ; `latest` est associé à la version épinglée `v2.24.1` via l'ARG de build `CODER_VERSION`. Incrémentez cette valeur pour déclencher la construction d'une nouvelle image et d'une nouvelle révision. |
| `admin_email` | `admin@example.com` | E-mail de connexion du premier administrateur, créé avant qu'un nouveau site ne soit public. Sans effet sur un site qui compte déjà des utilisateurs. |

Tous les autres inputs suivent le comportement standard de App_CloudRun.

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `cpu_limit` | `2000m` | CPU par instance. |
| `memory_limit` | `4Gi` | Mémoire par instance ; Coder nécessite au moins 2 Gio pour un fonctionnement fiable. |
| `min_instance_count` | `1` | Garder ≥ 1 — les démons de provisionnement intégrés doivent rester chauds pour prendre en charge les builds d'espaces de travail. |
| `max_instance_count` | `1` | Garder à 1 — plus d'une instance est le mode haute disponibilité de Coder, qui nécessite une licence premium. |
| `cpu_always_allocated` | `true` | Facturation basée sur l'instance. Garder `true` — le sondage du provisionneur et les connexions des agents sont bloqués en cas de limitation basée sur les requêtes. Définir `false` uniquement pour une évaluation de l'interface utilisateur. |
| `container_port` | `3000` | Port HTTP de Coder (`CODER_HTTP_ADDRESS = 0.0.0.0:3000`). |
| `container_image_source` | `custom` | Requis — l'image amont ne contient pas le point d'entrée qui assemble l'URL de connexion à la base de données et l'URL d'accès. |
| `enable_cloudsql_volume` | `true` | Sidecar Cloud SQL Auth Proxy ; le point d'entrée se connecte toujours via TCP IP privée car le DSN de Coder sous forme d'URL ne peut pas transporter le chemin du socket. |
| `enable_image_mirroring` | `true` | L'image de base GHCR est mise en miroir dans Artifact Registry avant le build. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 5 — Accès et contrôle d'ingress {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Coder doit être accessible aux développeurs et aux agents d'espace de travail ; restreindre avec IAP ou Cloud Armor plutôt qu'avec un ingress interne uniquement. |
| `enable_iap` | `false` | Exiger la connexion Google devant l'authentification propre à Coder. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Configuration `CODER_*` supplémentaire (par exemple `CODER_OIDC_*` pour SSO, `CODER_ACCESS_URL` pour un domaine personnalisé). `CODER_HTTP_ADDRESS`, `CODER_TELEMETRY_ENABLE=false` et `CODER_VERBOSE=false` sont prédéfinis par `Coder_Common`. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager (par exemple, un secret client OIDC). |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupes 7 à 10 — Sauvegarde, CI/CD, SQL personnalisé, LB et CDN {#groups-710--backup-cicd-custom-sql-lb--cdn}

Comportement standard d'App_CloudRun — voir [App_CloudRun](App_CloudRun.md). Entrées clés : `backup_schedule`, `enable_backup_import`, `enable_cicd_trigger`, `enable_binary_authorization`, `enable_cloud_armor`, `application_domains`, `enable_cdn`.

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | Non requis — le plan de contrôle est sans état ; tout l'état réside dans PostgreSQL. |
| `nfs_mount_path` | `/home/coder/data` | Uniquement lorsque `enable_nfs=true`. Doit être un répertoire réel — jamais un sous-chemin de `/opt/coder`, qui est le **binaire** coder (un fichier) ; le monter par-dessus empêche le démarrage du conteneur. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Coder nécessite PostgreSQL 13+ — MySQL est rejeté lors d'une validation au moment du plan. |
| `db_name` | `coder` | Nom de la base de données PostgreSQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `coder` | Utilisateur de l'application. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64) ; les caractères spéciaux sont autorisés — le point d'entrée encode le mot de passe pour les URL. |

Tous les autres inputs suivent le comportement standard d'App_CloudRun.

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour utiliser le job `db-init` intégré (`postgres:15-alpine`). |
| `cron_jobs` | `[]` | Jobs récurrents déclenchés par Cloud Scheduler. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/healthz`, délai initial de 60s, 30 échecs | Seuil généreux (~8 min) pour la migration de schéma au premier démarrage sur une nouvelle instance Cloud SQL. |
| `liveness_probe` | HTTP `/healthz`, délai initial de 60s | Sonde de vivacité contre le point de terminaison de santé non authentifié de Coder. |
| `uptime_check_config` | désactivé, chemin `/` | Test de disponibilité Cloud Monitoring ; pointez-le sur `/healthz` lors de l'activation. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 21 — Redis / Groupe 22 — VPC-SC {#group-21--redis--group-22--vpc-sc}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Non requis — les sessions et la file d'attente de build résident dans PostgreSQL. |
| `enable_vpc_sc` | `false` | Application standard du périmètre — voir [App_CloudRun](App_CloudRun.md). |

---

## 5. Sorties {#5-outputs}

Retournées lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service (URL d'accès à Coder). |
| `service_location` | Région où s'exécute le service. |
| `stage_services` | URL de service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL du répartiteur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom / utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du premier administrateur (`admin_email`). |
| `database_host` / `database_port` | Point de terminaison / port de la base de données. |
| `storage_buckets` | Buckets Cloud Storage créés (inclut le bucket `storage`). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs d'installation. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation des audits et statut CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

Les validations au moment du plan dans `validation.tf` permettent de détecter en amont les pires combinaisons : ordre min/max des instances, Redis sans hôte, moteurs autres que PostgreSQL, et un sidecar proxy Cloud SQL avec `database_type = "NONE"`.

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur par défaut | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `database_type` | `POSTGRES_15` | Critique | Coder requiert PostgreSQL 13+ ; MySQL est rejeté au moment du plan. |
| `db_name` / `db_user` | Never | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `container_image_source` | `custom` | Critique | L'image amont ne peut pas assembler `CODER_PG_CONNECTION_URL` à partir des variables du socle `DB_*` — le serveur ne se connecte jamais à PostgreSQL. |
| `container_port` | `3000` | Critique | Doit correspondre à `CODER_HTTP_ADDRESS = 0.0.0.0:3000` ; une inéquation entraîne l'échec de chaque sonde de santé. |
| `cpu_always_allocated` | `true` | Élevé | Avec la facturation basée sur les requêtes, les démons du provisionneur en cours d'exécution sont bridés à ~0 entre les requêtes — les builds d'espaces de travail se bloquent silencieusement. |
| `min_instance_count` | `1` | Élevé | À `0`, le plan de contrôle passe à zéro et aucun provisioner n'interroge les files d'attente — les builds d'espaces de travail en attente patientent jusqu'à ce que la requête entrante suivante réveille une instance. |
| `memory_limit` | `4Gi` (≥ `2Gi`) | Élevé | En deçà de 2 Go, le serveur Go risque une erreur OOM lors des pics de build d'espaces de travail et des imports de modèles. |
| `application_version` | tag épinglé (ex. `v2.24.1`) | Élevé | Les tags GHCR de Coder sont préfixés par semantic versioning (`vX.Y.Z`) ; `latest` est mappé à un tag épinglé par le module — à remplacer uniquement par un vrai tag. |
| `startup_probe` chemin / délai | `/healthz`, 60s | Élevé | Pointer des sondes vers un chemin authentifié renvoie 401/403 et la révision ne devient jamais prête ; réduire le seuil interrompt les premiers démarrages au milieu de la migration. |
| `CODER_ACCESS_URL` (via `environment_variables`) | URL de service (auto) ou domaine personnalisé | Élevé | Une mauvaise URL d'accès rompt les connexions des agents d'espaces de travail et les URI de redirection OAuth — définissez-la explicitement en cas d'utilisation d'un domaine personnalisé en façade. |
| `enable_nfs` / `nfs_mount_path` | `false` / répertoire réel | Élevé | NFS n'est pas nécessaire ; s'il est activé, un montage sous `/opt/coder` masque le binaire Coder et le conteneur ne peut pas démarrer. |
| `enable_redis` | `false` | Moyen | Coder ne lit jamais Redis ; son activation provisionne un point de terminaison que rien n'utilise. |
| `enable_iap` / `enable_cloud_armor` | activer pour les équipes privées | Moyen | La propre connexion de Coder protège le site ; ceux-ci ajoutent une seconde barrière. IAP maintient également les espaces de travail et la commande `coder` à l'écart. |
| `enable_backup_import` | `false` sauf en cas de restauration | Moyen | Activer sans un `backup_file` valide provoque l'échec du job d'importation. |
| `backup_retention_days` | `7` (augmenter pour la prod) | Moyen | Trop court pour la rétention de conformité. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité du service, mise à l'échelle et concurrence, entrée (ingress) et répartition de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_CloudRun](App_CloudRun.md)**. La configuration d'application spécifique à Coder partagée avec la variante GKE est décrite dans **[Coder_Common](Coder_Common.md)**.

<!-- related-guides -->

## Guides connexes {#related-guides}

- [Lab pratique : Coder sur Cloud Run](../labs/Coder_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Coder sur GKE Autopilot](Coder_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Coder Common — Configuration d'application partagée](Coder_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [code-server sur Google Cloud Run](CodeServer_CloudRun.md), [Gitea sur Google Cloud Run](Gitea_CloudRun.md), [Hoppscotch sur Google Cloud Run](Hoppscotch_CloudRun.md) dans la solution **Environnements de développement Cloud**.
