---
title: "Karakeep sur GKE Autopilot"
description: "Référence de configuration pour le déploiement de Karakeep sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Karakeep_GKE.md @ 3ab7d334 sha256:cc3a45923ad3 -->

# Karakeep sur GKE Autopilot {#karakeep-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Karakeep_GKE.png" alt="Karakeep sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Karakeep est une application open source, auto-hébergeable, qui permet de
sauvegarder tout (liens, notes et images) avec un taggage automatique basé sur
l'IA et une recherche en texte intégral/sémantique. Ce module déploie Karakeep
sur **GKE Autopilot** au-dessus du socle [App_GKE](App_GKE.md), qui provisionne
et gère l'infrastructure partagée de Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Karakeep et sur la
manière de les explorer et de les exploiter depuis la console Google Cloud et la
ligne de commande. Pour les mécanismes communs à toutes les applications GKE —
Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement
— reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les
répéter ici.

---

## Ce que coûte Karakeep sur RAD, et comment cela se compare {#what-karakeep-costs-on-rad-and-how-that-compares}

**Karakeep sur le module GKE de RAD coûte environ 54 $ US par mois dans votre
propre projet, plus des frais de module de 40 crédits (4 $ US) une fois par
déploiement.** Si vous n'en avez besoin que pour un projet limité, consultez la
section "Mettez-le en pause gratuitement" ci-dessous pour arrêter de payer sans
perdre vos favoris. Karakeep est également livré sous forme de module Cloud Run,
qui est l'option la moins chère ici (environ 30 $ US/mois) — consultez le guide
Cloud Run, sauf si vous utilisez déjà GKE Autopilot pour d'autres applications.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 40 crédits (4,00 $ US) | 36 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation, environ **53,72 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **93 crédits par jour**, soit environ 2 790 par mois (environ 279 $ US au prix de la recharge ; estimé à partir des prix catalogue de Google, et incluant les frais de cluster) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

**Pourquoi les deux colonnes diffèrent.** Le chiffre géré par RAD inclut les
frais de gestion du cluster GKE (environ 73 $ US par mois) et le socle partagé
du projet. Dans votre propre projet, le niveau gratuit de Google couvre les
frais de gestion d'un cluster par compte de facturation, ce que le chiffre du
projet propre suppose. Il est estimé à partir des prix catalogue de Google, car
il n'y a pas encore assez d'historique GKE géré par RAD pour le mesurer, donc la
confirmation de déploiement ne le cite pas. Une deuxième application GKE dans le
même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que
soit le montant : une fois par compte, pour un module que vous déployez et payez
vous-même (dans une solution, les frais d'une application : la première à
réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ US pour une recharge ponctuelle, moins sur un plan. Dans
un projet géré par RAD, la base de données, le serveur de fichiers et le réseau
sont partagés par toutes les applications du projet, donc une deuxième
application n'ajoute pas une deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix
catalogue Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 1x vCPU / 0,5 Gio | 34,29 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5,00 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ US |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ si c'est votre seul cluster, sinon ~73 $ |
| **Total** | **environ 53,72 $ US** |

### Comment cela se compare {#how-it-compares}

- Karakeep (anciennement Hoarder) n'a pas de plan SaaS hébergé officiel à
  comparer — il est distribué purement comme une application auto-hébergée avec
  une base de données SQLite intégrée — donc la comparaison honnête est un
  serveur nu.
- Son empreinte est légère (1 vCPU, 0,5 Gio), donc même un niveau de VPS moins
  cher/plus petit que ceux ci-dessous le ferait fonctionner confortablement ;
  pour référence, un droplet Hetzner CPX22 ou DigitalOcean 2 vCPU/4 Go coûte
  environ 24 $/mois.
- Ce que RAD ajoute par rapport à un VPS nu : le partage NFS pour les images et
  pièces jointes téléchargées, la gestion du réseau et la surveillance — la base
  de données SQLite de Karakeep n'a pas besoin de service de base de données
  séparé à administrer, donc l'écart ici est principalement le stockage et la
  commodité opérationnelle plutôt que l'entretien de la base de données.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Karakeep s'exécute dans un projet géré par RAD pour vous et que vous prévoyez d'y revenir (une pause entre deux cours, un creux saisonnier ou tout simplement l'incertitude quant à votre besoin le mois prochain), c'est la meilleure option, et elle ne coûte presque rien.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration. Par conséquent, la restauration ne peut pas être considérée comme un moyen fiable de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. En cas d'échec de la restauration, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet : il s'agit de la suppression logique (soft delete) récupérable de 30 jours propre à Google. Contrairement à la suppression de Karakeep en tant que module unique, cela ne détruit pas le service Cloud Run/GKE, le serveur de fichiers NFS et la mise en réseau un par un — le projet entier s'arrête tout simplement, et aucun frais n'est facturé pendant cette attente, puisque la facturation est déjà dissociée.

