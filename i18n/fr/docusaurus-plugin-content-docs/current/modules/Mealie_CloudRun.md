---
title: "Mealie sur Google Cloud Run"
description: "Documentation de configuration pour déployer Mealie sur Google Cloud Run avec le module RAD — variables, architecture, réseau et exploitation."
---

<!-- translated-from: docs/modules/Mealie_CloudRun.md @ 2ea88681 sha256:b9a26eaa1419 -->

# Mealie sur Google Cloud Run {#mealie-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Mealie_CloudRun.png" alt="Mealie sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Mealie est un gestionnaire de recettes et de menus open-source auto-hébergé, doté d'un backend FastAPI et d'un frontend Vue. Il propose l'importation automatique de recettes par URL ainsi qu'une interface utilisateur d'édition manuelle. Ce module déploie Mealie sur **Cloud Run v2** par-dessus le socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Mealie, ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour ce qui est des mécanismes communs à toutes les applications Cloud Run — identité du service, trafic entrant et répartition de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Mealie sur RAD et comparaison {#what-mealie-costs-on-rad-and-how-that-compares}

**Mealie sur le module Cloud Run de RAD coûte environ 68 $ par mois dans votre propre projet, sans abonnement par foyer.** RAD facture 40 crédits une seule fois par déploiement dans votre propre projet (36 crédits, soit 10 % de moins, dans un projet géré par RAD). Les builds sont inclus dans le prix. Mealie se déploie également sur GKE Autopilot pour environ 91 $ par mois — consultez le [guide GKE](Mealie_GKE.md) si vous avez besoin de l'exécuter sur cet environnement à la place. Si vous n'en avez besoin que de temps en temps, un projet géré par RAD peut être supprimé puis restauré dans un délai de 30 jours sans frais supplémentaires, ce qui ramène ce montant mensuel à quelques dollars — voir **Mettre en pause gratuitement**, ci-dessous.


### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD |
|---|---|---|
| Frais de module, une fois par déploiement | 40 crédits (4,00 $ au prix de la recharge) | 36 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (calendrier UTC) gratuites puis 2 crédits chacune, aucun frais pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients constituent une exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **68 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Facturé à l'heure en crédits ; RAD publie **61 crédits par jour**, soit environ 1 830 par mois (environ 183 $ au prix de la recharge) |
| Propriété | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes de budget ; vous obtenez l'accès à la console, et un solde minimum acheté est maintenu en réserve |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit leur montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans le cadre d'une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins sur une formule mensuelle. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet ; par conséquent, une seconde application n'ajoute pas de seconde base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix publics Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1 vCPU / 0,5 Go (scaleToZero) | 11 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, SSD de 10 Go | 51 $ |
| Cloud NAT et réseau | 5 $ |
| Cloud Storage (extensions, sauvegardes) | 1 $ |
| **Total** | **environ 68 $** |

### Comment se situe cette offre ? {#how-it-compares}

- **Plan to Eat**, un gestionnaire de recettes et de menus hébergé, coûte **5,95 $ par
  mois** (49 $ par an, soit environ 4,08 $ par mois en facturation annuelle) et couvre un seul foyer sur
  le Web, iPhone et Android.
- Le module Mealie de RAD coûte environ 68 $ par mois dans votre propre projet — ce qui est plus cher
  en valeur absolue qu'un abonnement unique à Plan to Eat pour un foyer. L'intérêt de RAD ici réside
  dans la propriété entière de vos données de recettes, sans enfermement propriétaire et avec un accès complet à l'API. Cette solution perd toutefois de son pertinence de manière isolée si un foyer recherche simplement un planificateur de repas bon marché — elle trouve tout de suite sa place aux côtés d'autres applications auto-hébergées s'exécutant déjà dans le même projet.
- Comparaison auto-hébergée : pour 1 vCPU / 0,5 Go avec une base de
  données Postgres, un droplet Hetzner CPX22 ou DigitalOcean 2 vCPU / 4 Go (~24 $/mois) est envisageable, mais vous devez gérer vous-même Postgres, les sauvegardes et les mises à niveau.


