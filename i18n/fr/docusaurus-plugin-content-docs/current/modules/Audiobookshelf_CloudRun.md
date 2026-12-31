---
title: "Audiobookshelf sur Google Cloud Run"
description: "Référence de configuration pour déployer Audiobookshelf sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Audiobookshelf_CloudRun.md @ 3ab7d334 sha256:f448c64fed85 -->

# Audiobookshelf sur Google Cloud Run {#audiobookshelf-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Audiobookshelf_CloudRun.png" alt="Audiobookshelf sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Audiobookshelf est un serveur de livres audio et de podcasts auto-hébergé : il organise votre bibliothèque audio, diffuse le contenu vers l'interface web et les applications mobiles officielles, et synchronise la progression d'écoute de chaque utilisateur. Ce module déploie Audiobookshelf sur **Cloud Run v2** au-dessus du module socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Audiobookshelf et sur la manière de les explorer et de les exploiter depuis la Google Cloud Console et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité du service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du module socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Audiobookshelf sur RAD, et comment cela se compare {#what-audiobookshelf-costs-on-rad-and-how-that-compares}

**Audiobookshelf sur le module Cloud Run de RAD coûte environ 19 $ US par mois dans un projet que vous possédez, sans frais de licence pour le logiciel lui-même.** RAD facture des frais de module uniques de 40 crédits (4 $ US au prix de la recharge) dans un projet que vous possédez, et 36 crédits (10 % de moins) dans un projet géré par RAD. Si Audiobookshelf doit fonctionner en continu sur plusieurs pods ou à côté d'autres charges de travail Kubernetes, consultez plutôt le [guide GKE](Audiobookshelf_GKE.md). Les chiffres sont valables au 8 octobre 2026 ; les sources sont listées à la fin de cette section.

Si vous n'en avez besoin qu'occasionnellement — pour préparer une certification, une démo, un besoin saisonnier — un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, de sorte que les quelque 19 $ US par mois deviennent presque rien. Voir **Mettez-le en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

Vous payez pour trois choses :

