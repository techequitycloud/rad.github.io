---
title: "DokuWiki sur Google Cloud Run"
description: "Référence de configuration pour déployer DokuWiki sur Google Cloud Run avec le module RAD : variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/DokuWiki_CloudRun.md @ 2ea88681 sha256:1989c898e564 -->

# DokuWiki sur Google Cloud Run {#dokuwiki-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/DokuWiki_CloudRun.png" alt="DokuWiki sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

DokuWiki est un **wiki en fichiers plats** léger et conforme aux standards (sans base de données) qui stocke l'intégralité de son contenu — pages, médias, extensions, utilisateurs et configuration — sous forme de fichiers sur disque. Ce module déploie DokuWiki sur **Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par DokuWiki et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité du service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte DokuWiki sur RAD et comparaison {#what-dokuwiki-costs-on-rad-and-how-that-compares}

**DokuWiki sur le module Cloud Run de RAD coûte environ 16,78 $ par mois.** Un serveur autogéré est moins cher financièrement, mais vous gérez alors vous-même l'OS, les correctifs de sécurité et les mises à niveau. GKE Autopilot convient à un DokuWiki qui doit rester opérationnel en continu ou s'échelonner sur plusieurs pods ; pour un coût minimal, ce module Cloud Run vous offre déjà l'option la plus économique — consultez le [guide GKE](DokuWiki_GKE.md) si vous avez besoin de l'autre. Les chiffres sont valables au 8 octobre 2026 ; les sources sont répertoriées à la fin de cette section.

