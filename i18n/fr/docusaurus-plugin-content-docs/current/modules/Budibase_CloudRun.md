---
title: "Budibase sur Google Cloud Run"
description: "Référence de configuration pour déployer Budibase sur Google Cloud Run avec le module RAD — variables, architecture, réseau et exploitation."
---

<!-- translated-from: docs/modules/Budibase_CloudRun.md @ 2ea88681 sha256:6ef6d3e4b9e0 -->

# Budibase sur Google Cloud Run {#budibase-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Budibase_CloudRun.png" alt="Budibase on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

> **Budibase n'est plus proposé sur Cloud Run. Utilisez plutôt [Budibase sur GKE](Budibase_GKE.md).** Budibase conserve
> l'intégralité de sa base de données à l'intérieur du conteneur, et Cloud Run remplace les conteneurs : lors d'une mise à jour et à
> des moments qu'il choisit lui-même. Chaque remplacement efface l'ensemble des applications, des utilisateurs et des fichiers. Un **nouveau** déploiement
> de ce module est par conséquent refusé. Un déploiement **existant** peut toujours être supprimé, et sa mise à jour est interrompue
> jusqu'à ce que vous confirmiez avec `erase_data_on_update = true`. **Exportez vos données dès maintenant, avant toute autre chose :**
> consultez la section [Migrer un site existant vers GKE](#move-an-existing-site-to-gke).

Budibase est une plateforme low-code open source permettant de créer des outils internes, des applications
métier et des flux de travail à partir de vos données. Ce module déploie Budibase sur **Cloud Run v2**
sur la base du socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Budibase ainsi que sur la manière de les explorer et de les exploiter
depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité
du service, trafic entrant et répartition de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization,
VPC Service Controls, sauvegardes et cycle de vie du déploiement — consultez le
[guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Migrer un site existant vers GKE {#move-an-existing-site-to-gke}

Effectuez cette opération pendant que le site est encore en cours d'exécution. Ne le mettez pas à jour au préalable : une mise à jour pourrait effacer les données.

1. **Exporter.** Connectez-vous au site Cloud Run en tant qu'administrateur. Pour chaque espace de travail : ouvrez-le, allez dans
   **Settings** (paramètres), choisissez **Export workspace**, puis **Export latest edited workspace**. Laissez l'option **Export rows from
   internal tables** activée. Vous obtenez un fichier `.tar.gz` par espace de travail, contenant ses écrans,
   ses automatisations, ses tables, ses lignes et ses fichiers importés.
2. **Notez ce que l'exportation ne contient pas :** les utilisateurs et leurs rôles, ainsi que les paramètres de l'ensemble
   de l'installation tels que la messagerie et l'authentification unique (SSO). Vous devrez les saisir à nouveau sur le nouveau site.
3. **Déployez [Budibase_GKE](Budibase_GKE.md)** et créez son administrateur immédiatement.
4. **Importer.** Sur le nouveau site, créez un espace de travail à l'aide de **Import workspace** et sélectionnez le fichier. Répétez
   l'opération pour chaque fichier.
5. **Vérifiez** chaque espace de travail sur le nouveau site : ouvrez une table contenant des lignes et ouvrez un fichier importé. Définissez à nouveau
   les mots de passe des sources de données externes si une requête échoue.
6. **Supprimez le déploiement Cloud Run** uniquement après cette vérification. La suppression ne nécessite aucun paramètre de confirmation.

Si vous avez publié l'adresse de l'ancien site, communiquez la nouvelle à vos utilisateurs : elle change.

*Testé le 25/12/2026 avec Budibase 3.39.29, via les mêmes requêtes que celles envoyées par les pages : un espace de travail avec
une table, une ligne et un fichier importé, exporté sur Cloud Run et importé sur GKE, où la ligne et
le fichier étaient identiques. Les sources de données externes et les automatisations ne faisaient pas partie du test.*

---

## Ce que coûte Budibase sur RAD et comment cela se compare {#what-budibase-costs-on-rad-and-how-that-compares}

**Budibase sur le module Cloud Run de RAD coûte environ 232 $ par mois dans votre propre projet Google Cloud, sans frais de licence supplémentaires** — Budibase étant open source. Dans un projet géré par RAD pour vous, le même déploiement est facturé au compteur à hauteur de **113 crédits par jour** (environ 3 390 par mois, soit environ 339 $ au prix de la recharge). Vous pouvez également consulter le [guide GKE](Budibase_GKE.md) pour disposer d'une capacité toujours active répartie sur des pods. Si vous n'avez besoin de Budibase que de manière occasionnelle (études, démonstration, projet éphémère), un projet géré par RAD peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires, ce qui ramène ce montant mensuel à quelques dollars. Consultez la section **Le suspendre gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

Budibase étant open source, il n'y a pas de frais de licence. Vous payez pour trois éléments :

| | Dans un projet Google Cloud qui vous appartient | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 300 crédits (30 $ au prix de la recharge) | 270 crédits (10 % de réduction) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civils UTC) gratuites puis 2 crédits chacune, aucun frais en cas de suppression ou de build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients constituent une exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, soit environ **232 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Facturé au compteur par heure en crédits ; RAD publie **113 crédits par jour**, soit environ 3 390 par mois (environ 339 $ au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous bénéficiez d'un accès à la console, et un solde minimum acheté est maintenu en réserve |

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins sur une formule mensuelle. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une seconde application n'ajoute pas de seconde base de données.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix publics Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 4x vCPU / 8 Go (alwaysOn) | 226,05 $ |
| Cloud NAT et réseau | 5 $ |
| Cloud Storage (composants additionnels, sauvegardes) | 1 $ |
| **Total** | **environ 232 $** |

Ces prix sont identiques dans la région africa-south1 (Johannesburg).

- **Ce module s'exécute en continu par conception** — il n'y a pas d'option de mise à l'échelle à zéro (scale-to-zero) ici — de sorte que le chiffre Cloud Run ci-dessus suppose déjà qu'il est toujours actif.

### Comment cela se compare {#how-it-compares}

L'équipe de Budibase propose une offre hébergée, **Budibase Cloud** :

| Formule | Par mois | Notes |
|---|---|---|
| Pro | 19 $ | Formule cloud d'entrée de gamme |
| Premium | 49 $ | Plus de créateurs, crédits IA, rétention des journaux |
| Business | 299 $ | Limites plus élevées, davantage d'espaces de travail |
| Enterprise | Sur mesure | Contactez le service commercial |

Budibase Cloud facture selon le palier de la formule (créateurs, crédits IA, espaces de travail) et non selon la puissance de calcul réellement consommée par l'application, ce qui ne permet pas une comparaison directe avec le tableau ci-dessus — il s'agit de l'alternative officielle si vous préférez ne gérer aucune infrastructure. Le module de RAD exécute le même Budibase open source sur une infrastructure visible qui s'adapte à votre propre utilisation plutôt qu'aux limites de sièges ou de créateurs d'une formule.

### Le suspendre gratuitement : supprimer un projet géré par RAD, le restaurer lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Budibase s'exécute dans **un projet géré par RAD pour vous**, la suppression de l'ensemble du projet — plutôt que la suppression
de ce seul module — dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet. Google
le conserve, de manière récupérable, pendant 30 jours et, la facturation étant déjà dissociée, aucun frais n'est appliqué pendant cette
période d'attente. Contrairement à la suppression d'un module unique, cela ne supprime pas un à un Cloud SQL, une machine virtuelle ou la ressource de calcul : l'ensemble du projet s'arrête tout simplement.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions d'utilisation de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; par conséquent, la restauration ne peut pas être considérée comme un moyen garanti de récupérer un projet supprimé. Avant de procéder à la suppression, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **La restauration est une vérification, pas une reconstruction.** Dans un délai de 30 jours, le propriétaire du projet peut demander à Google d'annuler la suppression
  du projet et de rattacher son compte de facturation, puis d'exécuter **Update** (Mettre à jour) sur chaque déploiement pour confirmer
  que tout est revenu. Rien n'ayant été détruit individuellement, cette mise à jour retrouve les mêmes ressources
  déjà présentes, et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), effectuer la restauration
  vous-même dans un délai de 30 jours — passé ce délai, Google supprime définitivement le projet — et atteindre à nouveau
  le seuil d'admission du palier (100 crédits pour le palier bac à sable utilisé par la plupart des sessions d'étude ou de démonstration). Google indique que la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.
- **Une lacune réelle : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un seau (bucket) situé à l'intérieur du
  projet, et ce seau ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le
  module), ne comptez donc pas dessus une fois le projet supprimé — même si le projet
  lui-même reste récupérable pendant 30 jours. Copiez une sauvegarde vers l'extérieur (sur Google Drive ou dans un seau externe au projet) avant la suppression s'il y a des éléments à conserver ; pour une installation par défaut sans
  rien d'inestimable, cela n'a aucune importance.