### Mettre en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Mealie s'exécute dans **un projet géré par RAD**, vous disposez d'une seconde option qui va
bien au-delà de la mise à l'échelle à zéro : **supprimer le projet entier et le restaurer dans les 30 jours pour
presque rien.** Cette approche convient bien mieux à un usage occasionnel de Mealie — pour une évaluation, un environnement de
démonstration, une charge de travail saisonnière ou intermittente — que de le faire tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, sera exploitable après sa restauration ; par conséquent, la restauration ne peut pas être considérée comme une méthode fiable pour récupérer un projet supprimé. Avant de procéder à une suppression, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application, et d'avoir stocké ces sauvegardes en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google
  de supprimer le projet. Google ne supprime pas immédiatement le projet : il le conserve,
  récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est généré pendant cette
  période d'attente. Contrairement à la suppression d'un seul module, cette opération ne détruit pas un à un la base de données, les machines virtuelles ou les ressources de calcul — c'est le projet tout entier, ainsi que tout ce qu'il contient, qui s'arrête simplement.
- **La restauration est une vérification, pas un rebuild.** Dans un délai de 30 jours, le propriétaire du projet peut
  le restaurer. RAD demande à Google d'annuler la suppression du projet et rattachche son compte de facturation, puis
  vous invite à exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu en ordre. Étant donné
  qu'aucun élément n'a été détruit individuellement, cette opération d'Update détecte les mêmes ressources déjà présentes — il
  s'agit d'une vérification et non d'un rebuild, et un Update ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Un mois d'utilisation occasionnelle peut donc ne coûter que quelques dollars, au lieu des 183 $ par mois nécessaires pour le maintenir en fonctionnement.**
  Déployez Mealie, utilisez-le pendant un certain temps, puis supprimez le projet. Restaurez-le la prochaine fois que vous en aurez besoin,
  confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois ainsi que le temps où il a réellement été actif.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), et
  vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement.
  La restauration est admise de la même manière que la création d'un nouveau projet : votre solde de crédits achetés doit toujours
  atteindre le seuil minimal du palier (100 crédits pour le palier sandbox auquel correspondent la plupart des évaluations). Google
  indique que la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.
- **Une réelle limite : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes et autres fichiers générés sont écrits dans
  un compartiment (bucket) situé à l'intérieur du projet, et ce compartiment ne conserve les objets supprimés que pendant 7 jours (suppression
  différée Cloud Storage, telle que configurée par le module). Ne comptez donc pas dessus une fois le projet supprimé — même
  si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Mealie et que vous souhaitez
  conserver ce travail, copiez une sauvegarde à l'extérieur (sur Google Cloud Drive ou dans un bucket hors du projet) avant de
  supprimer. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.


### Payez uniquement lorsque vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

L'option ci-dessus s'applique uniquement à un projet géré par RAD ; **dans votre propre projet, ou une fois que le
délai de 30 jours est écoulé, la seule façon d'arrêter de payer est de supprimer le déploiement et de le déployer
à nouveau lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) — 40 crédits (4,00 $) au total. La suppression permet de faire des économies
  uniquement si Mealie devait autrement rester inutilisé assez longtemps pour amortir ce coût de redéploiement
  par rapport à son propre coût d'exécution — soit environ **2 jours ou plus**, que ce soit dans votre propre projet
  (environ 2,26 $ par jour) ou dans un projet géré par RAD (61 crédits par jour).
- **La majeure partie du coût d'exécution est généralement partagée.** Dans le cas de Mealie, il s'agit de la base de données. Ces coûts ne s'arrêtent que lorsque plus rien d'autre dans le projet ne les utilise ; par conséquent, supprimer cette application alors qu'une autre partage le projet ne permet d'économiser que la part de calcul propre à cette application.
- **Conservez d'abord vos données.** Les sauvegardes nocturnes vont dans un bucket situé à l'intérieur du déploiement et sont
  supprimées avec lui. Veillez donc à copier la dernière sauvegarde vers l'extérieur avant la suppression si vous souhaitez la conserver.


### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient
  l'application dans son propre projet Google Cloud pour une durée de 15 minutes à 24 heures, dans le cadre d'un quota défini par
  le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application ainsi que ses données. Soit le formateur finance chaque emplacement, soit chaque participant paie pour son propre compte.
  Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un
  portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le solde du portefeuille s'épuise,
  la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de facture imprévue. À la fin, le
  partenaire transmet le projet et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par
carte bancaire, virement ou paiement mobile.


**Sources (8 octobre 2026) :** Prix publics Google Cloud issus de l'API Cloud Billing Catalog ; frais RAD et estimation des crédits journaliers sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restauration et les précisions concernant les objets Cloud Storage sans suppression différée ; [Plan to Eat](https://www.plantoeat.com/pricing/). Les prix sont sujets à modification ; consultez chaque source avant de vous fier à un montant.


## 1. Vue d'ensemble {#1-overview}