| | Dans un projet Google Cloud que vous possédez | Dans un projet que RAD gère pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 40 crédits (4 $ US au prix de la recharge) | 36 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés pour le temps de build à la minute | Idem |
| Coût de fonctionnement Google Cloud | Facturé par Google à votre propre compte de facturation, environ 19 $ US par mois pour la configuration par défaut (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **17 crédits par jour**, soit environ 510 par mois (environ 51 $ US au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ US pour une recharge unique, et moins avec un plan mensuel.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1x vCPU / 1 GiB (chaud) | 13,14 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| **Total** | **environ 19 $ US** |

### Comment cela se compare {#how-it-compares}

- **Aucun concurrent SaaS de marque n'est une correspondance parfaite pour Audiobookshelf, donc la comparaison honnête est un simple serveur auto-géré.** C'est une charge de travail plus petite qu'un VPS standard de 2 vCPU, donc le faire fonctionner vous-même sur une classe moins chère et plus petite qu'un Hetzner CPX22 ou un DigitalOcean 2 vCPU/4 Go Droplet (tous deux environ 24 $/mois) ferait l'affaire, pour nettement moins que cela.
- **RAD n'est pas moins cher qu'un VPS nu en termes d'argent, et n'essaie pas de l'être.** Ce que RAD ajoute pour un prix similaire est une base de données gérée, Secret Manager pour les identifiants, et une surveillance que vous auriez autrement à configurer, patcher et sauvegarder vous-même.
- **Le temps de l'administrateur est le coût réel qu'un VPS ne montre pas.** Les correctifs de sécurité, les sauvegardes et les mises à niveau de version sur un serveur nu sont un travail que quelqu'un doit continuer à faire ; les services gérés de RAD absorbent cela.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Audiobookshelf s'exécute dans **un projet géré pour vous par RAD**, vous disposez d'une option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer l'intégralité du projet et le restaurer dans les 30 jours pour un coût quasi nul.** Cette approche convient bien mieux à un usage occasionnel — révision d'une certification, démonstration, besoin saisonnier — que l'exécution en continu d'Audiobookshelf.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration. Par conséquent, la restauration ne peut pas être considérée comme un moyen fiable de récupérer un projet supprimé. Avant toute suppression, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application, et d'avoir stocké ces sauvegardes en dehors du projet. Si la restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet. Google ne le supprime pas immédiatement : le projet est conservé et récupérable pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est engendré pendant cette période. Contrairement à la suppression d'un seul module, cette opération ne détruit pas la base de données, les machines virtuelles ou les ressources de calcul une par une : le projet entier est simplement mis en pause, et rien n'est facturé entre-temps.
- **La restauration est une vérification, pas une reconstruction.** Dans un délai de 30 jours, seul le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et de réassocier son compte de facturation, puis vous invite à lancer **Update** (Mettre à jour) sur chaque déploiement pour confirmer que tout est revenu en ordre. Étant donné qu'aucun élément n'a été détruit individuellement, cette mise à jour retrouve les mêmes ressources déjà en place : il s'agit d'une vérification et non d'une reconstruction, et une mise à jour ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Prérequis.** Vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez effectuer vous-même la restauration dans les 30 jours (passé ce délai, Google supprime définitivement le projet), et la restauration est traitée comme la création d'un nouveau projet. Votre solde de crédits achetés doit donc toujours respecter le plancher du palier (100 crédits pour le palier bac à sable, que la plupart des utilisateurs emploient pour les études et les démos, suffisent). Selon Google, la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Une lacune importante : les sauvegardes ne survivent pas.** Tout ce qu'Audiobookshelf écrit dans un compartiment (bucket) de sauvegarde à l'intérieur du projet ne doit pas être considéré comme garanti une fois le projet supprimé, même si le projet lui-même reste récupérable pendant 30 jours — ce compartiment ne conserve les objets supprimés que pendant 7 jours (conformément à la suppression douce de Cloud Storage configurée par le module). Toute personne ayant personnalisé le déploiement et souhaitant conserver son travail doit copier une sauvegarde en lieu sûr (sur Google Drive ou dans un compartiment situé hors du projet) avant de procéder à la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

C'est la solution de repli pour un projet que vous possédez, ou une fois que la fenêtre de restauration de 30 jours ci-dessus est passée : **supprimez le déploiement, et redéployez-le lorsque vous en aurez à nouveau besoin.**

- **Ce que coûte un redéploiement.** Les frais de module à nouveau (les builds sont inclus) : 40 crédits (4,00 $ US) dans votre propre projet, ou 36 crédits dans un projet géré par RAD, car RAD reconstruit les ressources à partir de zéro. La suppression permet d'économiser de l'argent une fois qu'Audiobookshelf resterait inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son propre coût de fonctionnement — environ 7 jours ou plus dans votre propre projet (0,64 $ US/jour) ou 3 jours ou plus dans un projet géré par RAD (17 crédits/jour).
- **Conservez d'abord vos données.** Tout ce qu'Audiobookshelf écrit dans un bucket de sauvegarde à l'intérieur du déploiement est supprimé avec lui — copiez la dernière sauvegarde (vers Google Drive, ou un bucket que vous conservez) avant de supprimer si vous voulez la conserver.
- **RAD ne recrée pas un déploiement supprimé pour vous.** Vous saisissez à nouveau les paramètres lorsque vous redéployez.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant dispose d'Audiobookshelf dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute Audiobookshelf pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est interrompue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing Catalog ; frais de RAD et estimation des crédits quotidiens de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restauration. Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Audiobookshelf s'exécute sous la forme d'un conteneur Node.js sur Cloud Run v2. Chose inhabituelle dans ce catalogue, il ne nécessite **aucune base de données externe et aucun Redis**, et son unique secret est le mot de passe du premier administrateur — l'empreinte de déploiement est volontairement réduite :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Service Node.js, 1 vCPU / 1 Go par défaut, épinglé à une seule instance |
| Base de données | Aucune | Audiobookshelf intègre sa propre base de données SQLite sous `/data/config` — pas de Cloud SQL |
| État persistant | Cloud Storage (GCS FUSE) | Un bucket `storage` dédié monté sur `/data` (gen2 requis) |
| Image de conteneur | Cloud Build + Artifact Registry | Enveloppe légère construite `FROM ghcr.io/advplyr/audiobookshelf` et mise en miroir dans votre registre |
| Secrets | Secret Manager | Mot de passe généré du premier administrateur, `admin` |
| Trafic entrant | URL Cloud Run / Cloud Load Balancing | **Par défaut sur `all`** (Internet public) ; équilibreur de charge HTTPS externe en option |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Pas de base de données externe.** `database_type = "NONE"` et `enable_cloudsql_volume = false` sont définis par `Audiobookshelf_Common` ; Audiobookshelf crée et migre sa base de données SQLite interne au premier démarrage. Aucun job `db-init` ne s'exécute.
- **Un seul montage persistant couvre tout.** `CONFIG_PATH = /data/config` (base de données SQLite + configuration de l'application) et `METADATA_PATH = /data/metadata` (illustrations de couverture, métadonnées en cache) sont tous deux redirigés sous `/data`, adossé à un bucket GCS provisionné automatiquement et monté via GCS FUSE. La perte de ce bucket entraîne la perte de tout l'état d'Audiobookshelf.
- **Où conserver les fichiers audio.** Un nouveau site comporte deux bibliothèques, **Audiobooks** dans `/data/audiobooks` et **Podcasts** dans `/data/podcasts`. Pour une autre bibliothèque, choisissez un dossier sous `/data` ou sur un volume de votre choix. Les fichiers situés ailleurs disparaissent après le redémarrage suivant, bien que les livres restent dans la liste. Les dossiers `/audiobooks` et `/podcasts` du propre guide d'Audiobookshelf sont par conséquent refusés (« Invalid folder directory »), à moins d'y monter un volume.
- **Instance unique.** `min_instance_count = 1` et `max_instance_count = 1` — une bibliothèque SQLite partagée doit être desservie par un seul rédacteur à la fois. N'augmentez pas le maximum.
- **Le trafic entrant est configuré par défaut sur `all`.** L'URL `run.app` est accessible publiquement depuis un navigateur dès le départ, ce qui correspond à la valeur par défaut de la fondation `App_CloudRun`. Définissez `ingress_settings = "internal"` (ou placez l'équilibreur de charge en amont du service) pour restreindre l'accès au réseau VPC uniquement.
- **Image personnalisée (enveloppe légère).** Cloud Build encapsule l'image amont `ghcr.io/advplyr/audiobookshelf` pour la mettre en miroir dans Artifact Registry. Le Dockerfile lit l'argument de build `AUDIOBOOKSHELF_VERSION` spécifique à l'application ; `application_version = "latest"` résout vers le `2.39.0` épinglé.
- **L'administrateur existe avant que le site ne soit accessible.** Un nouveau site démarre avec l'utilisateur **root** `admin` et un mot de passe généré dans Secret Manager (sortie `admin_password_secret`), afin qu'aucun visiteur ne puisse se l'approprier. Un site existant conserve ses comptes et mots de passe ; pour celui-ci, ce secret n'est pas utilisé.
- **Les sondes de santé ciblent `/healthcheck`**, l'endpoint 200 non authentifié d'Audiobookshelf (démarrage : délai initial de 15 s, 55 échecs autorisés ; vivacité : délai de 30 s, 3 échecs).
- **Pas de Redis.** `enable_redis` est explicitement forcé à `false` dans l'appel de fondation.
- **Un seul conteneur utilise les données à la fois.** L'application conserve ses données dans un fichier que deux conteneurs ne doivent pas utiliser en même temps. Un petit conteneur supplémentaire (`rad-one-owner`) s'en charge. Lors d'une mise à jour, le nouveau conteneur attend que l'ancien se soit arrêté, de sorte que le site est brièvement inaccessible (environ 20 à 45 secondes pour les applications mesurées). Au plus un conteneur s'exécute, également avec un `max_instance_count` plus élevé. Si une mise à jour échoue, l'ancienne version continue de s'exécuter ou récupère les données. La **première** mise à jour d'un site antérieur à ce changement est plus longue : environ 7 minutes, le site étant inaccessible pendant environ 2 minutes, en deux parties. Ne définissez pas manuellement la mise à l'échelle à plus d'un conteneur, ne répartissez pas les visiteurs entre deux versions et ne revenez pas à une version dépourvue du conteneur supplémentaire. Avec `min_instance_count = 0`, le site peut prendre jusqu'à environ 4 minutes pour répondre après une sortie de veille, environ 1 fois sur 3 ; consultez le guide App_CloudRun.

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de services et de ressources sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Audiobookshelf {#a-cloud-run--the-audiobookshelf-service}

Audiobookshelf s'exécute comme un service Cloud Run v2 épinglé à une seule instance. Chaque déploiement crée une révision immuable ; le trafic se déplace vers la plus récente et saine.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les logs et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud Storage — le bucket d'état `/data` {#b-cloud-storage--the-data-state-bucket}

Tout l'état d'Audiobookshelf — la base de données SQLite, la configuration de l'application, les illustrations de couverture et les métadonnées mises en cache — réside sous `/data`, sauvegardé par un bucket **Cloud Storage** dédié (suffixe `storage`) monté dans le conteneur via **GCS FUSE**. L'environnement d'exécution gen2 est requis pour les montages FUSE. Des buckets multimédias supplémentaires (par exemple, une bibliothèque de livres audio en lecture seule) peuvent être attachés via `gcs_volumes`.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<storage-bucket>/          # bucket name is in the Outputs
  gcloud storage ls gs://<storage-bucket>/config/   # SQLite DB + app config
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les options de montage GCS Fuse et CMEK.

### C. Cloud Build et Artifact Registry — l'image de conteneur {#c-cloud-build--artifact-registry--the-container-image}

Le module construit une image wrapper légère `FROM ghcr.io/advplyr/audiobookshelf:${AUDIOBOOKSHELF_VERSION}` via Cloud Build et la stocke dans l'Artifact Registry du locataire, isolant les déploiements des limites de débit du registre amont et épinglant la version.

- **Console :** Cloud Build → Historique ; Artifact Registry → Dépôts.
- **CLI :**
  ```bash
  gcloud builds list --project "$PROJECT" --limit 5
  gcloud artifacts docker images list \
    "$REGION-docker.pkg.dev/$PROJECT/<repo>/audiobookshelf" --project "$PROJECT"
  ```

### D. Secret Manager {#d-secret-manager}

Audiobookshelf lui-même n'a pas besoin de secrets injectés — il n'y a pas de mot de passe de base de données, de clé maîtresse ou de secret JWT. Secret Manager reste disponible pour tout `secret_environment_variables` personnalisé que vous ajoutez.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  ```

### E. Réseau et ingress {#e-networking--ingress}

Par défaut `ingress_settings = "all"` — le service est publiquement accessible, correspondant à la valeur par défaut du socle `App_CloudRun`. Définissez `ingress_settings = "internal"` pour restreindre le service aux appelants à l'intérieur du VPC, ou activez l'équilibreur de charge HTTPS externe (`enable_cloud_armor`) avec un domaine personnalisé pour une configuration frontale.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les logs des conteneurs sont envoyés à Cloud Logging ; les métriques Cloud Run sont envoyées à Cloud Monitoring, avec un test de disponibilité facultatif (désactivé par défaut — il ne peut réussir que sur un point de terminaison publiquement accessible) et des stratégies d'alerte.

- **Console :** Logging → Explorateur de logs ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Audiobookshelf {#3-audiobookshelf-application-behaviour}

> **Les derniers changements précédant un plantage peuvent être manquants.** La base de données en direct, avec sa bibliothèque, ses utilisateurs et la progression des écoutes, réside dans un bucket Cloud Storage. De par son format de fichier, elle devrait y enregistrer chaque modification immédiatement, comme le fait Chroma, où huit copies du bucket n'ont rien manqué. Cela n'a pas été mesuré sur cette application. La sauvegarde nocturne récupère toutes les parties de la base de données telles qu'elles se présentaient à un instant donné, puis ouvre et vérifie cette copie (jusqu'à 1 Go de bases de données). Pour un travail que vous ne pouvez pas refaire, utilisez [Audiobookshelf_GKE](Audiobookshelf_GKE.md), qui conserve par défaut la base de données sur son propre disque.

- **Premier démarrage autonome.** Lors de son premier démarrage, Audiobookshelf crée sa base de données SQLite et la structure de ses répertoires sous `CONFIG_PATH`/`METADATA_PATH` — aucun job d'initialisation, job de migration ou provisionnement de base de données n'est impliqué. Étant donné que les deux chemins se trouvent sous le point de montage persistant `/data`, la base de données survit aux déploiements de révisions, aux mises à niveau de versions et aux événements de mise à l'échelle.
- **Première connexion.** Ouvrez l'URL du service (`/`) et connectez-vous en tant que `admin` avec le mot de passe provenant du secret nommé par la sortie `admin_password_secret`, puis modifiez-le dans l'interface utilisateur. Le secret n'est lu que tant que le site n'a pas d'administrateur : un mot de passe modifié dans l'interface utilisateur n'est pas réécrit, et la modification du secret ne modifie pas l'application. Si le conteneur ne peut pas déterminer s'il y a un administrateur, il s'arrête et redémarre au lieu d'ouvrir le site. Les jetons d'API sont générés dans l'interface web.
- **Écrivain unique.** SQLite sur un montage FUSE partagé tolère exactement un écrivain. Le module épingle `min_instance_count = 1` / `max_instance_count = 1` ; l'exécution de réplicas sur le même `/data` risque de corrompre la base de données.
- **Point de terminaison de santé.** `/healthcheck` renvoie le code HTTP 200 sans authentification une fois que le serveur est prêt ; il prend en charge la sonde de démarrage (délai initial de 15 s, jusqu'à environ 565 s de battement), la sonde de vivacité et le test de disponibilité optionnel. L'interface web se trouve à l'adresse `/`.
- **Avertissement concernant la latence de GCS FUSE.** Un serveur multimédia a idéalement besoin d'un stockage par blocs pour sa base de données SQLite et ses analyses de bibliothèque. GCS FUSE convient pour une utilisation légère à modérée ; pour les bibliothèques volumineuses ou de production, préférez `Audiobookshelf_GKE`, qui monte un véritable PVC de type bloc sur `/data`.
- **CLI de vérification :**
  ```bash
  SERVICE=$(gcloud run services list --project "$PROJECT" --region "$REGION" \
    --filter="metadata.name~audiobookshelf" --format="value(metadata.name)" --limit=1)
  URL=$(gcloud run services describe "$SERVICE" --project "$PROJECT" --region "$REGION" \
    --format="value(status.url)")
  curl -s -o /dev/null -w "%{http_code}\n" "$URL/healthcheck"   # expect 200 (ingress "all")
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Audiobookshelf sont listés ; toute autre entrée est héritée de [App_CloudRun](App_CloudRun.md) avec son comportement standard.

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
| `support_users` | `[]` | Adresses e-mail autorisées à accéder au projet et aux alertes de surveillance. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `audiobookshelf` | Nom de base pour les ressources. Ne le modifiez pas après le premier déploiement. |
| `application_version` | `latest` | Tag d'image ; `latest` compile la version épinglée `2.39.0`. Modifiez cette valeur pour déclencher un nouveau build et un nouveau déploiement. |

Tous les autres inputs suivent le comportement standard de App_CloudRun.

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `cpu_limit` | `1000m` | CPU par instance. Les analyses de bibliothèque et le travail de métadonnées intégrées sont liés au CPU — augmentez la taille pour les importations importantes. |
| `memory_limit` | `1Gi` | Mémoire par instance ; augmentez la taille pour les grandes bibliothèques. |
| `min_instance_count` | `1` | Maintient une instance chaude ; l'état SQLite est sur GCS donc `0` est sûr pour les données mais ajoute des démarrages à froid. |
| `max_instance_count` | `1` | **Gardez à 1** — une bibliothèque SQLite, un écrivain. |
| `container_port` | `80` | Port HTTP d'Audiobookshelf (`PORT=80` est injecté pour correspondre). |
| `execution_environment` | `gen2` | Requis pour le montage GCS FUSE `/data`. |
| `enable_cloudsql_volume` | `false` | Pas de Cloud SQL — conservez `false`. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image amont dans Artifact Registry. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 5 — Accès et réseau {#group-5--access--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Public par défaut. Définissez `internal` (ou utilisez l'équilibreur de charge) pour restreindre l'interface web et les applications mobiles à un accès uniquement VPC. |
| `enable_iap` | `false` | Exiger la connexion Google via Identity-Aware Proxy. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Fusionné sur les valeurs par défaut du module `CONFIG_PATH=/data/config`, `METADATA_PATH=/data/metadata`. Aucune valeur par défaut `PORT` n'est définie — Audiobookshelf écoute sur le `$PORT` auto-injecté de Cloud Run, et une variable d'environnement `PORT` fournie par l'utilisateur est un nom réservé que la plateforme rejette. Ne modifiez pas les deux chemins après le premier démarrage. |
| `secret_environment_variables` | `{}` | Mappage de var d'env → nom de secret Secret Manager (aucun requis par Audiobookshelf). |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 7 — Sauvegarde et maintenance {#group-7--backup--maintenance}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). Comme il n'y a pas de base de données, le job `SERVICE-files-export` copie le bucket de données vers `files/storage/` du bucket de sauvegardes. |
| `backup_retention_days` | `7` | Rétention ; à augmenter pour la production. |
| `enable_backup_import` / `backup_source` / `backup_uri` / `backup_format` | off / `gcs` / `""` / `tar` | Restauration lors du déploiement, uniquement dans un **nouveau** site : le job `SERVICE-files-import` recopie le bucket de données depuis `files/storage/` du bucket de sauvegardes, et ce uniquement vers un bucket qui ne contient aucun fichier (sur un site en cours d'exécution, il s'arrête avec une erreur et ne modifie rien). Il n'y a pas d'archive, le paramètre du fichier de sauvegarde peut donc rester sur sa valeur par défaut ; copiez d'abord le dossier `files/` de l'ancien site dans le nouveau bucket de sauvegardes. Voir *Un site qui a uniquement des buckets* dans [App_CloudRun](App_CloudRun.md). *Lu à partir du code ; non exécuté en direct.* |

Tous les autres inputs suivent le comportement standard d'App_CloudRun.

### Groupe 8 — CI/CD et Binary Authorization {#group-8--cicd--binary-authorization}

Intégration standard Cloud Build / Cloud Deploy d'App_CloudRun — voir [App_CloudRun](App_CloudRun.md). Inputs clés : `enable_cicd_trigger`, `github_repository_url`, `github_token`, `enable_cloud_deploy`, `enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 9 — SQL personnalisé {#group-9--custom-sql}

`enable_custom_sql_scripts` et ses compagnons ne sont **pas applicables** — Audiobookshelf n'a pas de base de données SQL. Laissez-les à leurs valeurs par défaut.

### Groupe 10 — Domaine, CDN, Cloud Armor et rétention d'images {#group-10--domain-cdn-cloud-armor--image-retention}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` / `application_domains` / `enable_cdn` | off / `[]` / `false` | Équilibreur de charge HTTPS externe avec WAF, domaine personnalisé et CDN — la méthode recommandée pour exposer Audiobookshelf publiquement. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | `7` / `true` / `30` | Politique de nettoyage d'Artifact Registry. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Le bucket `/data` `storage` est provisionné automatiquement — laissez-le activé. |
| `gcs_volumes` | `[]` | Montages GCS FUSE supplémentaires, par exemple un bucket de bibliothèque multimédia en lecture seule. Le bucket `storage` à `/data` est toujours ajouté. |
| `enable_nfs` | `false` | Montage Filestore facultatif ; non nécessaire pour la disposition par défaut. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 12 — Backend de base de données {#group-12--database-backend}

`database_type` est fixé à `NONE` par `Audiobookshelf_Common` ; les entrées de base de données restantes (`database_password_length`, paramètres de rotation, `db_*_env_var_name`) sont transmises uniquement pour la compatibilité avec le socle et n'ont aucun effet.

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Pas de job d'initialisation par défaut — Audiobookshelf s'initialise lui-même. Fournissez des jobs uniquement pour des tâches ponctuelles personnalisées. |
| `cron_jobs` | `[]` | Jobs récurrents déclenchés par Cloud Scheduler. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/healthcheck`, 15 s initial delay, 55 failures | Permet une période de grâce d'environ 565 s au premier démarrage. |
| `liveness_probe` | HTTP `/healthcheck`, 30 s initial delay, 3 failures | Redémarre une instance bloquée. |
| `uptime_check_config` | disabled, path `/healthcheck` | À activer uniquement lorsque le point de terminaison est accessible publiquement. |
| `alert_policies` | `[]` | Stratégies d'alerte sur les métriques. |

### Groupe 23 — VPC Service Controls et Audit Logging {#group-23--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite des autorisations au niveau de l'organisation). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | `[]` / `true` | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Logs d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Obtenues lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `audiobookshelf_url` | URL de l'interface Web / de l'API. Accessible publiquement par défaut (`ingress_settings = "all"`) ; uniquement en interne dans le VPC si `ingress_settings` est modifié par `"internal"`. |
| `service_location` | Région d'exécution du service. |
| `stage_services` | Détails du service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL du load balancer HTTPS externe (lorsqu'il est activé). |
| `storage_buckets` | Buckets Cloud Storage créés (inclut le bucket `/data` `storage`). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms de tous les jobs de configuration personnalisés. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et statut CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du premier administrateur (nom d'utilisateur `admin`). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `max_instance_count` | `1` | Critique | Plusieurs instances écrivent dans la même base de données SQLite via le montage FUSE partagé — corruption de la base de données. |
| `create_cloud_storage` / le bucket `storage` | conserver provisionné | Critique | `/data` contient *tout* l'état (base de données SQLite, configuration, métadonnées). Supprimer le bucket entraîne la perte de toute la configuration de la bibliothèque. |
| Surcharges `CONFIG_PATH` / `METADATA_PATH` | laisser les valeurs par défaut | Critique | Les modifier après le premier démarrage isole la base de données SQLite existante et les métadonnées mises en cache. |
| `container_port` | `80` | Critique | Audiobookshelf écoute sur le port `$PORT` injecté automatiquement par Cloud Run, dérivé de `container_port=80` (aucune variable d'environnement explicite `PORT` n'est définie — c'est un nom réservé que Cloud Run rejette) ; une inéquation de `container_port` fait échouer chaque sonde de santé. |
| `execution_environment` | `gen2` | Élevé | Les montages GCS FUSE nécessitent gen2 ; gen1 ne peut pas monter le bucket `/data`. |
| `enable_backup_import` | `false` sauf en cas de restauration sur un nouveau site | Élevé | Sur un site en cours d'exécution, dont le bucket contient déjà des fichiers, le job d'importation `SERVICE-files-import` s'arrête avec une erreur et la mise à jour échoue ; rien n'est modifié. Il se restaure uniquement sur un nouveau site. |
| `ingress_settings` | `all` (par défaut) / `internal` si nécessaire | Moyen | La valeur par défaut `all` est accessible publiquement ; définissez `internal` (ou ajoutez le load balancer) uniquement si vous souhaitez spécifiquement restreindre le service à un accès VPC uniquement. |
| `application_version` | tag épinglé | Moyen | `latest` résout silencieusement vers le tag épinglé `2.39.0` ; épinglez explicitement pour contrôler les mises à niveau. |
| `min_instance_count` | `1` | Moyen | `0` réduit les coûts (l'état se trouvant sur GCS, les données sont en sécurité) mais ajoute un démarrage à froid au premier flux après une inactivité. |
| Taille de la bibliothèque sur GCS FUSE | bibliothèques petites/moyennes | Moyen | Les bibliothèques volumineuses et les analyses fréquentes subissent la latence de FUSE — utilisez `Audiobookshelf_GKE` (PVC de type bloc) pour les bibliothèques à l'échelle de la production. |
| `enable_cloudsql_volume` | `false` | Faible | Aucun Cloud SQL n'existe ; l'activer gaspille un sidecar. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité du service, mise à l'échelle et concurrence, trafic entrant et répartition de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_CloudRun](App_CloudRun.md)**. La configuration de l'application spécifique à Audiobookshelf, partagée avec la variante GKE, est décrite dans **[Audiobookshelf_Common](Audiobookshelf_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Audiobookshelf sur Cloud Run](../labs/Audiobookshelf_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Audiobookshelf sur GKE Autopilot](Audiobookshelf_GKE.md) — la même application sur Kubernetes, pour quand vous avez besoin de l'autre cible de déploiement.
- [Audiobookshelf Common — Configuration d'application partagée](Audiobookshelf_Common.md) — la configuration partagée par les deux cibles de déploiement.