La restauration, effectuée dans un délai de 30 jours et uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et rattaché son compte de facturation, puis vous invite à exécuter Update (Mettre à jour) sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucun élément n'a été détruit individuellement, cette mise à jour (Update) retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification et non d'une reconstruction, et une mise à jour ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Ce que cela implique : vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez le restaurer vous-même dans les 30 jours (passé ce délai, Google le supprime définitivement) et la restauration est traitée comme la création d'un nouveau projet. Par conséquent, votre solde de crédits achetés doit toujours dépasser le seuil minimal du palier (100 crédits pour le palier sandbox utilisé par la plupart conviennent). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.

Une véritable lacune : les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module). Ne comptez donc pas dessus une fois que vous supprimez le projet, même si le projet lui-même est récupérable pendant 30 jours. L'exportation nocturne propre à Karakeep de sa base de données SQLite et des fichiers téléchargés est conservée dans ce bucket ; pour une installation par défaut, c'est la seule copie de vos favoris qui vaille la peine d'être conservée.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois que la fenêtre de 30 jours ci-dessus est
passée, la solution de repli consiste à supprimer Karakeep purement et
simplement et à le redéployer plus tard.

- **Ce que coûte un redéploiement :** les frais de module à nouveau (les builds
  sont inclus) — les frais de module indiqués ci-dessus.