Mealie s'exécute sous la forme d'un conteneur unique FastAPI/Vue sur Cloud Run v2. Le déploiement
associe un ensemble restreint et ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | Cloud Run v2 | Service FastAPI, 1 vCPU / 512 Mio par défaut, scale-to-zero |
| Base de données | Cloud SQL pour PostgreSQL 15 | Mealie lit des variables d'environnement `POSTGRES_*` distinctes, et non un DSN construit |
| Stockage d'objets | Cloud Storage | Un bucket `data` est créé pour les images de recettes et monté automatiquement sur `/app/data` |
| Cache & file d'attente | aucun | Mealie n'a pas de dépendance envers Redis ou une file d'attente |
| Secrets | Secret Manager | Mot de passe de la base de données et mot de passe du premier administrateur |
| Trafic entrant | URL Cloud Run | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est le moteur standardisé.** `Mealie_Common` résout
  `database_type = "POSTGRES_15"` et définit explicitement `DB_ENGINE=postgres` —
  sinon, Mealie utilise SQLite intégré par défaut.
- **Pas de build de conteneur personnalisé.** Les variables d'environnement Postgres distinctes de Mealie ne nécessitent aucune construction de DSN,
  ce qui permet d'utiliser directement l'image préconstruite officielle
  (`ghcr.io/mealie-recipes/mealie`).
- **Compte administrateur par défaut, et non issu d'une première inscription.** Mealie ne permet pas au
  premier visiteur de s'enregistrer en tant qu'administrateur. Il crée `changeme@example.com`
  avec un mot de passe connu publiquement et ne dispose d'aucune variable d'environnement permettant d'en définir
  un autre. Le job d'installation `secure-admin` remplace ce mot de passe par un
  mot de passe généré avant que le site ne soit créé ou mis à jour. Il se trouve dans le secret
  Secret Manager désigné par la sortie `admin_password_secret`.
- **Les images de recettes sont conservées par persistance par défaut.** `Mealie_Common` déclare une
  entrée `gcs_volumes` qui monte le bucket GCS `data` au chemin
  `/app/data` de Mealie, de sorte que les images de recettes importées survivent au redémarrage d'une révision. Les données
  *texte* des recettes ne sont pas affectées, quel que soit le cas (stockées dans PostgreSQL).
- **Facturation basée sur les requêtes par défaut.** `cpu_always_allocated = false`,
  `min_instance_count = 0`. Le scraping par importation d'URL s'exécute de manière synchrone lors de la
  requête déclencheuse, il n'est donc pas affecté. Le planificateur de Mealie (webhooks de plans de repas
  toutes les 5 minutes, nettoyage quotidien, maintenance de la liste de courses et de la chronologie) se met en pause entre
  les requêtes, de sorte que les webhooks peuvent être en retard ou manqués. Pour un travail exécuté à l'heure, configurez
  `cpu_always_allocated = true` et `min_instance_count = 1` ; cela implique un
  conteneur toujours actif.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms des services et des ressources
sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Mealie {#a-cloud-run--the-mealie-service}

- **Console :** Cloud Run → sélectionnez le service pour accéder aux révisions, au trafic, aux journaux et aux
  métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence et la répartition
du trafic.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Mealie stocke toutes les recettes, les plans de repas et les données utilisateur dans une instance Cloud SQL pour
PostgreSQL 15 gérée, connectée de manière privée via le **Cloud SQL Auth Proxy**
sur un socket Unix. Lors du premier déploiement, un job d'initialisation crée la base de données
et l'utilisateur de l'application.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs et les
  métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

### C. Cloud Storage {#c-cloud-storage}

Un bucket `data` est provisionné automatiquement pour les images de recettes, et est monté
par défaut dans le conteneur sur `/app/data`.

- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~mealie"
  ```

### D. Secret Manager {#d-secret-manager}

- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~mealie"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

### E. Réseau et trafic entrant {#e-networking--ingress}

- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  ```

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Mealie {#3-mealie-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation exécute
  `create-db-and-user.sh` à l'aide de `postgres:15-alpine`, créant de manière idempotente
  le rôle et la base de données de l'application.
- **Migrations de schéma au démarrage.** Mealie applique ses propres migrations internes
  automatiquement à chaque démarrage.
- **Mot de passe du premier administrateur.** L'utilisateur est `changeme@example.com`. Lisez
  le mot de passe généré à l'aide de
  `gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"`.
  Seul le mot de passe connu publiquement est remplacé ; un mot de passe que vous choisissez
  n'est jamais modifié. Si la vérification n'est pas claire, le déploiement s'arrête avec une erreur.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent `/api/app/about` —
  l'endpoint d'information réel et non authentifié de Mealie.
- **Inspecter l'exécution du job :**
  ```bash
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls
les paramètres spécifiques ou notables pour Mealie sont répertoriés ; toutes les autres entrées sont
héritées de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `mealie` | Nom de base des ressources. |
| `application_version` | `latest` | Mealie publie un véritable tag `latest` — aucun réremappage nécessaire. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `container_image_source` | `prebuilt` | Aucun build personnalisé nécessaire — les variables d'environnement Postgres distinctes ne nécessitent aucune construction de DSN. |
| `container_port` | `9000` | Port par défaut natif de Mealie. |
| `cpu_always_allocated` | `false` | Facturation basée sur les requêtes. Le planificateur de Mealie se met en pause entre les requêtes, de sorte que les webhooks peuvent être en retard ou manqués ; configurez `true`, avec `min_instance_count = 1`, pour les exécuter à l'heure. |
| `min_instance_count` / `max_instance_count` | `0` / `1` | Valeur par défaut du passage à zéro (scale-to-zero). |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `storage_buckets` | un bucket `data` | Créé et monté automatiquement sur `/app/data` pour les images de recettes. |
| `gcs_volumes` | `[]` | Vide signifie « utiliser le propre montage `/app/data` de `Mealie_Common` » ; une liste non vide le remplace. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixé par `Mealie_Common`. |
| `db_host_env_var_name` | `POSTGRES_SERVER` | Fait un alias de la variable de plateforme `DB_HOST` vers le nom attendu par Mealie. |
| `db_user_env_var_name` | `POSTGRES_USER` | Fait un alias de `DB_USER`. |
| `db_password_env_var_name` | `POSTGRES_PASSWORD` | Fait un alias de `DB_PASSWORD`. |
| `db_name_env_var_name` | `POSTGRES_DB` | Fait un alias de `DB_NAME`. |
| `db_port_env_var_name` | `POSTGRES_PORT` | Fait un alias de `DB_PORT`. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` / `liveness_probe` | HTTP `/api/app/about` délai de 30 s | Les sondes ciblent l'endpoint d'information réel de Mealie. |

---

## 5. Sorties {#5-outputs}

| Sortie | Description |
|---|---|
| `service_name` / `service_url` | Nom du service Cloud Run et URL `run.app` par défaut. |
| `database_instance_name` / `database_name` / `database_user` / `database_host` / `database_port` | Détails de connexion Cloud SQL. |
| `storage_buckets` | Le bucket `data` pour les images de recettes. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe de changeme@example.com. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `application_database_name` / `application_database_user` | Définir une fois | Critique | Immuable après le premier déploiement ; renommer recrée la base de données/l'utilisateur et détruit toutes les données. |
| `container_image_source` | `prebuilt` (par défaut) | Élevé | `"custom"` déclenche un Cloud Build inutile sans Dockerfile dans ce module — le build échoue. |
| Mot de passe du premier administrateur (`changeme@example.com`) | Généré (`admin_password_secret`) | Moyen | Une sauvegarde restaurée à partir d'un site plus ancien peut réintroduire le mot de passe connu publiquement ; le déploiement suivant le remplace. |
| `gcs_volumes` pour les images de recettes | Laisser vide (utiliser le propre montage `/app/data` du module) | Moyen | `Mealie_Common` monte déjà le bucket `data` sur `/app/data`. Vos propres `gcs_volumes` y sont ajoutés. Seule une entrée portant le même nom le remplace ; si cette entrée ne couvre pas `/app/data`, les nouveaux fichiers vont vers le stockage temporaire et sont perdus au redémarrage suivant. Le texte des recettes n'est pas affecté. |
| Variables `db_*_env_var_name` | Laisser leurs valeurs par défaut spécifiques à Mealie | Critique | Les modifier ou les effacer rompt complètement la connexion Postgres de Mealie — il lit `POSTGRES_*` et non `DB_*`. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité du service, mise à l'échelle
et concurrence, trafic entrant et répartition de charge, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, sauvegardes et mise en miroir des images —, reportez-vous à
**[App_CloudRun](App_CloudRun.md)**. La configuration de l'application spécifique à Mealie
partagée avec la variante GKE est décrite dans
**[Mealie_Common](Mealie_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Mealie sur Cloud Run](../labs/Mealie_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase.
- [Mealie sur GKE Autopilot](Mealie_GKE.md) — la même application sur Kubernetes, pour les cas où vous avez besoin de l'autre cible de déploiement.
- [Mealie Common — Configuration d'application partagée](Mealie_Common.md) — la configuration partagée par les deux cibles de déploiement.
