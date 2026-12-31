---
title: "LubeLogger sur Google Cloud Run"
description: "Référence de configuration pour le déploiement de LubeLogger sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/LubeLogger_CloudRun.md @ cd6b5825 sha256:f6985e852fb5 -->

# LubeLogger sur Google Cloud Run {#lubelogger-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/LubeLogger_CloudRun.png" alt="LubeLogger on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

LubeLogger est un outil de suivi de l'entretien des véhicules et de la consommation de carburant, gratuit et open-source, basé sur ASP.NET Core (.NET), livré sous forme d'une image conteneur unique avec une base de données LiteDB intégrée. Ce module déploie LubeLogger sur **Cloud Run v2** sur la base de la fondation [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par LubeLogger et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à chaque application Cloud Run — identité de service, ingress et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide de la fondation App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte LubeLogger sur RAD, et comment cela se compare {#what-lubelogger-costs-on-rad-and-how-that-compares}

**LubeLogger sur le module Cloud Run de RAD coûte environ 33 US$ par mois dans votre propre projet, sans frais par véhicule.** RAD facture 40 crédits une fois par déploiement dans votre propre projet (36 crédits, soit 10 % de moins, dans un projet géré par RAD). Les builds sont inclus dans le prix. LubeLogger se déploie également sur GKE Autopilot pour environ 42 US$ par mois — consultez le [guide GKE](LubeLogger_GKE.md) si vous avez besoin qu'il y fonctionne à la place. Si vous n'en avez besoin qu'occasionnellement, un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, de sorte que ce chiffre mensuel devient quelques dollars à la place — voir **Mettez-le en pause gratuitement**, ci-dessous.


### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 40 crédits (4,00 US$ au prix de la recharge) | 36 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : le temps de build est toujours facturé à la minute | Idem |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation, environ **33 US$ par mois** pour la configuration par défaut (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **23 crédits par jour**, soit environ 690 par mois (environ 69 US$ au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant des frais : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 US$ lors d'une recharge unique, et moins avec un plan mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas de deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (module par défaut) | Par mois |
|---|---|
| Cloud Run, 1x vCPU / 1 GiB (chaud) | 13 US$ |
| Serveur de fichiers NFS/cache (petite VM) | 13 US$ |
| Cloud NAT et réseau | 5 US$ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 US$ |
| **Total** | **environ 33 US$** |

### Comment cela se compare {#how-it-compares}

- **AUTOsist**, un outil commercial de suivi de l'entretien de flotte, facture **6 à 7 US$ par véhicule
  par mois**, avec un **minimum de 59 US$ par mois pour 5 véhicules** sur son forfait de base Maintenance.
- Le module LubeLogger de RAD coûte environ 33 US$ par mois dans votre propre projet — dans
  la même fourchette que le minimum de 5 véhicules d'AUTOsist, mais avec **aucun frais par véhicule et aucun plafond de nombre de véhicules** : un foyer suivant deux voitures coûte exactement la même chose qu'une petite flotte
  suivant vingt.
- Comparaison auto-gérée : à 1 vCPU / 1 GiB, un Hetzner CPX22 ou
  une droplet DigitalOcean 2 vCPU/4 Go (~24 US$/mois) ferait fonctionner LubeLogger correctement, mais vous
  devriez toujours gérer le système d'exploitation, les sauvegardes et les mises à niveau vous-même.


### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si LubeLogger fonctionne dans **un projet géré par RAD pour vous**, vous avez une deuxième option qui va
bien au-delà de la mise à l'échelle à zéro : **supprimez l'ensemble du projet et restaurez-le dans les 30 jours pour
presque rien.** Cela convient bien mieux à LubeLogger dont vous n'avez besoin qu'occasionnellement — pour l'évaluer, un environnement de démonstration, une charge de travail saisonnière ou intermittente — que de le faire fonctionner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment ça marche.** La suppression d'un projet géré par RAD délie d'abord sa facturation, puis demande à Google
  de supprimer le projet. Google ne supprime pas le projet immédiatement : il le conserve,
  récupérable, pendant 30 jours. Comme la facturation est déjà déliée, rien n'est facturé pendant qu'il
  attend. Contrairement à la suppression d'un module, cela ne détruit pas la base de données, aucune VM ou la
  ressource de calcul une par une — l'ensemble du projet, et tout ce qu'il contient, s'arrête simplement.
- **La restauration est une vérification, pas une reconstruction.** Dans les 30 jours, le propriétaire du projet peut
  le restaurer. RAD demande à Google de récupérer le projet et de rattacher son compte de facturation, puis
  vous demande d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Parce que
  rien n'a été détruit individuellement, cette mise à jour trouve les mêmes ressources déjà présentes — c'est
  une vérification, pas une reconstruction, et une mise à jour ne facture jamais les frais de module à nouveau. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), donc une restauration ne coûte normalement aucun crédit.
- **Ainsi, un mois d'utilisation occasionnelle peut coûter quelques dollars, et non les 69 US$ par mois pour le maintenir en fonctionnement.**
  Déployez LubeLogger, utilisez-le un certain temps, supprimez le projet. Restaurez-le la prochaine fois que vous en avez besoin,
  confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une fois et le temps qu'il a réellement été en ligne.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (pas un projet dont RAD ne gère que la facturation), et
  vous le restaurez vous-même dans les 30 jours — après cela, Google le supprime définitivement.
  La restauration est admise comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours
  dépasser le seuil du palier (100 crédits pour le palier sandbox que la plupart des utilisations d'évaluation conviennent). Google
  affirme que la plupart des services sont de nouveau pleinement fonctionnels dans les 36 heures suivant une restauration.
- **Une réelle lacune : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes et autres fichiers générés sont écrits dans un bucket au sein du projet, et ce bucket conserve les objets supprimés pendant seulement 7 jours (suppression douce Cloud Storage, telle que configurée par le module). Ne comptez donc pas dessus une fois que vous supprimez le projet, même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé LubeLogger et que vous souhaitez conserver ce travail, extrayez une sauvegarde (vers Google Drive ou un bucket hors du projet) avant de procéder à la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.


### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la
fenêtre de 30 jours passée, la façon d'arrêter de payer est de supprimer le déploiement et de le déployer
à nouveau lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** Les frais de module à nouveau (les builds sont inclus) — 40 crédits (4,00 US$) au total. La suppression permet d'économiser de l'argent
  seulement si LubeLogger resterait inutilisé assez longtemps pour compenser ce coût de redéploiement
  par rapport à son propre coût d'exécution — environ **5 jours ou plus**, à la fois dans votre propre projet
  (environ 1,09 US$ par jour) et dans un projet géré par RAD (23 crédits par jour).
- **La majeure partie du coût d'exécution est généralement partagée.** Pour LubeLogger, il s'agit de la base de données et de la VM de fichiers/cache partagée. Elles ne s'arrêtent que si rien d'autre dans le projet ne les utilise, donc la suppression de cette application alors que quelque chose d'autre partage le projet n'économise que la partie calcul de cette application.
- **Conservez vos données en premier.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont
  supprimées avec lui, alors copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.


### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant reçoit
  l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le
  formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne.
  Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un
  portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible,
  la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le
  partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par
carte, virement bancaire ou argent mobile.


**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing Catalog ; frais RAD et estimation des crédits quotidiens de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restauration et ce qu'il dit sur les objets Cloud Storage sans suppression logicielle ; [AUTOsist](https://www.autosist.com/pricing). Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.


## 1. Vue d'ensemble {#1-overview}

LubeLogger s'exécute en tant que conteneur ASP.NET Core sur Cloud Run v2. Le déploiement connecte
un ensemble minimal de services Google Cloud — il n'y a pas de base de données gérée dans
la configuration par défaut :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Service ASP.NET Core, 1 vCPU / 1 GiB par défaut, autoscaling sans serveur ; fixé à une seule instance |
| Base de données | Aucune (par défaut) | Le mode par défaut de LubeLogger utilise un fichier de base de données LiteDB intégré interne — aucune instance Cloud SQL n'est créée |
| Stockage d'objets | Cloud Storage | Deux buckets : `storage` (fichier de base de données LiteDB + photos/reçus/documents téléchargés) et `dpkeys` (clés de protection des données ASP.NET Core) |
| Cache et file d'attente | Aucun | LubeLogger n'utilise pas Redis et n'a pas de worker/file d'attente en arrière-plan |
| Secrets | One | Le mot de passe de l'administrateur, dans le secret se terminant par `-admin-password` |
| Ingress | URL Cloud Run / Équilibrage de charge Cloud | URL `run.app` par défaut (`ingress_settings = "all"`) ; équilibreur de charge HTTPS externe facultatif + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Pas de base de données externe par défaut.** `database_type = "NONE"` — le fichier de base de données LiteDB
  intégré de LubeLogger est la source de vérité, persisté via un volume GCS FUSE.
  LubeLogger prend également en charge un backend Postgres externe facultatif via une seule
  variable d'environnement DSN `POSTGRES_CONNECTION`, mais ce module ne connecte pas Cloud
  SQL pour cela.
- **Une seule instance.** `min_instance_count = 1` et `max_instance_count = 1` —
  le mode par défaut de LubeLogger sert un fichier de base de données partagé à partir d'un seul volume ; l'exécution
  de plusieurs instances sur le même fichier le corrompt.
- **Sécurisé par défaut.** `EnableAuth = "true"` remplace le paramètre par défaut `appsettings.json` de LubeLogger qui prévoit un accès totalement ouvert. L'administrateur existe dès le départ.
- **Clés de protection des données persistantes.** Un petit bucket `dpkeys` dédié est toujours
  monté à `/root/.aspnet/DataProtection-Keys` afin que les sessions de connexion survivent aux redémarrages des conteneurs ;
  ceci est distinct du bucket principal `storage`.
- **Image pré-construite, pas d'étape de build.** Le module déploie l'image officielle
  `ghcr.io/hargata/lubelogger` directement (mise en miroir dans Artifact Registry par
  défaut) — il n'y a pas de Dockerfile ou de Cloud Build impliqué.
- **Les sondes de santé utilisent `/Login`,** pas `/` — la racine de l'application est protégée par `[Authorize]`
  et échouerait à une sonde de plateforme non authentifiée même sur un conteneur sain.
- **Un seul conteneur utilise les données à la fois.** L'application conserve ses données dans un fichier que deux conteneurs ne doivent pas utiliser simultanément. Un petit conteneur supplémentaire (`rad-one-owner`) s'en charge. Lors d'une mise à jour, le nouveau conteneur attend que l'ancien se soit arrêté, de sorte que le site est injoignable pendant un court instant (environ 20 à 45 secondes dans les applications mesurées). Au plus un conteneur s'exécute, également avec une valeur `max_instance_count` plus élevée. Si une mise à jour échoue, l'ancienne version continue de tourner ou récupère les données. La **première** mise à jour d'un site antérieur à cette modification est plus longue : environ 7 minutes, le site étant injoignable pendant environ 2 minutes, en deux parties. Ne définissez pas manuellement le dimensionnement à plus d'un conteneur, ne divisez pas les visiteurs entre deux versions et ne revenez pas à une version dépourvue du conteneur supplémentaire. Avec `min_instance_count = 0`, le site peut prendre jusqu'à environ 4 minutes pour répondre après une sortie de veille, environ une fois sur trois ; consultez le guide App_CloudRun.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de services et de ressources sont
rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service LubeLogger {#a-cloud-run--the-lubelogger-service}

LubeLogger s'exécute en tant que service Cloud Run v2 unique (fixé à une instance). Chaque
déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour
des déploiements sûrs.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les logs et
  les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud Storage {#b-cloud-storage}

Deux buckets **Cloud Storage** dédiés sont provisionnés automatiquement :

- **`storage`** — monté à `/App/data` via GCS FUSE ; contient le fichier de base de données LiteDB intégré
  et les photos/reçus/documents téléchargés.
- **`dpkeys`** — monté à `/root/.aspnet/DataProtection-Keys` ; contient les clés de signature de cookie/session
  d'ASP.NET Core.

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~lubelogger"
gcloud storage ls gs://<storage-bucket>/        # bucket names are in the Outputs
```

Voir [App_CloudRun](App_CloudRun.md) pour les options GCS Fuse et CMEK.

### C. Réseau et ingress {#c-networking--ingress}

Le service est accessible à son URL `run.app` par défaut (`ingress_settings = "all"`).
Un équilibreur de charge HTTPS externe avec un domaine personnalisé, Cloud CDN et Cloud Armor peuvent
être superposés.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### D. Cloud Logging et Monitoring {#d-cloud-logging--monitoring}

Les logs des conteneurs sont envoyés à Cloud Logging ; les métriques Cloud Run sont envoyées à Cloud Monitoring,
avec des tests de disponibilité et des politiques d'alerte facultatifs.

- **Console :** Logging → Logs Explorer ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application LubeLogger {#3-lubelogger-application-behaviour}

- **Pas de configuration de base de données au premier déploiement.** Il n'y a pas de job `db-init` — LubeLogger
  initialise son propre fichier de base de données LiteDB et sa structure de répertoires (`config/`,
  `documents/`, `images/`, `temp/`, `themes/`, `translations/` sous `/App/data`) au
  premier démarrage.
- **Pas d'identifiant administrateur fixe.** Ouvrez le service, accédez à `/Login` et validez le formulaire **Register** (S'inscrire) — il devient le compte utilisable. Effectuez cette opération immédiatement après le premier déploiement : l'administrateur existe dès le départ.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent `/Login` — la page publique et
  non authentifiée de LubeLogger. La racine de l'application `/` est protégée par `[Authorize]`
  et renverrait un 401/redirigerait une sonde non authentifiée même sur un conteneur sain.
- **Postgres externe facultatif.** LubeLogger prend en charge une seule variable d'environnement DSN `POSTGRES_CONNECTION`
  (`Host=<host>;Port=5432;Username=<user>;Password=<pass>;Database=<db>;`) pour utiliser une base de données Postgres externe au lieu du fichier LiteDB intégré. Ce
  module ne provisionne pas Cloud SQL pour ce chemin — un opérateur fournissant sa propre
  instance Postgres peut définir la variable via `secret_environment_variables`.
- **Instance unique, toujours.** `max_instance_count` est fixé à `1` — le mode par défaut de LubeLogger
  n'a pas de support de verrouillage distribué ou de multi-écriture pour sa base de données intégrée.
- **Inspecter la révision en cours d'exécution :**
  ```bash
  gcloud run services describe <service-name> \
    --region "$REGION" --project "$PROJECT" \
    --format='value(status.url)'
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls
les paramètres spécifiques ou notables pour LubeLogger sont listés ; toute autre entrée est
héritée de [App_CloudRun](App_CloudRun.md) avec son comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(obligatoire)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | Adresses e-mail ayant accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Libellés appliqués à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `lubelogger` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_display_name` | `LubeLogger` | Nom lisible par l'homme affiché dans la console. |
| `description` | _(défini)_ | Description du service. |
| `application_version` | `latest` | Version de LubeLogger à exécuter, sous forme de balise exacte de son image. `latest` désigne la version testée `v1.7.5`, garantissant qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez la balise exacte de cette version et lancez un apply. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définir `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `1000m` | CPU par instance. |
| `memory_limit` | `1Gi` | Mémoire par instance. |
| `min_instance_count` | `1` | Maintenu à `1` pour éviter les démarrages à froid. |
| `max_instance_count` | `1` | **Doit rester à `1`** — le mode par défaut de LubeLogger sert un fichier de base de données partagé unique. |
| `container_port` | `8080` | LubeLogger écoute sur le port 8080. |
| `execution_environment` | `gen2` | Gen2 requis pour les montages GCS Fuse. |
| `timeout_seconds` | `300` | Durée maximale de la requête (0–3600 secondes). |
| `enable_cloudsql_volume` | `false` | Le mode par défaut de LubeLogger n'a pas de Cloud SQL. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image LubeLogger dans Artifact Registry. |
| `traffic_split` | `[]` | Répartir le trafic entre les révisions pour des déploiements progressifs. |
| `max_revisions_to_retain` | `7` | Déclaré pour la parité de convention ; non référencé par le déploiement de ce module. |

### Groupe 5 — Contrôle d'accès et d'ingress {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Accès public — LubeLogger est une application web destinée aux utilisateurs. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Acheminer uniquement le trafic RFC 1918 via VPC. |
| `enable_iap` | `false` | Exiger la connexion Google. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder via IAP. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `admin_username` | `siteadmin` | Nom du premier compte. Utilisé une seule fois, sur un site sans aucun compte. |
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires, fusionnés avec les `EnableAuth = "true"` par défaut du module. |
| `secret_environment_variables` | `{}` | Mappage variable d'environnement → nom de secret Secret Manager. Utilisez ceci pour `POSTGRES_CONNECTION` si vous connectez le backend Postgres externe facultatif. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence de notification de rotation de Secret Manager. |

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatique (UTC). En l'absence de base de données SQL, le job `SERVICE-files-export` archive le dossier du site sur le disque partagé, avec une copie vérifiée de chaque fichier SQLite, et copie les buckets `storage` et `dpkeys`. |
| `backup_retention_days` | `7` | Rétention ; augmenter pour la production/conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | options de restauration | Restaure les fichiers du site à partir d'une archive de son job de sauvegarde (`backup_source = "gcs"` uniquement) dans un **nouveau** site, avant le démarrage de l'application ; un site dont le dossier sur le disque partagé contient déjà des fichiers est refusé. Voir [App_CloudRun](App_CloudRun.md). Testé en conditions réelles sur LubeLogger : une sauvegarde effectuée alors que des enregistrements étaient écrits a été restaurée dans un nouveau site, et tous les enregistrements acceptés avant le début de la sauvegarde ont été récupérés. |

### Groupe 8 — CI/CD et autorisation binaire {#group-8--cicd--binary-authorization}

Intégration standard App_CloudRun Cloud Build / Cloud Deploy — voir
[App_CloudRun](App_CloudRun.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 10 — Stockage et système de fichiers {#group-10--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Créer des buckets GCS définis dans `storage_buckets`. |
| `storage_buckets` | `[]` | Buckets GCS supplémentaires au-delà des buckets `storage`/`dpkeys` auto-provisionnés. |
| `enable_nfs` | `true` | Non utilisé par LubeLogger par défaut. |
| `gcs_volumes` | `[]` | Montages de volume GCS Fuse supplémentaires (nécessite gen2). |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Fixe — le mode par défaut de LubeLogger n'a pas de base de données Cloud SQL. |
| `database_password_length` | `32` | Non référencé dans la configuration par défaut. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Le mode par défaut de LubeLogger n'a pas besoin de job d'initialisation. |
| `cron_jobs` | `[]` | Aucune tâche récurrente planifiée par la plateforme par défaut. |

**E-mails de rappel.** LubeLogger n'envoie des e-mails de rappel que lorsqu'un appel est effectué sur son adresse
`/api/vehicle/reminders/send` en tant qu'utilisateur root ; l'application ne dispose pas de son propre planificateur. Si vous souhaitez en bénéficier, configurez la messagerie dans LubeLogger et appelez cette adresse selon l'intervalle souhaité, par exemple une fois par jour avec un job Cloud Scheduler. Les rappels affichés sur la page
elle-même ne nécessitent rien de tout cela.

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/Login` 15s de délai | Sonde de démarrage. |
| `liveness_probe` | HTTP `/Login` 30s de délai | Sonde de vivacité. |
| `startup_probe_config` | HTTP `/Login` | Sonde structurée alternative. |
| `health_check_config` | HTTP `/Login` | Sonde de vivacité structurée alternative. |
| `uptime_check_config` | `{ enabled=false, path="/Login" }` | Test de disponibilité Cloud Monitoring ; désactivé par défaut. |
| `alert_policies` | `[]` | Politiques d'alerte métriques. |

### Groupe 23 — VPC Service Controls et Audit Logging {#group-23--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation (dry-run). |
| `enable_audit_logging` | `false` | Logs d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Retourné lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les
ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `lubelogger_url` | URL VPC interne pour l'interface utilisateur web de LubeLogger. |
| `service_location` | Région dans laquelle le service s'exécute. |
| `stage_services` | URL de service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `storage_buckets` | Buckets Cloud Storage créés (`storage`, `dpkeys`). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Statut de l'audit logging et de CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (nom d'utilisateur : admin_username, siteadmin par défaut). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment de la planification.** Ce module transmet sa configuration via le moteur de fondation [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment de la planification. Une configuration invalide fait échouer le **plan** avec une erreur claire et nommée avant la création de toute ressource, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'application ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `max_instance_count` | `1` | Critique | Le mode par défaut de LubeLogger sert un fichier de base de données intégré partagé à partir d'un seul volume ; plus d'une instance risque la corruption de la base de données par des écrivains concurrents. |
| Buckets `storage`/`dpkeys` | Ne jamais supprimer | Critique | La perte de `storage` entraîne la perte de tous les enregistrements de véhicules ; la perte de `dpkeys` invalide toutes les sessions de connexion existantes (récupérable — force uniquement une nouvelle connexion). |
| `EnableAuth` | `true` (par défaut) | Critique | Le définir sur `false` rétablit le mode d'accès entièrement ouvert de LubeLogger — toute personne ayant l'URL peut consulter/modifier toutes les données sans aucune connexion. |
| Administrator password | Changez-le après la première connexion | Moyen | Le mot de passe généré reste dans Secret Manager. Un nom et un mot de passe enregistrés dans LubeLogger le remplacent. Un mot de passe modifié prend effet en 24 secondes environ. |
| Chemin `startup_probe`/`liveness_probe` | `/Login` | Critique | Pointer les sondes vers `/` (ou tout chemin protégé par `[Authorize]`) fait échouer la sonde sur un conteneur par ailleurs sain — la révision ne devient jamais prête. |
| `database_type` | `NONE` (par défaut) | Élevé | Le mode par défaut de LubeLogger ignore entièrement ce paramètre ; le modifier ne connecte pas LubeLogger à une instance Cloud SQL — utilisez `POSTGRES_CONNECTION` à la place pour le chemin Postgres externe facultatif. |
| `min_instance_count` | `1` | Moyen | Le définir sur `0` permet les démarrages à froid ; comme `max_instance_count` est fixé à `1`, il n'y a pas de risque de répartition du trafic, seulement une latence supplémentaire lors de la première requête après l'inactivité. |
| `backup_retention_days` | `7` (augmenter pour la production) | Moyen | Trop court pour la rétention de conformité. |
| `enable_cloud_armor` | activer pour la production | Moyen | L'interface utilisateur web publique et l'API REST sont accessibles sans protection WAF autrement. |

---

Pour le comportement de la fondation référencé tout au long — identité de service, mise à l'échelle et
concurrence, ingress et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, sauvegardes et mise en miroir d'images — voir
**[App_CloudRun](App_CloudRun.md)**. La configuration d'application spécifique à LubeLogger
partagée avec la variante GKE est décrite dans
**[LubeLogger_Common](LubeLogger_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : LubeLogger sur Cloud Run](../labs/LubeLogger_CloudRun.md) — déployez-le étape par étape, avec les écrans de console et les commandes à chaque étape.
- [LubeLogger sur GKE Autopilot](LubeLogger_GKE.md) — la même application sur Kubernetes, pour quand vous avez besoin de l'autre cible de déploiement.
- [LubeLogger Common — Configuration d'application partagée](LubeLogger_Common.md) — la configuration partagée par les deux cibles de déploiement.