- **Quand cela en vaut la peine :** la suppression ne permet d'économiser de
  l'argent que si Karakeep resterait inutilisé pendant environ 2 jours ou plus
  dans votre propre projet (moins d'une journée dans un projet géré par RAD).
  Les frais de gestion du cluster GKE et la VM NFS représentent la majeure
  partie du coût d'exécution ici, donc la suppression de Karakeep seul ne
  permet d'économiser que sa propre part si l'un ou l'autre est partagé avec
  d'autres applications.
- **Conservez d'abord les données.** Les sauvegardes nocturnes sont écrites
  dans un bucket à l'intérieur du déploiement, et ce bucket est supprimé avec
  lui — copiez la dernière sauvegarde (vers Google Drive, ou un bucket que vous
  conservez) avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour
  une classe. Chaque participant dispose de l'application dans son propre projet
  Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation
  définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit
  chaque participant paie la sienne. Tout est supprimé à la fin de la session et
  les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute
  l'application pour un client à partir d'un portefeuille cloisonné qu'il
  finance, et règle directement avec le client. Si le portefeuille est faible,
  la facturation est interrompue et les données sont conservées, de sorte que
  personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le
  projet et les déploiements deviennent la propriété du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF,
  NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud
Billing Catalog ; frais RAD et estimation des crédits quotidiens de
[radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Google Cloud :
supprimer et restaurer des
projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects)
pour le mécanisme de pause/restauration. Les prix changent ; vérifiez chaque
source avant de vous fier à un chiffre.

---

## 1. Vue d'ensemble {#1-overview}

Karakeep s'exécute en tant que charge de travail web Next.js, associée à un Service sidecar Meilisearch obligatoire pour la recherche. Contrairement à la plupart des applications de ce catalogue, elle n'utilise **aucune base de données relationnelle externe** — tout l'état réside dans une base de données SQLite intégrée ainsi que dans les fichiers téléchargés sur le volume NFS partagé de la plateforme :

| Fonctionnalité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pod Next.js, 1 vCPU / 512 Mo par défaut, épinglé à un unique réplica |
| Recherche | GKE Autopilot (Service interne) | Un sidecar Meilisearch requis, déployé automatiquement — non facultatif |
| Base de données | aucun | L'état réside dans une base de données SQLite intégrée, pas de Cloud SQL |
| Stockage d'objets | aucun (NFS à la place) | Les fichiers téléchargés persistent sur le volume NFS partagé de la plateforme, pas de GCS |
| Secrets | Secret Manager | Généré automatiquement `NEXTAUTH_SECRET` et `MEILI_MASTER_KEY` |
| Ingress | Cloud Load Balancing | LoadBalancer externe, domaine personnalisé facultatif + certificat géré |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Pas de Cloud SQL.** `database_type = "NONE"` — La base de données SQLite intégrée de Karakeep et les fichiers téléchargés résident tous deux sur le volume NFS partagé de la plateforme.
- **Réplica unique uniquement.** `max_instance_count = 1` — Plusieurs pods écrivant dans le même fichier SQLite via NFS risquent de corrompre les données, même avec le mode WAL désactivé.
- **Stratégie de déploiement `Recreate` appliquée automatiquement.** Le module socle (Foundation) détecte les applications s'appuyant sur NFS et utilise `Recreate` au lieu de `RollingUpdate`, évitant ainsi le blocage temporaire de deux pods en cours d'exécution qu'une mise à jour propagée (rolling update) provoquerait autrement.
- **Meilisearch est obligatoire, et non facultatif.** Déployé automatiquement en tant que Service Kubernetes purement interne. Sans lui, `MEILI_ADDR` de Karakeep n'est pas défini et la recherche est silencieusement désactivée.
- **Aucun build de conteneur personnalisé.** Le mode journal SQLite de Karakeep utilise déjà par défaut le mode `DELETE` compatible avec NFS — l'image officielle préconstruite est déployée telle quelle.
- **Le premier compte est créé avant que le site ne soit public.** Sur un site ne comportant aucun compte, le script de démarrage crée l'administrateur (`admin_email`, `admin@example.com` par défaut) avec le mot de passe généré issu du secret Secret Manager se terminant par `-admin-password`. Les comptes existants ne sont jamais modifiés ; s'ils ne peuvent pas être lus, le serveur web ne démarre pas. L'inscription est fermée sur un nouveau site ; un site existant conserve son paramètre. L'entrée `registration` décide : `auto`, `open` ou `closed`. L'administrateur ajoute des utilisateurs dans la page d'administration.
- **`NEXTAUTH_URL` utilise la substitution native Kubernetes `$(VAR)`** — `$(GKE_SERVICE_URL)` se résout en la propre valeur injectée par le module socle (Foundation) au démarrage du conteneur (contrairement à Cloud Run, où `$(VAR)` est transmis littéralement).

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que
`PROJECT`, `REGION` et `NAMESPACE` sont définis.

### A. GKE Autopilot — la charge de travail Karakeep {#a-gke-autopilot--the-karakeep-workload}

- **Console :** Kubernetes Engine → Charges de travail → sélectionnez la charge
  de travail Karakeep. Kubernetes Engine → Services et Ingress affiche l'IP
  externe.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  ```

Voir [App_GKE](App_GKE.md) pour la gestion d'Autopilot, de la mise à l'échelle
et du type de charge de travail.

### B. Meilisearch (required sidecar) {#b-meilisearch-required-sidecar}

Déployé automatiquement en tant que Kubernetes Service interne distinct. Son URL
est injectée automatiquement dans l'élément `MEILI_ADDR` de l'application principale. Son
index réside sur le stockage éphémère du sidecar (les services supplémentaires ne
partagent pas le volume NFS de l'application principale) et est reconstruit de
zéro à chaque redémarrage. Cela n'affecte que la disponibilité de la
recherche, pas la sécurité des données ; les favoris persistent sur l'élément
`/data` monté en NFS de l'application principale.

- **CLI :**
  ```bash
  kubectl get svc -n "$NAMESPACE" -l component=meilisearch
  kubectl logs -n "$NAMESPACE" deploy/<service>-meilisearch --tail=50
  ```

### C. NFS (Cloud Filestore or the self-managed NFS+Redis VM) {#c-nfs-cloud-filestore-or-the-self-managed-nfsredis-vm}

La base de données SQLite intégrée de Karakeep et ses assets importés résident
tous deux sur le volume NFS partagé de la plateforme, monté sur `/data`.

- **CLI :**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"
  ```

### D. Secret Manager {#d-secret-manager}

Deux secrets sont générés automatiquement : `NEXTAUTH_SECRET` et `MEILI_MASTER_KEY`.

- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~karakeep"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

### E. Réseau et ingress {#e-networking--ingress}

- **CLI :**
  ```bash
  kubectl get svc -n "$NAMESPACE" -o wide
  ```

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

- **CLI :**
  ```bash
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100 -f
  ```

---

## 3. Comportement de l'application Karakeep {#3-karakeep-application-behaviour}

- **Pas de job de configuration de base de données au premier déploiement.** Karakeep gère son propre schéma SQLite en interne au démarrage.
- **La recherche dépend de l'accessibilité du sidecar.** Si le service Meilisearch ne parvient pas à démarrer, la recherche cesse silencieusement de fonctionner, tandis que l'ajout de favoris continue.
- **Chemin de santé.** La sonde de démarrage cible `/` ; la sonde de vivacité (`health_check_config`) cible `/api/health`, qui renvoie un 200 littéral. `/` redirige vers `/signin` (307), et le chemin de vivacité est mis en miroir dans le test de disponibilité de la Gateway, qui considère une redirection comme non saine.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la
plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour
Karakeep sont listés ; toutes les autres entrées sont héritées de
[App_GKE](App_GKE.md) avec son comportement standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `karakeep` | Nom de base pour les ressources. |
| `application_version` | `latest` | Version de Karakeep à exécuter, sous forme de tag exact de son image. `latest` désigne la version testée `0.36.0`, afin qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et lancez un apply. Un tag mobile tel que `release` suit chaque nouvelle version sans test et n'est pas recommandé. |
| `registration` | `auto` | Qui peut créer un compte. `auto` : fermé sur un nouveau site, inchangé sur un site existant. `closed` : personne ne s'inscrit. `open` : toute personne connaissant l'adresse. |
| `admin_email` | `admin@example.com` | Adresse du premier compte. Utilisé une seule fois ; définissez la vôtre. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `container_image_source` | `custom` | `custom` ajoute le script de démarrage qui crée le premier compte d'un nouveau site. `prebuilt` exécute l'image officielle sans ce script : n'importe qui peut alors s'inscrire. |
| `min_instance_count` / `max_instance_count` | `0` / `1` | Réplica unique épinglé pour des raisons de sécurité avec SQLite sur NFS. |
| `container_port` | `3000` | Port par défaut natif de Karakeep. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Requis — la base de données SQLite et les ressources de Karakeep résident ici. |
| `nfs_mount_path` | `"/app/data"` | Le module définit `DATA_DIR` sur ce chemin. La variante Cloud Run utilise `/data` à la place — les deux fonctionnent, puisque `DATA_DIR` suit toujours le montage. |
| `stateful_pvc_enabled` | `null` | Non défini, donc la propre logique de résolution de `App_GKE` s'applique (pas de PVC). Karakeep utilise NFS, pas un PVC de bloc. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Fixe — aucune instance Cloud SQL n'est provisionnée. |

---

## 5. Sorties {#5-outputs}

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms Kubernetes. |
| `service_external_ip` | Adresse IP externe du LoadBalancer. |
| `database_instance_name` / `database_name` / `database_user` / `database_host` / `database_port` | Vide — non applicable. |
| `storage_buckets` | Vide — Karakeep persiste ses données via NFS. |
| `kubernetes_ready` | Indique si la charge de travail a atteint l'état Ready. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (connectez-vous avec admin_email, par défaut admin@example.com). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `max_instance_count` | `1` (valeur par défaut figée) | Critique | Augmenter cette valeur risque de corrompre la base de données SQLite en cas d'écritures NFS concurrentes. |
| `registration` | `closed` | Élevé | Un site provenant d'une version antérieure du module maintient l'inscription ouverte tant que vous ne définissez pas ce paramètre. Vérifiez d'abord ses comptes pour y traquer les inconnus ; le premier compte dispose généralement des droits les plus étendus. |
| `enable_nfs` | `true` (par défaut) | Critique | Sans cela, Karakeep a besoin de son propre disque (`stateful_pvc_enabled = true`, `workload_type = "StatefulSet"`). Si vous ne configurez ni l'un ni l'autre, le déploiement est refusé. Basculer de l'un à l'autre ne déplace pas vos données. |
| `container_image_source` | `prebuilt` (par défaut) | Élevé | `"custom"` déclenche un build Cloud Build inutile sans Dockerfile dans ce module. |
| Accessibilité du sidecar Meilisearch | Vérifier que `MEILI_ADDR` est résolu après le déploiement | Moyen | La recherche cesse silencieusement de fonctionner si le sidecar ne parvient pas à démarrer. |
| `NEXTAUTH_SECRET` (généré automatiquement) | Ne jamais faire pivoter après le premier démarrage | Critique | Faire pivoter cette valeur invalide toutes les sessions actives. |
| Variable d'environnement `DATA_DIR` | Définir explicitement (ce module la définit toujours à `nfs_mount_path`) | Critique | La valeur par défaut propre à Karakeep est une **chaîne vide**, et non `/data` (cette valeur par défaut n'existe que dans le modèle docker-compose en amont). Si vous laissez ce paramètre indéfini, les migrations et le fichier SQLite sont redirigés silencieusement vers un stockage éphémère au lieu du montage NFS. |
| Format de la valeur `additional_services[].secret_env_vars` | Nom de clé simple (par ex. `"MEILI_MASTER_KEY"`) | Élevé | Le Secret K8s consolidé par locataire de GKE stocke des clés nommées d'après la variable d'environnement elle-même — et **non** la chaîne brute du secret Secret Manager `secret_id` (qui relève de la convention Cloud Run). L'utilisation d'un mauvais format provoque `CreateContainerConfigError: couldn't find key <secret_id> in Secret <prefix>-secrets`. |

---

Pour le comportement du socle mentionné tout au long de ce document — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_GKE](App_GKE.md)**. La configuration de l'application spécifique à Karakeep et partagée avec la variante Cloud Run est décrite dans **[Karakeep_Common](Karakeep_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Karakeep sur GKE Autopilot](../labs/Karakeep_GKE.md) —
  déployez-le étape par étape, avec les écrans de la console et les commandes à
  chaque étape.
- [Karakeep sur Google Cloud Run](Karakeep_CloudRun.md) — la même application
  sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Karakeep Common — Configuration d'application partagée](Karakeep_Common.md)
  — la configuration partagée par les deux cibles de déploiement.