Source : [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects).

### Ne payer que pendant l'utilisation : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois la période de restauration de 30 jours écoulée, la méthode pour cesser de payer consiste à
supprimer le déploiement et à le redéployer lorsque vous en avez besoin.

- **Le coût d'un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 300 crédits (30,00 $) au prix de la recharge. La suppression permet de réaliser des économies uniquement si Budibase devait autrement rester inutilisé pendant environ
  **3 jours ou plus** — dans votre propre projet, cela représente environ 7,74 $ par jour, et
  dans un projet géré par RAD, cela représente 113 crédits par jour.
- Le coût de fonctionnement de ce module lui est entièrement propre — aucun élément du tableau ci-dessus n'est partagé avec d'autres applications du projet, de sorte que la suppression de Budibase interrompt la totalité de ces coûts.
- **Conservez d'abord les données.** Les sauvegardes nocturnes sont envoyées dans un seau situé à l'intérieur du déploiement et sont supprimées avec lui ; par conséquent,
  copiez la dernière sauvegarde vers l'extérieur avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant dispose de l'application dans
  son propre projet Google Cloud pendant une durée de 15 minutes à 24 heures, dans la limite d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application ainsi que ses données. Soit
  le formateur finance l'ensemble des places, soit chaque participant paie pour son propre compte. Tout est supprimé à la fin de la
  session et les crédits non utilisés sont reversés au formateur.