Si vous n'en avez besoin que de manière ponctuelle (études, démo, activité saisonnière), un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, ramenant ainsi ces 16,78 $ à quelques dollars par mois. Voir **Mettre en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 40 crédits (4 $ au prix de la recharge) | 36 crédits (10 % de réduction) |
| Builds | Inclus dans le prix : aucun frais de build à la création, 5 mises à jour par mois (mois civique UTC) gratuites puis 2 crédits chacune, et rien en cas de suppression ou de build échoué (jusqu'à 10 builds échoués par jour UTC). Les sessions de lab et les projets clients constituent l'exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **16,78 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Facturé à l'heure en crédits ; RAD publie **16 crédits par jour**, soit environ 480 par mois (environ 48 $ au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes de budget ; vous obtenez l'accès à la console et un solde minimum acheté est maintenu en réserve |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quels qu'ils soient : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : le premier qui réussit ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins sur une formule mensuelle. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas de seconde base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix publics Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1x vCPU / 0,5 Go (scaleToZero) | 10,78 $ |
| Cloud NAT et réseau | 5 $ |
| Cloud Storage (extensions, sauvegardes) | 1 $ |
| **Total** | **environ 16,78 $** |

### Comment se situe cette offre {#how-it-compares}

- DokuWiki ne dispose pas d'offre cloud commerciale officielle à comparer — aucun éditeur ne vend "d'hébergement DokuWiki" de la même manière qu'Odoo ou Documenso vendent leurs propres solutions. La comparaison honnête est un VPS nu : même le plus petit et le moins cher des paliers de Hetzner ou DigitalOcean fait tourner sans problème un wiki en fichiers plats sans base de données, bien en deçà de la classe ~24 $/mois à 2 vCPU que ces fournisseurs indiquent pour une application plus lourde.
- Ce pour quoi vous payez RAD ici relève moins de la puissance de calcul brute — DokuWiki est déjà presque gratuit à faire tourner — que du fait de n'avoir pas à maintenir vous-même l'OS, le certificat TLS et le stockage adossé à GCS.

### Mettre en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si DokuWiki s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une seconde option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer le projet entier et le restaurer dans un délai de 30 jours pour un coût proche de zéro.** Cette option convient bien mieux à un DokuWiki dont vous n'avez besoin que de temps en temps (études, démo, activité saisonnière) qu'un fonctionnement en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; il est donc impossible de compter sur la restauration comme moyen fiable de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas immédiatement le projet : il le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est engendré pendant cette attente. Contrairement à la suppression d'un module unique, cela ne supprime pas Cloud Run ou son bucket de stockage un par un — c'est le projet entier, et tout ce qu'il contient, qui s'arrête simplement.
- **La restauration est une vérification, pas un rebuild.** Dans un délai de 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande d'exécuter **Update** (Mettre à jour) sur chaque déploiement pour confirmer que tout est revenu. Étant donné que rien n'a été individuellement détruit, cette mise à jour (Update) retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification et non d'un rebuild, et une mise à jour ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ainsi, un mois d'utilisation occasionnelle peut coûter quelques dollars, et non les 48 $ par mois nécessaires pour le maintenir en fonctionnement.** Déployez DokuWiki, utilisez-le pendant un certain temps, supprimez le projet. Restaurez-le la prochaine fois que vous en avez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois et les heures où DokuWiki a réellement été en ligne.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet « bring-your-own » pour lequel RAD gère uniquement la facturation), et vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement. La restauration est admise comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours couvrir le plancher du palier (les 100 crédits du palier sandbox utilisé pour la plupart des études et démos conviennent). Google indique que la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.
- **Une lacune réelle, qui compte encore plus ici que pour une application adossée à une base de données.** DokuWiki n'a pas de base de données séparée sur laquelle s'appuyer — le bucket de stockage contenant vos pages et vos médias est la seule copie. Il conserve les objets supprimés pendant seulement 7 jours (suppression logique Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet, même si le projet lui-même reste récupérable pendant 30 jours. Copiez le contenu du bucket avant la suppression si votre wiki contient des éléments que vous n'avez pas copiés ailleurs.

### Payez uniquement pendant votre utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Cloud Run passe déjà à l'échelle à zéro entre les requêtes. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la période de 30 jours écoulée, la méthode pour cesser de payer consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 40 crédits (4,00 $), et environ une heure, car RAD recrée le projet et les services partagés avant DokuWiki. La suppression permet de réaliser des économies dès lors que DokuWiki resterait par ailleurs inutilisé pendant environ **8 jours ou plus** dans votre propre projet (environ 0,56 $ par jour), ou environ **3 jours ou plus** dans un projet géré par RAD (16 crédits par jour).
- **Supprimez tout ce que DokuWiki utilise.** DokuWiki n'a pas de base de données ou de machine virtuelle séparée — son seul coût d'exécution est son propre calcul et un peu de réseau — de sorte que sa suppression interrompt essentiellement l'intégralité de ses coûts propres immédiatement.
- **Conservez vos données d'abord.** DokuWiki conserve l'intégralité de son wiki — pages, médias, extensions et configuration — dans ce même bucket de stockage, et le bucket est supprimé avec le déploiement. Copiez son contenu (vers Google Drive ou un bucket que vous conservez) avant la suppression si vous souhaitez garder votre wiki.
- **Notez vos paramètres.** RAD ne recrée pas un déploiement supprimé pour vous ; vous saisissez à nouveau les paramètres lors du déploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur lance une session pour une classe. Chaque participant obtient DokuWiki dans son propre projet Google Cloud pendant une durée de 15 minutes à 24 heures, dans la limite d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour la sienne. Tout est supprimé à la fin de la session et les crédits non utilisés sont restitués au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exploite DokuWiki pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle les comptes directement avec le client. Si le solde du portefeuille faibli, la facturation est mise en pause et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transmet le projet et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou mobile money.

**Sources (8 octobre 2026) :** prix publics Google Cloud provenant de l'API Cloud Billing Catalog ; tarifs propres à RAD et estimations de crédits journaliers sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes et la période de pause/restauration.

---

## 1. Vue d'ensemble {#1-overview}

DokuWiki s'exécute sous forme de conteneur PHP/Apache sur Cloud Run v2. Le déploiement assemble un ensemble délibérément restreint de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Service PHP/Apache sur le port 8080, 1 vCPU / 512 Mo par défaut ; mise à l'échelle à zéro prise en charge |
| Base de données | **Aucune** | DokuWiki est un wiki en fichiers plats — `database_type = "NONE"`, aucune instance Cloud SQL provisionnée |
| Stockage persistant | Cloud Storage (gcsfuse) | Un bucket `gcs-dokuwiki<tenant-prefix>-data` monté sur `/storage` contient *l'intégralité* de l'état du wiki |
| Cache et file d'attente | **Aucune** | Pas de Redis ; DokuWiki ne dispose pas de modèle de file d'attente/worker |
| Secrets | Secret Manager | Mot de passe généré du premier administrateur, `admin` |
| Trafic entrant (ingress) | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître dès le départ :**

- **Pas de base de données.** DokuWiki stocke tout dans le répertoire de fichiers plats `/storage`. `database_type` est figé sur `"NONE"` ; une règle de validation au moment du plan rejette toute autre valeur (cela provisionnerait une instance Cloud SQL inutilisée et engendrerait des coûts).
- **Tout l'état réside dans un seul bucket Cloud Storage.** `/storage` correspond à un montage **gcsfuse** du bucket `gcs-dokuwiki<tenant-prefix>-data` provisionné automatiquement. La suppression ou le changement de cible de ce bucket entraîne la perte de l'intégralité du wiki. `force_destroy` est activé, de sorte qu'une destruction du module le supprime.
- **Avertissement de persistance sur gcsfuse.** DokuWiki s'appuie sur le verrouillage de fichiers pour les modifications concurrentes ; gcsfuse est un stockage d'objets à cohérence éventuelle, et non un système de fichiers POSIX. Cela convient parfaitement à un wiki à faible concurrence, mais les modifications simultanées intensives seront mieux servies par la [variante GKE](DokuWiki_GKE.md), qui utilise un volume PVC en mode bloc.
- **La mise à l'échelle à zéro est toujours active** (`min_instance_count` est codé en dur sur `0` dans `dokuwiki.tf`, quelle que soit la valeur de la variable). Les démarrages à froid (cold starts) ajoutent quelques secondes à la première requête après une période d'inactivité. `max_instance_count` a pour valeur par défaut `1` et doit impérativement y rester : la sécurité des modifications de DokuWiki dépend de fichiers `.lock` que le bucket GCS FUSE partagé ne peut pas prendre en charge, de sorte qu'une seconde instance entrerait en concurrence lors de l'écriture des pages. Privilégiez une mise à l'échelle verticale.
- **Facturation basée sur les requêtes par défaut** (`cpu_always_allocated = false`). DokuWiki est un wiki purement basé sur le modèle requête/réponse sans tâche de fond intégrée, de sorte que le CPU n'est facturé que pendant le traitement d'une requête.
- **L'administrateur existe avant que le site ne soit accessible.** Un nouveau wiki démarre avec l'administrateur `admin` et un mot de passe généré dans Secret Manager (sortie `admin_password_secret`), afin qu'aucun visiteur ne puisse se l'approprier. Un wiki configuré antérieurement conserve ses comptes, mots de passe et paramètres ; pour celui-ci, ce secret n'est pas utilisé.
- **Trafic entrant public par défaut** (`ingress_settings = "all"`) pour que le wiki soit accessible à son URL `run.app`. Activez IAP pour exiger une connexion Google en amont.

---

## 2. Services Google Cloud et méthodes d'exploration {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définies. Les noms des services et des ressources sont indiqués dans les [sorties](#5-outputs) du déploiement.

### A. Cloud Run — Le service DokuWiki {#a-cloud-run--the-dokuwiki-service}

DokuWiki s'exécute en tant que service Cloud Run v2 qui s'adapte automatiquement à la charge des requêtes entre le nombre minimal et maximal d'instances. Chaque déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour des déploiements en douceur.

- **Console :** Cloud Run → sélectionner le service pour les révisions, le trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION" \
    --filter="metadata.name~dokuwiki"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Base de données — Non utilisée {#b-database--not-used}

DokuWiki n'utilise **pas** de base de données. `database_type = "NONE"`, aucune instance Cloud SQL n'est créée, et aucun job `db-init` ne s'exécute. La règle de validation au moment du plan dans le module rejette toute valeur `database_type` autre que `NONE`. Si vous cherchez où réside le contenu du wiki, il s'agit du bucket Cloud Storage de la section §C, et non d'une base de données.

### C. Cloud Storage — Le volume de données `/storage` {#c-cloud-storage--the-storage-data-volume}

Un unique bucket **Cloud Storage** (`gcs-dokuwiki<tenant-prefix>-data`) est provisionné automatiquement et monté sur `/storage` à l'intérieur du conteneur via **gcsfuse**. Ce bucket contient *l'intégralité* de l'état de DokuWiki : pages, médias, extensions, utilisateurs, listes de contrôle d'accès (ACL) et configuration.

- **Console :** Cloud Storage → Buckets → le bucket `gcs-dokuwiki<tenant-prefix>-data`.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~dokuwiki"
  gcloud storage ls gs://<data-bucket>/                 # bucket name is in the Outputs
  gcloud storage ls -r gs://<data-bucket>/data/pages/   # browse wiki page files
  ```

Les options de montage gcsfuse (`implicit-dirs`, TTL de cache d'état/de type de 60s) sont définies par `DokuWiki_Common`. Consultez [App_CloudRun](App_CloudRun.md) pour les options GCS Fuse et CMEK.

### D. Redis — Non utilisé {#d-redis--not-used}

DokuWiki ne dispose pas de file d'attente ni de modèle de worker et n'utilise pas Redis. `enable_redis` est désactivé par défaut et il n'y a aucune raison de l'activer.

### E. Secret Manager — Mot de passe administrateur {#e-secret-manager--administrator-password}

Le mot de passe généré de l'administrateur `admin` est stocké sous la forme `secret-<prefix>-<app>-admin-password` ; la sortie `admin_password_secret` indique le nom du secret. Il n'est lu que tant que le wiki ne possède pas d'administrateur : un mot de passe modifié ultérieurement dans DokuWiki n'est pas réécrit, et la modification du secret ne modifie pas DokuWiki. (Le socle peut toujours créer des secrets au niveau de l'infrastructure ; consultez [App_CloudRun](App_CloudRun.md).)

- **Console :** Sécurité (Security) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~dokuwiki"
  ```

### F. Réseau et trafic entrant (ingress) {#f-networking--ingress}

Le service est accessible via son URL `run.app` par défaut. Un équilibreur de charge HTTPS externe doté d'un domaine personnalisé, de Cloud CDN et de Cloud Armor peut être superposé ; les paramètres de trafic entrant et le contrôle de sortie VPC gèrent la connectivité.

- **Console :** Cloud Run (URL du service) ; Services réseau (Network services) → Équilibrage de charge (Load balancing).
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les journaux des conteneurs (journaux d'accès/d'erreur Apache) sont acheminés vers Cloud Logging ; les métriques Cloud Run sont acheminées vers Cloud Monitoring, avec des tests de disponibilité (uptime checks) et des politiques d'alerte optionnels.

- **Console :** Logging → Explorateur de journaux (Logs Explorer) ; Monitoring → Tableaux de bord / Alertes (Dashboards / Alerting).
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application DokuWiki {#3-dokuwiki-application-behaviour}

- **Pas de base de données, pas de job d'initialisation.** Il n'y a aucun schéma à créer et aucun job `db-init`. `initialization_jobs` est vide. Le premier démarrage se contente d'initialiser le volume `/storage` avec le wiki par défaut (géré par le point d'entrée de l'image en amont) s'il est vide.
- **Première connexion.** Connectez-vous en tant que `admin` avec le mot de passe provenant du secret nommé par la sortie `admin_password_secret`, puis modifiez-le. `/install.php` n'est pas nécessaire : sur un nouveau wiki, le point d'entrée exécute l'installateur de DokuWiki avant que le site ne soit accessible. Tout le monde peut lire, les utilisateurs connectés peuvent écrire, et les visiteurs ne peuvent pas s'inscrire eux-mêmes. Si l'administrateur ne peut pas être créé, le conteneur s'arrête et redémarre au lieu d'ouvrir le site.
- **Tout l'état se trouve sur `/storage`.** La perte ou le changement de cible du bucket `gcs-dokuwiki<tenant-prefix>-data` entraîne la perte du wiki. Le bucket étant `force_destroy = true`, une destruction du module le supprime — effectuez une sauvegarde du bucket avant le démontage si vous devez conserver le contenu.
- **Pas de migration automatique.** La mise à niveau de `application_version` fournit un moteur DokuWiki plus récent qui lit le même répertoire de données `/storage` ; aucune étape de migration n'est requise.
- **Chemin de santé (health path).** Les sondes de démarrage, de vivacité et de disponibilité (readiness) ciblent toutes `/` — DokuWiki y sert sa page d'accueil sans authentification, de sorte que la sonde réussit dès qu'Apache est opérationnel. Le premier démarrage s'effectue en quelques secondes (pas de migrations de base de données).
- **Concurrence.** DokuWiki utilise des verrous de fichiers pour les modifications concurrentes. Sur gcsfuse, ce comportement est à cohérence éventuelle, maintenez donc un nombre d'instances modeste et évitez les éditions simultanées intensives ; utilisez la [variante GKE](DokuWiki_GKE.md) (volume PVC en mode bloc) pour une concurrence d'écriture plus élevée.
- **Inspecter les montages et variables d'environnement de la révision en cours :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --project "$PROJECT" \
    --format='yaml(spec.template.spec.containers[0].volumeMounts, spec.template.spec.volumes)'
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour DokuWiki sont répertoriés ; toutes les autres entrées sont héritées de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `dokuwiki` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Tag de l'image DokuWiki ; `latest` se résout en une version datée épinglée (`2024-02-06b`) au moment du build. Épinglez une version spécifique pour la production. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définir `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `1000m` | CPU par instance. Gen2 avec un CPU toujours actif nécessite ≥ 1 vCPU ; DokuWiki est léger. |
| `memory_limit` | `512Mi` | Mémoire par instance ; DokuWiki nécessite ≥ 256 Mo, 512 Mo recommandés. |
| `min_instance_count` | `0` | Codé en dur sur `0` dans `dokuwiki.tf` indépendamment de la valeur de cette variable — DokuWiki revient toujours à l'échelle à zéro. |
| `max_instance_count` | `1` | Plafond de coût. Restez modeste — les rédacteurs concurrents sur plusieurs instances entrent en concurrence sur les fichiers gcsfuse partagés. |
| `cpu_always_allocated` | `false` | Facturation basée sur les requêtes — DokuWiki n'effectue aucune tâche de fond intégrée. |
| `execution_environment` | `gen2` | Gen2 requis pour les montages de volumes gcsfuse. |
| `container_port` | `8080` | Apache écoute sur le port 8080. |
| `enable_cloudsql_volume` | `false` | Pas de base de données — laisser à false. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image DokuWiki dans Artifact Registry. |

### Groupe 5 — Accès et contrôle du trafic entrant {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | `all` expose publiquement le wiki à son URL `run.app`. |
| `enable_iap` | `false` | Exiger une connexion Google en amont de DokuWiki. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Personnes autorisées à accéder via IAP. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Créer le bucket `gcs-dokuwiki<tenant-prefix>-data` adossant `/storage`. |
| `gcs_volumes` | _(valeur par défaut définie par Common)_ | Le montage gcsfuse `/storage`. Vos propres entrées y sont ajoutées. |
| `enable_nfs` | `false` | DokuWiki est sans état au niveau du conteneur ; NFS non requis. |

### Groupe 12 — Moteur de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | **Doit rester `NONE`.** Une règle de validation au moment du plan rejette toute autre valeur. |

_Toutes les autres entrées suivent le comportement standard de [App_CloudRun](App_CloudRun.md)._

---

## 5. Sorties {#5-outputs}

Retournées lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du premier administrateur (`admin`). |
| `service_location` | Région dans laquelle s'exécute le service. |
| `stage_services` | URLs de service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `storage_buckets` | Buckets Cloud Storage créés (inclut `gcs-dokuwiki<tenant-prefix>-data`). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs d'installation (vide — DokuWiki n'en a pas). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journaux d'audit et statut CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment du plan — IAP sans identités autorisées, runtime `gen1` avec des montages GCS Fuse, `backup_retention_days` hors plage, et (spécifique au module) un `database_type` non égal à `NONE`. Une configuration non valide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| Bucket `gcs-dokuwiki<tenant-prefix>-data` | Ne jamais supprimer/changer de cible après le premier déploiement | Critique | Le bucket *est* le wiki — sa suppression ou son changement de cible entraîne la perte de toutes les pages, médias et utilisateurs. `force_destroy = true` signifie qu'une destruction du module le supprime ; effectuez une sauvegarde préalable. |
| `database_type` | `NONE` | Critique | Toute autre valeur fait échouer la règle de validation au moment du plan ; si elle est contournée, cela provisionne une instance Cloud SQL inutilisée et des coûts. |
| Premier administrateur | Se connecter en tant que `admin` et modifier le mot de passe généré | Moyen | Le mot de passe reste lisible dans Secret Manager pour toute personne ayant accès aux secrets du projet jusqu'à ce qu'il soit modifié dans le wiki. |
| `execution_environment` | `gen2` | Élevé | `gen1` ne peut pas monter le volume gcsfuse `/storage` — le conteneur n'a nulle part où persister les données du wiki. |
| `max_instance_count` | Maintenir sur `1` (valeur par défaut) | Élevé | Chaque instance monte le même bucket GCS FUSE, qui ne peut pas fournir le verrouillage requis par les fichiers `.lock` de DokuWiki — les instances concurrentes entrent en compétition sur l'écriture des pages. Privilégiez plutôt une mise à l'échelle avec `cpu_limit` / `memory_limit`. |
| `ingress_settings` | `all` (ou IAP) | Élevé | Avec la valeur par défaut, tout le monde peut lire le wiki ; si les ACL sont mal configurées, n'importe qui peut l'éditer. Verrouillez l'accès via les ACL dans le wiki et/ou IAP. |
| `memory_limit` | `512Mi` | Moyen | En deçà de 256 Mo, le processus PHP/Apache peut subir une erreur OOM sous la charge. |
| `min_instance_count` | N/A — codé en dur sur `0` | Faible | `dokuwiki.tf` force toujours `min_instance_count = 0` ; attribuer une valeur à cette variable `1` n'a aucun effet. La mise à l'échelle à zéro ajoute quelques secondes de latence de démarrage à froid lors de la première requête après une inactivité. |
| `application_version` | Épingler une version datée | Faible | `latest` se résout en un tag épinglé au moment du build, mais un épinglage explicite rend les mises à niveau délibérées. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité du service, mise à l'échelle et concurrence, trafic entrant et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_CloudRun](App_CloudRun.md)**. La configuration de l'application spécifique à DokuWiki partagée avec la variante GKE est décrite dans **[DokuWiki_Common](DokuWiki_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : DokuWiki sur Cloud Run](../labs/DokuWiki_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase.
- [DokuWiki sur GKE Autopilot](DokuWiki_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [DokuWiki Common — Configuration d'application partagée](DokuWiki_Common.md) — la configuration partagée par les deux cibles de déploiement.
