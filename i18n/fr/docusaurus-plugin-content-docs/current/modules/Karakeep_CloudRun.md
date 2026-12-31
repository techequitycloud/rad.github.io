---
title: "Karakeep sur Google Cloud Run"
description: "Référence de configuration pour déployer Karakeep sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Karakeep_CloudRun.md @ 3ab7d334 sha256:3d2f4a674e63 -->

# Karakeep sur Google Cloud Run {#karakeep-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Karakeep_CloudRun.png" alt="Karakeep on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Karakeep est une application open-source auto-hébergeable pour tout enregistrer (liens, notes et images), dotée d'un étiquetage automatique par IA et d'une recherche textuelle et sémantique complète. Ce module déploie Karakeep sur **Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Karakeep et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité du service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, référez-vous au [guide du module socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Karakeep sur RAD, et comment cela se compare {#what-karakeep-costs-on-rad-and-how-that-compares}

**Le module Karakeep sur Cloud Run de RAD coûte environ 30 $ US par mois dans votre propre projet, plus des frais de module de 40 crédits (4 $ US) une fois par déploiement.** Si vous n'en avez besoin que pour un projet limité — recherche pour une tâche spécifique, une liste de lecture qui se termine — consultez la section "Mettez-le en pause gratuitement" ci-dessous pour arrêter de payer sans perdre vos marque-pages. Karakeep est également livré en tant que module GKE, qui coûte plus cher ici (environ 54 $ US/mois) — Cloud Run est le choix le moins cher, sauf si vous utilisez déjà GKE Autopilot pour d'autres applications.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 40 crédits (4,00 $ US) | 36 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites, puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés au temps de build à la minute | Identique |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation, environ **30,21 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **22 crédits par jour**, environ 660 par mois (environ 66 $ US au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde d'achat minimum est conservé en réserve |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ US pour une recharge unique, moins cher avec un abonnement. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (module par défaut) | Par mois |
|---|---|
| Cloud Run, 1x vCPU / 0,5 GiB (scaleToZero) | 10,78 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5,00 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ US |
| **Total** | **environ 30,21 $ US** |

### Comment cela se compare {#how-it-compares}

- Karakeep (anciennement Hoarder) n'a pas de plan SaaS hébergé officiel à comparer — il est
  distribué uniquement en tant qu'application auto-hébergée avec une base de données SQLite
  intégrée — donc la comparaison honnête est un serveur nu.
- Son empreinte est légère (1 vCPU, 0,5 GiB), donc même un niveau de VPS moins cher/plus petit que
  ceux ci-dessous le ferait fonctionner confortablement ; à titre de référence, un Hetzner CPX22 ou
  un droplet DigitalOcean 2 vCPU/4 Go coûte environ 24 $/mois.
- Ce que RAD ajoute par rapport à un VPS nu : le partage NFS pour les images et les pièces jointes
  téléchargées, la gestion du réseau et la surveillance — la propre base de données SQLite de
  Karakeep n'a pas besoin de service de base de données séparé à administrer, donc l'écart ici est
  principalement le stockage et la commodité opérationnelle plutôt que l'entretien de la base de
  données.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Karakeep s'exécute dans un projet géré par RAD pour vous et que vous prévoyez d'y revenir (pause
entre les cours, creux saisonnier ou simple incertitude quant à son utilité le mois
prochain), c'est la meilleure option, et elle ne coûte presque rien.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration. Par conséquent, la restauration ne peut pas être considérée comme un moyen fiable de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application, et de les avoir stockées en dehors du projet. En cas d'échec de la restauration ou de dysfonctionnement du projet restauré, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer
purement et simplement le projet : il s'agit de la suppression logique (soft delete) récupérable de 30 jours propre à Google. Contrairement à la suppression de Karakeep en tant que
module unique, cela ne détruit pas le service Cloud Run/GKE, le serveur de fichiers NFS et la mise en réseau un par un — l'ensemble du projet
s'arrête tout simplement, et rien n'est facturé pendant cette période d'attente, la facturation étant déjà dissociée.

La restauration, réalisable dans les 30 jours et uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du
projet et rattache son compte de facturation, puis vous invite à lancer une opération Update sur chaque déploiement
pour confirmer que tout est revenu en ordre. Rien n'ayant été détruit individuellement, cette opération Update
retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification et non d'une reconstruction, et un Update ne
refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Ce que cela implique : vous devez être propriétaire du projet (et non d'un projet dont RAD gère seulement la facturation), vous devez
le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement —, et la restauration est
traitée comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours atteindre le
seuil minimum du palier (100 crédits pour le palier bac à sable que la plupart utilisent conviennent). Google indique que la plupart des services sont
de nouveau pleinement opérationnels dans les 36 heures suivant une restauration.

Une lacune importante : les sauvegardes nocturnes sont écrites dans un seau (bucket) à l'intérieur du projet, et ce seau ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module). Ne comptez donc pas dessus une fois que vous
supprimez le projet, même si le projet lui-même reste récupérable pendant 30 jours. L'exportation nocturne par Karakeep de sa base de données SQLite et de ses fichiers importés est conservée dans ce seau ; pour une installation par défaut, c'est la seule copie de vos favoris qui vaille la peine d'être conservée.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois que la fenêtre de 30 jours ci-dessus est passée, la solution
de repli consiste à supprimer Karakeep purement et simplement et à le redéployer plus tard.

- **Ce que coûte un redéploiement :** les frais de module à nouveau (les builds sont inclus) — les
  frais de module indiqués ci-dessus.
- **Quand cela en vaut la peine :** la suppression ne permet d'économiser de l'argent que si
  Karakeep resterait inutilisé pendant environ 4 jours ou plus dans votre propre projet (environ 4
  jours ou plus dans un projet géré par RAD). Le serveur de fichiers NFS représente la majeure
  partie du coût d'exécution ici, donc la suppression de Karakeep seul permet d'économiser la
  totalité de la facture ci-dessus, sauf si autre chose dans le projet le partage.
- **Conservez d'abord les données.** Les sauvegardes nocturnes sont écrites dans un bucket à
  l'intérieur du déploiement, et ce bucket est supprimé avec lui — copiez la dernière sauvegarde
  (vers Google Drive, ou un bucket que vous conservez) avant de supprimer si vous voulez la
  conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque
  participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24
  heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance
  toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la
  session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute l'application pour
  un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le
  client. Si le portefeuille est faible, la facturation est suspendue et les données sont
  conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire remet
  le projet et les déploiements deviennent la propriété du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et
  ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing Catalog ; frais RAD et estimation des crédits quotidiens de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Google Cloud : supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour le mécanisme de pause/restauration. Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.

---

## 1. Vue d'ensemble {#1-overview}

Karakeep s'exécute sous la forme d'un conteneur Next.js sur Cloud Run v2, associé à un sidecar Meilisearch obligatoire pour la recherche. Contrairement à la plupart des applications de ce catalogue, il n'utilise **aucune base de données relationnelle externe** — l'ensemble des états réside dans une base de données SQLite intégrée ainsi que dans les assets importés sur le volume NFS partagé de la plateforme :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | Cloud Run v2 | Service Next.js, 1 vCPU / 512 Mio par défaut, mise à l'échelle à zéro, épinglé à une seule instance |
| Recherche | Cloud Run v2 (service interne) | Un sidecar Meilisearch requis, déployé automatiquement — non facultatif |
| Base de données | aucun | L'état réside dans une base de données SQLite intégrée, et non dans Cloud SQL |
| Stockage d'objets | aucun (NFS à la place) | Les assets importés persistent sur le volume NFS partagé de la plateforme, et non dans GCS |
| Secrets | Secret Manager | `NEXTAUTH_SECRET` et `MEILI_MASTER_KEY` générés automatiquement |
| Trafic entrant | URL Cloud Run | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Pas de Cloud SQL.** `database_type = "NONE"` — La base de données SQLite intégrée de Karakeep et les assets importés résident tous deux sur le volume NFS partagé de la plateforme (`enable_nfs = true` par défaut).
- **Instance unique uniquement.** `max_instance_count = 1` — Plusieurs instances Cloud Run écrivant dans le même fichier SQLite sur NFS risquent de le corrompre, même avec le mode WAL désactivé (que ce module maintient désactivé par défaut).
- **Meilisearch est obligatoire, et non facultatif.** Déployé automatiquement en tant que service Cloud Run supplémentaire strictement interne. Sans lui, `MEILI_ADDR` de Karakeep n'est pas défini et la recherche est silencieusement désactivée (la création de favoris continue de fonctionner).
- **Pas de build de conteneur personnalisé.** Le mode de journalisation SQLite de Karakeep utilise déjà par défaut le mode `DELETE` compatible NFS — l'image officielle précompilée est déployée telle quelle.
- **Le premier compte est créé avant que le site ne soit public.** Sur un site ne comportant aucun compte, le script de démarrage crée l'administrateur (`admin_email`, par défaut `admin@example.com`) avec le mot de passe généré issu du secret Secret Manager se terminant par `-admin-password`. Les comptes existants ne sont jamais modifiés ; s'ils ne peuvent pas être lus, le serveur web ne démarre pas. L'inscription est fermée sur un nouveau site ; un site existant conserve son paramètre. L'entrée `registration` détermine : `auto`, `open` ou `closed`. L'administrateur ajoute des utilisateurs depuis la page d'administration.
- **`NEXTAUTH_SECRET` est immutable après le premier démarrage.** Sa rotation invalide toutes les sessions actives.
- **Un conteneur est toujours actif par défaut.** `cpu_always_allocated = true`, `min_instance_count = 1` — le site répond immédiatement et le parcours de liens / l'étiquetage par IA se poursuivent en arrière-plan ; une instance est facturée en continu. `min_instance_count = 0` active la mise à l'échelle à zéro : moins cher, mais ce travail est mis en pause et la première visite après une pause attend le démarrage.
- **Un seul conteneur utilise les données à la fois.** L'application conserve ses données dans un fichier que deux conteneurs ne doivent pas utiliser ensemble. Un petit conteneur supplémentaire (`rad-one-owner`) s'en charge. Lors d'une mise à jour, le nouveau conteneur attend que l'ancien se soit arrêté, de sorte que le site soit injoignable pendant un court instant (environ 20 à 45 secondes sur les applications mesurées). Au plus un conteneur s'exécute, également avec un paramètre `max_instance_count` plus élevé. En cas d'échec d'une mise à jour, l'ancienne version continue de s'exécuter ou récupère les données. La **première** mise à jour d'un site antérieur à cette modification est plus longue : environ 7 minutes, le site étant injoignable pendant environ 2 minutes, en deux étapes. Ne configurez pas manuellement la mise à l'échelle à plus d'un conteneur, ne divisez pas les visiteurs entre deux versions et ne revenez pas à une version dépourvue du conteneur supplémentaire. Avec `min_instance_count = 0`, le site peut mettre jusqu'à environ 4 minutes à répondre après une réactivation, environ 1 fois sur 3 ; consultez le guide App_CloudRun.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de
services et de ressources sont rapportés dans les [Sorties](#5-outputs) du
déploiement.

### A. Cloud Run — le service Karakeep {#a-cloud-run--the-karakeep-service}

Karakeep s'exécute en tant que service Cloud Run v2. Chaque déploiement crée
une révision immuable.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le
  trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence,
l'environnement d'exécution et la répartition du trafic.

### B. Meilisearch (sidecar requis) {#b-meilisearch-required-sidecar}

La recherche en texte intégral et sémantique de Karakeep est entièrement
alimentée par une instance Meilisearch, déployée automatiquement en tant que
service Cloud Run séparé et interne uniquement. Son URL est injectée
automatiquement dans la variable d'environnement `MEILI_ADDR` de l'application
principale. Son index réside sur le stockage éphémère du sidecar — les services
supplémentaires ne partagent pas le volume NFS de l'application principale — et
se reconstruit à partir de zéro à chaque redémarrage. Cela n'affecte que la
disponibilité de la recherche, pas la sécurité des données ; les marque-pages
persistent sur le `/data` monté sur NFS de l'application principale.

- **Console :** Cloud Run → le service `<service>-meilisearch` (ingress interne
  uniquement — non accessible directement depuis un navigateur).
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION" --filter="metadata.name~meilisearch"
  gcloud run services logs read <service>-meilisearch --project "$PROJECT" --region "$REGION" --limit=50
  ```

### C. NFS (Cloud Filestore ou la VM NFS+Redis autogérée) {#c-nfs-cloud-filestore-or-the-self-managed-nfsredis-vm}

La base de données SQLite intégrée de Karakeep et ses ressources importées (les captures d'écran des pages enregistrées en favoris y figureraient également, bien que ce module n'active pas la capture d'écran par Headless Chrome) résident toutes deux sur le volume NFS partagé de la plateforme, monté sur `/data`.

- **Console :** Filestore → instances (si `Services_GCP` a créé une instance Filestore gérée) ou Compute Engine → la VM NFS autogérée.
- **CLI :**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour en savoir plus sur le modèle de découverte et de montage NFS.

### D. Secret Manager {#d-secret-manager}

Deux secrets sont générés automatiquement : `NEXTAUTH_SECRET` (signature JWT de session)
et `MEILI_MASTER_KEY` (partagé entre l'application et son sidecar Meilisearch).

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~karakeep"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

### E. Réseau et ingress {#e-networking--ingress}

Le service est accessible à son URL `run.app` par défaut. Un équilibreur de charge
HTTPS externe avec un domaine personnalisé, Cloud CDN et Cloud Armor peut être
superposé.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de
  charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  ```

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les journaux de conteneurs sont acheminés vers Cloud Logging ; les métriques
Cloud Run sont acheminées vers Cloud Monitoring, avec des tests de
disponibilité et des politiques d'alerte optionnels.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de
  bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Karakeep {#3-karakeep-application-behaviour}

- **Pas de job de configuration de base de données au premier déploiement.** Karakeep gère son propre schéma SQLite et ses migrations en interne au démarrage — il n'y a pas de `db-init` job séparé à inspecter.
- **La recherche dépend de l'accessibilité du sidecar.** Si le service Meilisearch ne parvient pas à démarrer, la recherche s'arrête silencieusement de fonctionner : l'ajout de favoris, le tagging et la navigation continuent de fonctionner, mais rien n'est trouvable via la recherche.
- **Chemin de santé.** Les sondes de vivacité et de santé ciblent `/` — la page de connexion/d'accueil publique de Karakeep.
- **Le travail asynchrone (exploration de liens, étiquetage par IA) s'exécute au sein du processus.** Avec les valeurs par défaut (`cpu_always_allocated = true`, `min_instance_count = 1`), il s'effectue entre les requêtes. Avec `min_instance_count = 0`, il se met en pause lorsque le site est mis à l'échelle à zéro et reprend à la requête suivante.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la
plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour
Karakeep sont listés ; toutes les autres entrées sont héritées de
[App_CloudRun](App_CloudRun.md) avec son comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `karakeep` | Nom de base des ressources. Ne le modifiez pas après le premier déploiement. |
| `application_version` | `latest` | Version de Karakeep à exécuter, sous forme de tag exact de son image. `latest` désigne la version testée `0.36.0`, afin qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et faites un apply. Un tag mobile tel que `release` suit chaque nouvelle version sans test et n'est pas recommandé. |
| `registration` | `auto` | Qui peut créer un compte. `auto` : fermé sur un site neuf, inchangé sur un site existant. `closed` : personne ne s'inscrit. `open` : toute personne connaissant l'adresse. |
| `admin_email` | `admin@example.com` | Adresse du premier compte. Utilisé une seule fois ; définissez la vôtre. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `container_image_source` | `custom` | `custom` ajoute le script de démarrage qui crée le premier compte d'un nouveau site. `prebuilt` exécute l'image officielle sans ce script : tout le monde peut alors s'inscrire. |
| `min_instance_count` | `1` | Un conteneur est toujours actif. `0` active la mise à l'échelle à zéro (scale-to-zero). |
| `max_instance_count` | `1` | **Épinglé (Pinned)** — Sécurité multi-writer SQLite sur NFS. Ne pas augmenter. |
| `container_port` | `3000` | Port par défaut natif de Karakeep. |
| `cpu_always_allocated` | `true` | Le vCPU est alloué en permanence, pour les tâches de fond. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Requis — la base de données SQLite et les actifs de Karakeep résident ici. |
| `nfs_mount_path` | `/data` | Valeur par défaut `DATA_DIR` de Karakeep. |
| `storage_buckets` | `[]` | Aucun bucket GCS provisionné — Karakeep utilise NFS, pas le stockage d'objets. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Fixe — aucune instance Cloud SQL n'est provisionnée. |

### Groupe 13 — Jobs et sidecars {#group-13--jobs--sidecars}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Non utilisé — Karakeep migre son propre schéma au démarrage. |
| `additional_services` | `[]` | Services *supplémentaires* configurables par l'utilisateur au-delà de ceux de Karakeep — le sidecar Meilisearch requis est déployé automatiquement et n'est pas représenté ici. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` / `liveness_probe` | HTTP `/` 30s de délai | Les sondes ciblent la page de connexion publique. |

---

## 5. Sorties {#5-outputs}

Retournées en cas de déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `database_instance_name` / `database_name` / `database_user` / `database_host` / `database_port` | Vide — non applicable (`database_type = "NONE"`). |
| `storage_buckets` | Vide — Karakeep persiste via NFS et non via GCS. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (connectez-vous avec admin_email, valeur par défaut admin@example.com). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur par défaut judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `max_instance_count` | `1` (valeur par défaut figée) | Critique | Augmenter cette valeur risque de corrompre SQLite en raison d'écritures NFS concurrentes — Karakeep ne dispose d'aucun autre backend de base de données de repli. |
| `registration` | `closed` | Élevé | Un site issu d'une ancienne version du module maintient les inscriptions ouvertes tant que vous ne modifiez pas ce paramètre. Vérifiez d'abord ses comptes pour y repérer des inconnus ; le premier compte dispose généralement des droits les plus étendus. |
| `enable_nfs` | `true` (par défaut) | Critique | Karakeep n'a nulle part ailleurs où stocker sa base de données et ses fichiers. Sans cela, le déploiement est refusé. |
| `container_image_source` | `prebuilt` (par défaut) | Élevé | `"custom"` déclenche un build Cloud Build inutile alors qu'aucun Dockerfile n'est configuré dans ce module — le build échouera. |
| Accessibilité du sidecar Meilisearch | Vérifier que `MEILI_ADDR` se résout après le déploiement | Moyen | Si le sidecar ne parvient pas à démarrer, la recherche s'arrête silencieusement de fonctionner tandis que le reste de l'application continue de fonctionner normalement — un état dégradé facile à manquer. |
| `NEXTAUTH_SECRET` (généré automatiquement) | Ne jamais faire pivoter après le premier démarrage | Critique | Faire pivoter cette valeur invalide toutes les sessions utilisateur actives. |
| Variable d'environnement `DATA_DIR` | Définir explicitement (ce module la définit toujours à `nfs_mount_path`) | Critique | La valeur par défaut propre à Karakeep est une **chaîne vide**, et non `/data` (cette valeur par défaut n'existe que dans le modèle docker-compose en amont). Si elle n'est pas définie, les migrations et le fichier SQLite se résolvent silencieusement vers le stockage éphémère au lieu du montage NFS — constaté en production : l'inscription renvoie des erreurs 500 avec `SqliteError: no such table: user` tant que ce n'est pas corrigé. |

---

Pour en savoir plus sur le comportement du socle mentionné tout au long de ce document — identité du service, mise à l'échelle et concurrence, trafic entrant et répartition de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_CloudRun](App_CloudRun.md)**. La configuration applicative spécifique à Karakeep partagée avec la variante GKE est décrite dans **[Karakeep_Common](Karakeep_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Karakeep sur Cloud Run](../labs/Karakeep_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Karakeep sur GKE Autopilot](Karakeep_GKE.md) — la même application sur Kubernetes, pour lorsque vous avez besoin de l'autre cible de déploiement.
- [Karakeep Common — Configuration d'application partagée](Karakeep_Common.md) — la configuration partagée par les deux cibles de déploiement.