- **Environnements gérés, pour le conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le solde du portefeuille faibli, la facturation s'interrompt et les données sont conservées, de sorte que personne ne reçoit de facture inattendue. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire,
virement ou paiement mobile.

**Sources (8 octobre 2026) :** Prix publics Google Cloud issus de l'API Cloud Billing Catalog ; frais RAD et estimation des crédits journaliers issus de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de pause/restauration et la mise en garde concernant le seau de sauvegarde ;
[Tarifs de Budibase Cloud](https://budibase.com/pricing/) ; les prix sont susceptibles d'évoluer, veuillez vérifier chaque source avant de vous baser sur un montant.

## 1. Vue d'ensemble {#1-overview}

Budibase s'exécute sous la forme d'un conteneur unique **tout-en-un** (all-in-one) sur Cloud Run v2. L'image officielle
`budibase/budibase` regroupe **CouchDB + MinIO + Redis** ainsi que les composants
applications/worker/proxy de Budibase et dessert le trafic HTTP sur le **port 80** — il n'y a pas de base de données gérée externe. Le déploiement connecte un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Conteneur unique tout-en-un, 4 vCPU / 8 Go par défaut ; s'exécute sous la forme d'**une seule** instance (min = max = 1) |
| Base de données | Aucune (CouchDB intégré) | `database_type = "NONE"` — CouchDB, MinIO et Redis s'exécutent tous à l'intérieur du conteneur |
| Stockage d'objets | Cloud Storage | Un seau de données provisionné automatiquement ; le stockage d'actifs propre à Budibase est le MinIO intégré |
| Cache et file d'attente | Redis intégré | S'exécute à l'intérieur du conteneur sur l'interface de bouclage (loopback) ; `enable_redis` est désactivé par défaut |
| Secrets | Secret Manager | Sept identifiants internes générés automatiquement et le mot de passe généré du premier administrateur, injectés en tant que variables d'environnement secrètes du service |
| Trafic entrant | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses utiles à connaître d'emblée :**

- **Cloud Run est éphémère et réservé aux démonstrations pour Budibase.** Tout l'état (documents CouchDB
  + objets MinIO) réside sur le chemin du conteneur `/data`, et **Cloud Run ne dispose pas de
  disque local persistant** — un redémarrage ou une nouvelle révision entraîne la perte du magasin de données. Pour un
  déploiement persistant, utilisez la [variante GKE](Budibase_GKE.md), qui monte un PVC bloc
  sur `/data`.
- **S'exécute sous la forme d'une instance unique.** `min_instance_count = 1` et `max_instance_count = 1`.
  Le conteneur tout-en-un conserve tout l'état localement, de sorte que plusieurs réplicas ne partageraient pas
  les données (scénario de cerveau éclaté ou split-brain). La mise à l'échelle à zéro supprimerait le magasin de données en cours d'exécution,
  la valeur minimale est donc fixée à 1.
- **`cpu_always_allocated = true`.** Le processeur est alloué en permanence afin que les processus d'arrière-plan
  CouchDB/MinIO/Redis intégrés continuent de fonctionner entre les requêtes ; maintenez cette option
  `true` avec `min_instance_count >= 1`.
- **Sept identifiants internes sont générés automatiquement** et stockés dans Secret
  Manager (`INTERNAL_API_KEY`, `JWT_SECRET`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`,
  `API_ENCRYPTION_KEY`, `REDIS_PASSWORD`, `COUCH_DB_PASSWORD`). Ils ne doivent jamais être
  pivotés après le premier démarrage — les données sur `/data` sont chiffrées avec ces clés et deviendraient
  illisibles en cas de modification.
- **L'administrateur existe avant l'ouverture du site.** Un nouveau site démarre avec
  l'administrateur `admin_email` et un mot de passe généré dans Secret Manager (sortie
  `admin_password_secret`), afin qu'aucun visiteur ne puisse se l'approprier.
- **Le port 80 est fixe.** Le proxy nginx de l'image tout-en-un dessert l'ensemble de l'application sur
  le port 80, de sorte que `container_port` et les sondes sont épinglés au port 80.
- **Aucune base de données externe ou job `db-init`.** Budibase provisionne automatiquement CouchDB et
  MinIO au premier démarrage ; `enable_cloudsql_volume` et `database_type` sont configurés par défaut
  sur désactivé/`NONE`.
- **Trafic entrant public par défaut.** `ingress_settings = "all"` afin que l'application soit joignable
  sur son URL `run.app` ; l'activation d'IAP place une authentification Google en amont.

---

## 2. Services Google Cloud et méthodes d'exploration {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms des services et des ressources sont
indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Budibase {#a-cloud-run--the-budibase-service}

Budibase s'exécute en tant que service Cloud Run v2. Comme il conserve tout l'état localement, il s'exécute
sous la forme d'une instance unique (min = max = 1) ; chaque déploiement crée une révision immuable.

- **Console :** Cloud Run → sélectionnez le service pour accéder aux révisions, au trafic, aux journaux et aux
  métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Consultez la section [App_CloudRun](App_CloudRun.md) pour en savoir plus sur la mise à l'échelle, la concurrence, l'environnement
d'exécution et la répartition du trafic.

### B. Magasin de données (CouchDB + MinIO intégrés) {#b-data-store-bundled-couchdb--minio}

Il n'y a **aucune instance Cloud SQL** — `database_type = "NONE"`. Le magasin de documents
CouchDB et le magasin d'objets MinIO de Budibase s'exécutent tous deux **à l'intérieur du conteneur** et persistent
sur `/data`. Sur Cloud Run, ce répertoire se trouve sur le système de fichiers éphémère du conteneur,
il ne survit donc pas à un redémarrage. Inspectez les services intégrés par le biais des variables d'environnement
et des journaux du conteneur plutôt que via une console de base de données gérée :

- **CLI :**
  ```bash
  # Confirm database_type=NONE and the bundled-service env in the running revision:
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

Pour un magasin de données persistant, utilisez la [variante GKE](Budibase_GKE.md) (PVC bloc sur `/data`).

### C. Cloud Storage {#c-cloud-storage}

Un seau **Cloud Storage** dédié (suffixe de nom `storage`) est provisionné
automatiquement. Le stockage d'actifs et de pièces jointes propre à Budibase est le MinIO intégré ; ce seau GCS
est disponible pour l'intégration du stockage au niveau du socle.

- **Console :** Cloud Storage → Buckets (Seaux).
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<data-bucket>/        # bucket name is in the Outputs
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour connaître les options GCS Fuse et CMEK.

### D. Redis (intégré) {#d-redis-bundled}

Redis s'exécute **à l'intérieur du conteneur tout-en-un** sur l'interface de bouclage et est authentifié à l'aide
de la clé `REDIS_PASSWORD` générée automatiquement. `enable_redis` est **désactivé par défaut** — n'activez pas
de Redis externe à moins d'externaliser délibérément le cache.

- **CLI :**
  ```bash
  # Verify the bundled Redis password secret is wired into the revision:
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)' | tr ',' '\n' | grep -i redis
  ```

### E. Secret Manager {#e-secret-manager}

Sept identifiants internes sont générés automatiquement et stockés dans Secret Manager,
puis injectés en tant que variables d'environnement secrètes du service : `INTERNAL_API_KEY`, `JWT_SECRET`,
`MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`, `API_ENCRYPTION_KEY`, `REDIS_PASSWORD` et
`COUCH_DB_PASSWORD`. Ils ne doivent jamais être pivotés après le premier démarrage. Un huitième secret, nommé par
la sortie `admin_password_secret`, contient le mot de passe du premier administrateur ; Budibase l'utilise
uniquement tant qu'aucun utilisateur n'existe.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~budibase"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les détails d'injection et
[Budibase_Common](Budibase_Common.md) pour identifier ce que protège chaque secret.

### F. Réseau et trafic entrant {#f-networking--ingress}

Le service est joignable par défaut sur son URL `run.app`. Un équilibreur de charge HTTPS
externe doté d'un domaine personnalisé, de Cloud CDN et de Cloud Armor peut être superposé ; les paramètres de trafic entrant
et le contrôle de la sortie VPC (egress) régissent la connectivité.

- **Console :** Cloud Run (URL du service) ; Network services (Services réseau) → Load balancing (Répartition de charge).
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les journaux des conteneurs sont acheminés vers Cloud Logging ; les métriques Cloud Run sont acheminées vers Cloud Monitoring,
avec des tests de disponibilité (uptime checks) et des politiques d'alerte optionnels.

- **Console :** Logging → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards / Alerting (Tableaux de bord / Alertes).
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Budibase {#3-budibase-application-behaviour}

- **Aucune initialisation de base de données externe.** Avec `database_type = "NONE"`, il n'y a pas de
  job `db-init`. Budibase provisionne automatiquement ses instances intégrées CouchDB et MinIO au premier démarrage
  à l'intérieur du conteneur. Seules les valeurs `initialization_jobs` fournies par l'utilisateur sont prises en compte.
- **L'état réside sur `/data` — et Cloud Run ne le persiste pas.** Les documents CouchDB
  et les objets MinIO sont écrits sur `/data` sur le système de fichiers éphémère du conteneur.
  Tout redémarrage ou nouvelle révision repart d'un magasin vide, considérez donc un déploiement Cloud Run
  de Budibase comme éphémère/réservé aux démonstrations et utilisez la variante GKE pour tout ce que vous
  avez besoin de conserver.
- **Les identifiants internes sont immuables après le premier démarrage.** Les sept secrets générés
  servent de clés pour les données sur `/data`. Modifier `API_ENCRYPTION_KEY` corrompt toutes
  les données stockées chiffrées ; modifier `JWT_SECRET` invalide toutes les sessions ; modifier les
  identifiants MinIO ou CouchDB rompt l'accès aux magasins d'objets ou de documents. Ne procédez au pivotement
  que lors d'une réinitialisation planifiée.
- **Première connexion.** Il n'y a aucun écran de configuration à compléter. Ouvrez l'URL du service, connectez-vous
  avec `admin_email` et le mot de passe issu du secret nommé par la sortie
  `admin_password_secret`, puis modifiez le mot de passe. Une nouvelle révision démarre avec un
  `/data` vide, de sorte que Budibase recrée l'administrateur, avec le mot de passe provenant de Secret
  Manager.
- **Chemin de santé.** La sonde de démarrage (startup probe) est de type **TCP** sur le port 80 (et non HTTP) : nginx lie
  le port en quelques secondes mais renvoie une erreur 502 tant que les services en amont intégrés CouchDB/MinIO/application
  n'ont pas terminé leur démarrage, de sorte qu'une vérification HTTP sur `/` échouerait pendant toute la fenêtre
  de démarrage des services en amont — la sonde TCP passe dès que nginx lie le port, permettant à la révision de devenir prête (Ready)
  pendant que les services en amont s'achèvent en arrière-plan (délai initial de 30 secondes, fenêtre de 40 tentatives
  avec une période de 15 secondes, soit environ 10 minutes au total). Les sondes de vivacité (liveness) et de disponibilité (readiness)
  sont de type HTTP sur la racine non authentifiée `/` ; la vivacité utilise
  un délai initial de 240 secondes pour couvrir la fenêtre post-démarrage où `/` renvoie encore des erreurs 502.
- **Instance unique uniquement.** Conservez `min_instance_count = max_instance_count = 1` ; le
  magasin de données est local au conteneur et ne peut pas être partagé entre plusieurs réplicas.
- **Vérifier la révision en cours d'exécution :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --project "$PROJECT" \
    --format='value(status.url)'
  gcloud run jobs list --project "$PROJECT" --region "$REGION"   # only user-supplied init jobs
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement de la même manière que sur la plateforme de déploiement. Seuls
les paramètres spécifiques ou notables pour Budibase sont répertoriés ; tous les autres paramètres d'entrée sont hérités
de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `budibase` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | `Budibase` | Nom explicite affiché dans la console. |
| `application_version` | `3.39.29` | Version (release) de Budibase à exécuter, sous la forme d'un tag exact de son image. `latest` désigne la version testée `v4.6.0`, afin qu'un site ne se modifie pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et appliquez. |
| `admin_email` | `admin@example.com` | Adresse e-mail de connexion du premier administrateur. Utilisée uniquement tant que le site ne comporte aucun utilisateur. |

Tous les autres paramètres d'entrée suivent le comportement standard d'App_CloudRun.

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `erase_data_on_update` | `false` | La mise à jour d'un site existant est interrompue tant que cette valeur n'est pas `true`. Ne l'activez que si vous acceptez de perdre l'ensemble des applications, utilisateurs et fichiers. |
| `container_port` | `80` | Le proxy nginx de l'image tout-en-un dessert l'ensemble de l'application sur le port 80 — doit rester sur 80. |
| `container_resources` | `4000m` / `8Gi` | Processeur (vCPU) et mémoire par instance ; les composants intégrés CouchDB/MinIO/Redis et la couche application nécessitent une mémoire généreuse — 4 Go provoquent des boucles de dépassement de mémoire (OOM-loops) sur Cloud Run gen2 (le répertoire inscriptible `/data` est comptabilisé dans la limite de mémoire), 8 Go constituent donc le minimum fiable. |
| `min_instance_count` | `1` | Conserver à 1 — une mise à l'échelle à zéro (scale-to-zero) supprimerait le magasin de données local. |
| `max_instance_count` | `1` | Conserver à 1 — le conteneur conserve tout l'état localement ; les réplicas ne partageraient pas les données. |
| `cpu_always_allocated` | `true` | Allouer le processeur en permanence pour que les services d'arrière-plan intégrés continuent de fonctionner entre les requêtes. |
| `execution_environment` | `gen2` | Gen2 recommandée. |
| `enable_cloudsql_volume` | `false` | Budibase n'utilise aucune base de données SQL externe. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image Budibase dans Artifact Registry. |

Tous les autres paramètres d'entrée suivent le comportement standard d'App_CloudRun.

### Groupe 5 — Accès et contrôle du trafic entrant {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Joignable par défaut sur l'URL `run.app`. |
| `enable_iap` | `false` | Exiger une authentification Google en amont de Budibase. |

Tous les autres paramètres d'entrée suivent le comportement standard d'App_CloudRun.

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires fusionnés dans le conteneur. Les valeurs principales (`BUDIBASE_ENVIRONMENT`, `SELF_HOSTED`, `COUCH_DB_USER`, `LOG_LEVEL`) sont définies automatiquement. |
| `secret_environment_variables` | `{}` | Correspondance entre variable d'environnement et nom de secret Secret Manager. Les sept identifiants internes sont injectés automatiquement — ne les définissez pas ici. |

Tous les autres paramètres d'entrée suivent le comportement standard d'App_CloudRun.

### Groupe 12 — Base de données sous-jacente {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Budibase intègre son propre CouchDB ; aucune base de données gérée externe n'est provisionnée. |

Tous les autres paramètres d'entrée suivent le comportement standard d'App_CloudRun.

### Groupe 21 — Cache Redis et file d'attente {#group-21--redis-cache--queue}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Redis s'exécute à l'intérieur du conteneur ; laissez désactivé sauf si vous externalisez le cache. |
| `redis_host` / `redis_port` / `redis_auth` | `""` / `6379` / `""` | Utilisé uniquement si un service Redis externe est activé. |

Tous les autres paramètres d'entrée suivent le comportement standard d'App_CloudRun.

**Clés après une restauration.** Une partie de ce que cette application conserve est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` le nomme) — `API_ENCRYPTION_KEY` : les clés d'API des utilisateurs et d'autres valeurs que Budibase stocke de manière chiffrée. Cette clé ne figure pas dans une sauvegarde. Chaque sauvegarde consigne une empreinte de celle-ci, et une restauration dans un site doté d'une autre clé s'interrompt avant de modifier quoi que ce soit et indique la marche à suivre. Conservez la valeur là où vous conservez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { API_ENCRYPTION_KEY = "..." }`. Une clé n'est générée que lors de la création du secret du site ; sur un site existant, le paramètre ne modifie rien. Détails : le guide App_CloudRun, section « Clés après une restauration » (Keys after a restore).

---

## 5. Sorties {#5-outputs}

Renvoyées en cas de déploiement réussi — le moyen le plus rapide de localiser et d'explorer les
ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région dans laquelle s'exécute le service. |
| `stage_services` | URL de service spécifiques aux environnements (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` / `database_name` / `database_user` | Renseigné uniquement si une base de données gérée est utilisée ; vide pour Budibase (`database_type = NONE`). |
| `database_password_secret` / `database_host` / `database_port` | Secret / point de terminaison / port de la base de données (inutilisé pour Budibase). |
| `storage_buckets` | Seaux Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de la surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms de tous les jobs d'initialisation fournis par l'utilisateur. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journaux d'audit et statut CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du premier administrateur (`admin_email`). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration par le biais du moteur de socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment du plan — un paramètre `container_port` hors limites, une quantité de CPU/mémoire invalide, un paramètre `database_type` qui ne correspond pas à une extension activée, une valeur `redis_port`/`backup_retention_days` hors limites. Une configuration invalide fait échouer l'étape de **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| Cloud Run comme plateforme | GKE pour la persistance | Critique | Cloud Run ne dispose d'aucun disque persistant — `/data` (l'ensemble des états CouchDB + MinIO) est perdu lors de tout redémarrage ou révision. N'utilisez Budibase_CloudRun que pour des démonstrations ou des évaluations. |
| `API_ENCRYPTION_KEY` (généré automatiquement) | Ne jamais pivoter après le premier démarrage | Critique | Le pivotement corrompt toutes les données stockées chiffrées — elles ne pourront plus être déchiffrées. |
| `MINIO_ACCESS_KEY` / `MINIO_SECRET_KEY` / `COUCH_DB_PASSWORD` (généré automatiquement) | Ne jamais pivoter après le premier démarrage | Critique | Le pivotement rompt l'accès aux magasins d'objets ou de documents intégrés basés sur `/data`. |
| `JWT_SECRET` (généré automatiquement) | Pivoter uniquement lors d'une fenêtre de maintenance | Élevé | Le pivotement invalide toutes les sessions utilisateur actives, forçant une reconnexion immédiate. |
| `max_instance_count` | `1` | Critique | Plusieurs instances fragmentent le magasin de données local — les réplicas ne partagent pas `/data` (cerveau éclaté / split-brain, perte de données). |
| `min_instance_count` | `1` | Élevé | La mise à l'échelle à zéro (scale-to-zero) supprime le magasin de données intégré en cours d'exécution. |
| `cpu_always_allocated` | `true` | Élevé | La facturation basée sur les requêtes bride le travail d'arrière-plan des composants intégrés CouchDB/MinIO/Redis à ~0 vCPU entre les requêtes. |
| `container_port` | `80` | Élevé | Le proxy nginx dessert l'application sur le port 80 ; tout autre port fait échouer les sondes et le service ne devient jamais prêt (Ready). |
| `database_type` | `NONE` | Élevé | La sélection d'un moteur externe provisionne une instance Cloud SQL inutilisée ; Budibase ne s'y connecte jamais. |
| `memory_limit` | `8Gi` | Élevé | 4 Go entraînent des boucles de dépassement de mémoire (OOM-loops avec redémarrage de l'instance toutes les ~60 s) — le répertoire inscriptible `/data` (état CouchDB/MinIO/Redis) réside en mémoire sur Cloud Run gen2 et est comptabilisé dans la limite ; 8 Go constituent le minimum fiable. |
| Premier administrateur | Se connecter en tant que `admin_email` et modifier le mot de passe généré | Moyen | Le mot de passe reste lisible dans Secret Manager pour toute personne ayant accès aux secrets du projet tant qu'il n'est pas modifié dans Budibase. |
| `enable_iap` | Activer pour les déploiements privés | Moyen | Sans IAP ni pare-feu applicatif (WAF), l'interface utilisateur est joignable publiquement sur l'URL `run.app`. |

---

Pour en savoir plus sur les comportements du socle mentionnés tout au long de ce document — identité du service, mise à l'échelle
et concurrence, trafic entrant et répartition de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir
d'images — consultez **[App_CloudRun](App_CloudRun.md)**. La configuration de l'application spécifique à Budibase
partagée avec la variante GKE est décrite dans **[Budibase_Common](Budibase_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Budibase sur Cloud Run](../labs/Budibase_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Budibase sur GKE Autopilot](Budibase_GKE.md) — la variante à utiliser : elle conserve les données sur un disque.
- [Budibase Common — Shared Application Configuration](Budibase_Common.md) — la configuration partagée par les deux cibles de déploiement.
