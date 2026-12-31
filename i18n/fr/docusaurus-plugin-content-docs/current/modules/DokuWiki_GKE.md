---
title: "DokuWiki sur GKE Autopilot"
description: "Référence de configuration pour le déploiement de DokuWiki sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/DokuWiki_GKE.md @ 2ea88681 sha256:989a1a52fad9 -->

# DokuWiki sur GKE Autopilot {#dokuwiki-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/DokuWiki_GKE.png" alt="DokuWiki on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

DokuWiki est un **wiki en fichiers plats** léger et conforme aux standards (sans base de données) qui
stocke l'ensemble de son contenu (pages, médias, plugins, utilisateurs et configuration) sous forme de
fichiers sur disque. Ce module déploie DokuWiki sur **GKE Autopilot** par-dessus le
socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google
Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par DokuWiki ainsi que sur la manière de les explorer
et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à
toutes les applications GKE — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor,
IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie
du déploiement —, reportez-vous au [guide du module socle App_GKE](App_GKE.md) plutôt que de les répéter
ici.

---

## Ce que coûte DokuWiki sur RAD et comment cela se compare {#what-dokuwiki-costs-on-rad-and-how-that-compares}

**DokuWiki sur le module GKE Autopilot de RAD coûte environ 24,04 $ par mois.** Un serveur autogéré revient moins cher en espèces, mais vous gérez vous-même l'OS, les correctifs de sécurité et les mises à niveau. Pour un coût minimal, le [guide Cloud Run](DokuWiki_CloudRun.md) exécute le même DokuWiki pour environ 16,78 $ par mois. Les chiffres sont valables au 8 octobre 2026 ; les sources sont répertoriées à la fin de cette section.

Si vous n'en avez besoin que de temps en temps (études, démo, activité saisonnière), un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, ce qui réduit ces 24,04 $ à quelques dollars par mois. Voir **Le suspendre gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 40 crédits (4 $ au prix de la recharge) | 36 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civique UTC) offertes puis 2 crédits chacune, et aucun frais en cas de suppression ou de build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **24,04 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Facturé à l'heure en crédits ; RAD publie **63 crédits par jour**, soit environ 1 890 par mois (environ 189 $ au prix de la recharge ; estimé à partir des prix publics de Google, et incluant les frais de cluster) |
| Qui possède quoi | Vous êtes propriétaire du projet et de sa facturation ; RAD le déploie et le met à jour | RAD est propriétaire du projet, avec des garde-fous, des quotas et des alertes de budget ; vous obtenez l'accès à la console, et un solde minimum acheté est maintenu en réserve |

**Pourquoi les deux colonnes diffèrent.** Le montant géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ par mois) et le socle partagé du projet. Dans votre propre projet, le niveau gratuit de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre pour un projet personnel. Ce montant est estimé à partir des prix publics de Google, car l'historique GKE géré par RAD est encore insuffisant pour le mesurer ; par conséquent, la confirmation de déploiement ne l'affiche pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins sur une formule mensuelle. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 0,5 vCPU / 0,5 Go | 18,04 $ |
| Cloud NAT et réseau | 5 $ |
| Cloud Storage (compléments, sauvegardes) | 1 $ |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre unique cluster, sinon ~73 $ |
| **Total** | **environ 24,04 $** |

### Comment cela se compare {#how-it-compares}

- DokuWiki ne dispose pas d'offre cloud commerciale officielle à comparer — aucun fournisseur ne vend d'« hébergement DokuWiki » de la même manière qu'Odoo ou Documenso vendent le leur. La comparaison honnête est un VPS nu : même la plus petite et la moins chère des offres de Hetzner ou DigitalOcean fait tourner confortablement un wiki en fichiers plats sans base de données, bien en dessous de la classe 2 vCPU à ~24 $/mois que ces fournisseurs facturent pour une application plus lourde.
- Ce pour quoi vous payez RAD ici concerne moins la puissance de calcul brute — DokuWiki est déjà presque gratuit à faire tourner — que le fait de ne pas avoir à maintenir vous-même l'OS, le certificat TLS et le stockage basé sur GCS.

### Le suspendre gratuitement : supprimer un projet géré par RAD, le restaurer quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si DokuWiki s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une seconde option qui va bien
au-delà de la mise à l'échelle à zéro : **supprimer l'ensemble du projet et le restaurer dans les 30 jours pour presque
rien.** Cette approche convient bien mieux à un DokuWiki dont vous n'avez besoin que ponctuellement (études, démo, activité
saisonnière) que de le faire tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration. Par conséquent, la restauration ne peut pas être considérée comme un moyen fiable de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si la restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google
  de supprimer le projet. Google ne supprime pas le projet immédiatement : il le conserve, récupérable,
  pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est appliqué pendant cette attente. Contrairement à la
  suppression d'un seul module, cela ne démonte pas le pod GKE ou son compartiment de stockage un par un — l'ensemble du projet,
  ainsi que tout ce qu'il contient, s'arrête tout simplement.
- **La restauration est une vérification, pas un re-build.** Dans les 30 jours, le propriétaire
  du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation,
  puis vous invite à lancer un **Update** (mise à jour) sur chaque déploiement pour confirmer que tout est revenu. Étant donné
  que rien n'a été détruit individuellement, cette mise à jour retrouve les mêmes ressources déjà présentes — il
  s'agit d'une vérification et non d'un re-build, et une mise à jour ne facture jamais à nouveau les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ainsi, un mois d'utilisation occasionnelle peut coûter quelques dollars, et non les 189 $ par mois nécessaires pour le maintenir actif.** Déployez DokuWiki, utilisez-le
  pendant un certain temps, supprimez le projet. Restaurez-le la prochaine fois que vous en avez besoin, confirmez avec Update, et
  supprimez-le à nouveau lorsque vous avez terminé. Vous payez uniquement les frais de module une seule fois ainsi que
  les heures pendant lesquelles DokuWiki a réellement été en ligne.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet apporté par vos soins pour lequel RAD gère uniquement
  la facturation), et vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime
  définitivement. La restauration est admise de la même manière que la création d'un nouveau projet : votre solde de crédits achetés
  doit toujours atteindre le seuil plancher du palier (les 100 crédits du palier bac à sable utilisés pour la plupart des études et démos suffisent).
  Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Une lacune réelle, qui compte encore plus ici que pour une application adossée à une base de données.** DokuWiki ne dispose d'aucune
  base de données distincte sur laquelle s'appuyer — le compartiment de stockage contenant vos pages et vos médias est votre unique
  copie. Il conserve les objets supprimés pendant seulement 7 jours (suppression douce Cloud Storage, telle que configurée par le module),
  ne comptez donc pas dessus une fois le projet supprimé, même si le projet lui-même reste récupérable
  pendant 30 jours. Copiez le contenu du compartiment hors du projet avant la suppression si votre wiki contient des éléments que vous n'avez
  pas sauvegardés ailleurs.


### Payez uniquement pendant votre utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

GKE conserve au moins un pod en cours d'exécution, de sorte qu'il ne descend jamais à zéro de lui-même. L'option ci-dessus
s'applique uniquement à un projet géré par RAD ; **dans votre propre projet, ou une fois la fenêtre de 30 jours
écoulée, la façon d'arrêter de payer est de supprimer le déploiement et de le redéployer lorsque vous en avez
besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 40 crédits (4,00 $), et environ une heure, car RAD recrée le projet et les services partagés avant DokuWiki. La suppression permet de faire des économies dès lors que DokuWiki resterait autrement inutilisé
  pendant environ **6 jours ou plus** dans votre propre projet (environ 0,80 $ par jour), ou environ
  **1 jour ou plus** dans un projet géré par RAD (63 crédits par jour).
- **Supprimez tout ce que DokuWiki utilise.** DokuWiki n'a pas de base de données ni de VM distincte — son seul coût de fonctionnement est son propre calcul et un peu de réseau —, sa suppression stoppe donc l'essentiel de ses coûts propres immédiatement.
- **Conservez vos données d'abord.** DokuWiki conserve l'intégralité de son wiki (pages, médias, plugins et configuration) dans ce unique compartiment de stockage, et celui-ci est supprimé avec le déploiement. Copiez son contenu (vers Google Drive ou un compartiment que vous conservez) avant la suppression si vous souhaitez garder votre wiki.
- **Notez vos paramètres.** RAD ne recrée pas un déploiement supprimé pour vous ; vous saisissez à nouveau les
  paramètres lors du déploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient
  DokuWiki dans son propre projet Google Cloud pendant une durée allant de 15 minutes à 24 heures, dans le cadre d'un quota défini par
  le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour la sienne.
  Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute DokuWiki pour un client à partir d'un
  portefeuille cloisonné qu'il alimente, et règle directement avec le client. Si le solde du portefeuille faibli,
  la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le
  partenaire rétrocède le projet et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR,
par carte, virement bancaire ou mobile money.

**Sources (8 octobre 2026) :** Prix publics Google Cloud issus de l'API Cloud Billing Catalog ;
tarifs propres à RAD et estimations de crédits journaliers issus de [radmodules.dev/pricing](https://radmodules.dev/pricing) ;
[Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects)
pour les mécanismes et la fenêtre de pause/restauration.


## 1. Vue d'ensemble {#1-overview}

DokuWiki s'exécute en tant que charge de travail PHP/Apache sur GKE Autopilot. S'agissant d'un wiki stateful
en fichiers plats, cette variante le déploie sous la forme d'un **StatefulSet** avec un volume persistant durable
PersistentVolumeClaim (PVC) de type bloc, et non sous la forme d'un Deployment stateless. Le déploiement relie un ensemble
délibérément restreint de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Pod PHP/Apache sur le port 8080, 500m vCPU / 512 Mo par défaut ; **StatefulSet** |
| Base de données | **Aucune** | DokuWiki est un wiki en fichiers plats — `database_type = "NONE"`, aucune instance Cloud SQL provisionnée |
| Stockage persistant | Persistent Disk (PVC bloc) | Un PVC bloc monté à l'emplacement `/storage` détient *l'intégralité* de l'état du wiki |
| Cache & file d'attente | **Aucun** | Pas de Redis ; DokuWiki ne dispose pas de modèle de file d'attente/worker |
| Secrets | Secret Manager | Mot de passe généré du premier administrateur, `admin` |
| Ingress | Cloud Load Balancing | Service LoadBalancer externe par défaut ; domaine personnalisé optionnel + certificat géré |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Pas de base de données.** DokuWiki stocke tout dans le répertoire de fichiers plats `/storage`.
  `database_type` est figé sur `"NONE"` ; une vérification de validation au moment du plan rejette toute autre
  valeur. `enable_cloudsql_volume` est également `false`.
- **StatefulSet avec un PVC bloc.** `stateful_pvc_enabled = true` et
  `stateful_pvc_mount_path = "/storage"`, de sorte que `workload_type` sélectionne automatiquement
  `StatefulSet` (conservez `workload_type = null`). Un PVC bloc gère le verrouillage
  de fichiers plats de DokuWiki bien mieux que gcsfuse — c'est la variante recommandée pour
  l'édition concurrente.
- **Tout l'état réside sur le PVC.** La variante GKE supprime le volume/compartiment GCS par défaut
  du module commun (`gcs_volumes = []`, `module_storage_buckets = []`) ; la persistance
  repose uniquement sur le PVC bloc `/storage` (`stateful_pvc_size = 10Gi` par défaut).
- **Un réplica minimum est maintenu** (GKE ne prend pas en charge la mise à l'échelle à zéro ;
  `min_instance_count = 1`). Maintenez le nombre de réplicas à un niveau bas — les PVC par pod d'un StatefulSet ne sont pas
  partagés, de sorte que plusieurs réplicas **ne** partagent **pas** le contenu du wiki.
- **L'administrateur existe avant que le site ne soit accessible.** Un nouveau wiki démarre avec
  l'administrateur `admin` et un mot de passe généré dans Secret Manager (sortie
  `admin_password_secret`), afin qu'aucun visiteur ne puisse se l'approprier. Un wiki configuré au préalable
  conserve ses comptes, mots de passe et paramètres ; pour celui-ci, ce secret n'est pas utilisé.
- **LoadBalancer externe par défaut** (`service_type = LoadBalancer`) de sorte que le wiki soit
  accessible sur une IP externe. Activez IAP ou un domaine personnalisé selon les besoins.

---

## 2. Services Google Cloud & Comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail DokuWiki {#a-gke-autopilot--the-dokuwiki-workload}

Les pods DokuWiki sont planifiés sur Autopilot, qui facture le processeur et la mémoire que les pods
demandent réellement. DokuWiki étant stateful, il s'exécute sous la forme d'un **StatefulSet** avec un
PVC bloc par pod.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail DokuWiki pour afficher
  les pods et les événements. Kubernetes Engine → Services & Ingress affiche l'IP externe.
- **CLI :**
  ```bash
  kubectl get statefulset,pods,svc,pvc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  kubectl describe pvc -n "$NAMESPACE"          # PVC bound to the /storage disk
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type
de charge de travail (Deployment vs StatefulSet) sont gérés.

### B. Base de données — non utilisée {#b-database--not-used}

DokuWiki n'utilise **pas** de base de données. `database_type = "NONE"`, aucune instance Cloud SQL
n'est créée, aucun job `db-init` ne s'exécute et `enable_cloudsql_volume = false` (pas de conteneur
sidecar Auth Proxy). La règle de validation au moment du plan dans le module rejette tout `database_type` non égal à `NONE`.

### C. Stockage persistant — le PVC bloc `/storage` {#c-persistent-storage--the-storage-block-pvc}

L'intégralité de l'état de DokuWiki réside sur un **PersistentVolumeClaim de type bloc** (un disque persistant Compute Engine
Persistent Disk) monté à l'emplacement `/storage`. Celui-ci est provisionné par le
`volumeClaimTemplate` du StatefulSet ; il n'y a **pas** de compartiment Cloud Storage sur cette variante.

- **Console :** Kubernetes Engine → Storage (Stockage) → Persistent Volume Claims ; Compute Engine →
  Disks (Disques) pour le disque sous-jacent.
- **CLI :**
  ```bash
  kubectl get pvc -n "$NAMESPACE"
  kubectl describe pvc -n "$NAMESPACE"
  # Browse the wiki data on the running pod:
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- ls -la /storage/data/pages
  ```

Augmentez `stateful_pvc_size` avant le déploiement si vous prévoyez de grandes bibliothèques de médias ;
redimensionner un PVC lié par la suite dépend de la prise en charge de l'extension par la StorageClass.

### D. Redis — non utilisé {#d-redis--not-used}

DokuWiki ne dispose d'aucune file d'attente ni de modèle de worker et n'utilise pas Redis. `enable_redis` est désactivé par
défaut et il n'y a aucune raison de l'activer.

### E. Secret Manager — mot de passe administrateur {#e-secret-manager--administrator-password}

Le mot de passe généré de l'administrateur `admin` est stocké en tant
qu'`secret-<prefix>-<app>-admin-password` ; la sortie `admin_password_secret` nomme le
secret. Il est lu uniquement tant que le wiki n'a pas d'administrateur : un mot de passe modifié ultérieurement dans
DokuWiki n'est pas réécrit, et la modification du secret ne modifie pas DokuWiki.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~dokuwiki"
  ```

### F. Réseau & ingress {#f-networking--ingress}

Par défaut, la charge de travail est exposée via une IP de Cloud Load Balancing externe
(`service_type = LoadBalancer`). Un domaine personnalisé avec un certificat géré par Google peut
être activé, et une adresse IP statique peut être réservée pour que l'adresse survive aux redéploiements.

- **Console :** Network services (Services réseau) → Load balancing (Équilibrage de charge) ; VPC network (Réseau VPC) → IP addresses (Adresses IP).
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails des adresses IP statiques.

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

La sortie standard/erreur standard des pods (logs Apache) est acheminée vers Cloud Logging ; les métriques GKE sont acheminées vers Cloud
Monitoring. Des tests de disponibilité et des règles d'alerte optionnels sont disponibles.

- **Console :** Logging → Logs Explorer (Explorateur de logs) ; Monitoring → Dashboards (Tableaux de bord) / Alerting (Alertes).
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application DokuWiki {#3-dokuwiki-application-behaviour}

- **Pas de base de données, pas de job d'initialisation.** Il n'y a pas de schéma à créer ni de job `db-init`.
  `initialization_jobs` est vide. Le premier démarrage ensemence le PVC `/storage` avec le wiki
  par défaut (géré par le point d'entrée de l'image amont) s'il est vide.
- **Première connexion.** Connectez-vous en tant qu'`admin` avec le mot de passe provenant du secret nommé par la
  sortie `admin_password_secret`, et modifiez-le. `/install.php` n'est pas nécessaire : sur un nouveau
  wiki, le point d'entrée exécute l'installateur de DokuWiki avant que le site ne soit accessible. Tout le monde
  peut lire, les utilisateurs connectés peuvent écrire, et les visiteurs ne peuvent pas s'inscrire eux-mêmes. Si
  l'administrateur ne peut pas être créé, le conteneur s'arrête et redémarre au lieu d'ouvrir le site.
- **Tout l'état réside sur le PVC.** La suppression du PVC (ou du StatefulSet avec son PVC)
  détruit le wiki. Sauvegardez le disque avant le démontage si vous devez conserver du contenu.
- **StatefulSet, pas Deployment.** DokuWiki est stateful ; `stateful_pvc_enabled = true`
  sélectionne automatiquement `workload_type = "StatefulSet"`. Ne définissez **pas** `workload_type =
  "Deployment"` en même temps — cette combinaison échoue au moment du plan.
- **Les réplicas ne partagent pas le contenu.** Chaque pod du StatefulSet obtient son propre PVC, de sorte qu'une mise à l'échelle
  au-delà de 1 réplica attribue à chaque pod un wiki *séparé et vide*. Maintenez `min`/`max` à 1 à moins
  d'avoir un plan de stockage partagé externe ; DokuWiki ne dispose d'aucun clustering intégré.
- **Pas de migrations automatiques.** La mise à niveau d'`application_version` déploie un moteur DokuWiki plus récent
  qui lit les mêmes données `/storage` ; il n'y a pas d'étape de migration.
- **Chemin de santé.** Les sondes de démarrage, de vivacité et de disponibilité (readiness) ciblent toutes `/` — DokuWiki
  y sert sa page d'accueil sans authentification, de sorte que la sonde réussit dès que
  Apache est opérationnel. Le premier démarrage s'effectue en quelques secondes (pas de migrations de base de données).
- **Inspecter les montages et variables d'environnement du pod :**
  ```bash
  kubectl get statefulset <service-name> -n "$NAMESPACE" -o \
    jsonpath='{.spec.template.spec.containers[0].volumeMounts}' ; echo
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plateforme de déploiement. Seuls les paramètres
spécifiques ou notables pour DokuWiki sont répertoriés ; chaque autre paramètre d'entrée est hérité d'
[App_GKE](App_GKE.md) avec son comportement et ses valeurs par défaut standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `dokuwiki` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Tag d'image DokuWiki ; `latest` se résout en une version datée épinglée (`2024-02-06b`) au moment du build. Épinglez une version spécifique pour la production. |

### Groupe 4 — Exécution & Mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner l'infrastructure uniquement. |
| `min_instance_count` | `1` | Réplicas minimum ; GKE exige ≥ 1. Maintenez à 1 — les PVCs StatefulSet ne sont pas partagés. |
| `max_instance_count` | `1` | Plafond de coût. Ne pas dépasser 1 pour un wiki partagé — chaque pod obtient son propre PVC vide. |
| `container_port` | `8080` | Apache écoute sur le port 8080. |
| `container_resources` | `{ cpu_limit = "500m", memory_limit = "512Mi" }` | DokuWiki est léger. |
| `enable_cloudsql_volume` | `false` | Pas de base de données — pas de conteneur sidecar Auth Proxy. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image DokuWiki dans Artifact Registry. |

### Groupe 6 — Back-end GKE & Cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Expose DokuWiki sur une adresse IP externe. |
| `workload_type` | `null` | Laisser vide (null) — `stateful_pvc_enabled = true` sélectionne automatiquement `StatefulSet`. |

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | Associe `/storage` à un PVC bloc durable. Sélectionne automatiquement `StatefulSet`. |
| `stateful_pvc_size` | `10Gi` | Taille du PVC par pod pour le contenu/les médias du wiki. Dimensionnez en amont pour les grands médias. |
| `stateful_pvc_mount_path` | `/storage` | Doit correspondre au répertoire de données de DokuWiki pour que le contenu persiste. |
| `stateful_pvc_storage_class` | `standard-rwo` | StorageClass pour le PVC. |

### Groupe 16 — Back-end de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | **Doit rester `NONE`.** Une vérification au moment du plan rejette toute autre valeur. |

_Tous les autres paramètres d'entrée suivent le comportement standard d'[App_GKE](App_GKE.md)._

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de
localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP au sein du cluster. |
| `stage_service_cluster_ips` | Table de correspondance des ClusterIP pour les services spécifiques à l'environnement (stage). |
| `service_external_ip` | Adresse IP externe LoadBalancer (lorsqu'une IP statique est réservée). |
| `service_url` | URL pour accéder à DokuWiki. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du premier administrateur (`admin`). |
| `storage_buckets` | Compartiments Cloud Storage créés (vides sur GKE — la persistance est assurée par le PVC bloc). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | État de la surveillance (monitoring) et canaux. |
| `initialization_jobs` | Noms des jobs de configuration (vides — DokuWiki n'en a aucun). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `cicd_configuration` | État et détails de la CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État de VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journaux d'audit et état CMEK. |

---

## 6. Pièges de configuration & Valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment du plan — IAP sans identités autorisées, `min_instance_count` supérieur à `max`, un `Deployment` workload_type associé à `stateful_pvc_enabled = true`, des valeurs d'`quota_memory_*` en entiers bruts — ainsi que des règles spécifiques au module pour un `database_type` non égal à `NONE`. Une configuration non valide provoque l'échec du **plan** avec un message d'erreur clair et explicite avant qu'aucune ressource ne soit créée. Par conséquent, la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| PVC bloc `/storage` | Ne jamais supprimer après le premier déploiement | Critique | Le PVC *est* le wiki — le supprimer (ou supprimer le StatefulSet avec son PVC) entraîne la perte de toutes les pages, des médias et des utilisateurs. Sauvegardez le disque avant le démontage. |
| `database_type` | `NONE` | Critique | Toute autre valeur provoque l'échec de la règle de validation au moment du plan ; si elle est contournée, cela provisionne une instance Cloud SQL inutilisée et génère des coûts. |
| Premier administrateur | Se connecter en tant qu'`admin` et modifier le mot de passe généré | Moyen | Le mot de passe reste lisible dans Secret Manager pour toute personne ayant accès aux secrets du projet tant qu'il n'est pas modifié dans le wiki. |
| `workload_type` | `null` (auto → StatefulSet) | Élevé | Définir `Deployment` en même temps qu'`stateful_pvc_enabled = true` échoue au moment du plan ; un Deployment standard entraînerait une perte de données lors d'un replanification. |
| `min_instance_count` / `max_instance_count` | `1` pour un wiki partagé | Élevé | Chaque pod StatefulSet obtient son propre PVC vide — une mise à l'échelle au-delà de 1 répartit les utilisateurs sur des wikis séparés et non synchronisés. |
| `stateful_pvc_mount_path` | `/storage` | Élevé | Un chemin différent laisse le répertoire de données de DokuWiki sur le système de fichiers racine éphémère du pod — le contenu est perdu à chaque replanification. |
| `stateful_pvc_size` | Dimensionner en amont (`10Gi`+) | Moyen | Les PVCs sous-dimensionnés se remplissent avec les médias ; l'extension en ligne dépend de la StorageClass. |
| `quota_memory_requests` / `_limits` | Unités binaires (`4Gi`, `8192Mi`) | Critique | Les entiers bruts correspondent à des octets et bloquent toute planification de pod dans l'espace de noms. |
| `service_type` | `LoadBalancer` (ou IAP/domaine) | Moyen | `ClusterIP` rend le wiki inaccessible depuis l'extérieur du cluster sans ingress supplémentaire. |
| `memory_limit` (`container_resources`) | `512Mi` | Moyen | En dessous de 256 Mo, le processus PHP/Apache peut subir une erreur OOM sous charge. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity,
mise à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization,
VPC-SC, sauvegardes et mise en miroir d'images — consultez **[App_GKE](App_GKE.md)**. La configuration
d'application spécifique à DokuWiki partagée avec la variante Cloud Run est décrite dans
**[DokuWiki_Common](DokuWiki_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : DokuWiki sur GKE Autopilot](../labs/DokuWiki_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [DokuWiki sur Google Cloud Run](DokuWiki_CloudRun.md) — la même application sur Cloud Run, pour les cas où vous avez besoin de l'autre cible de déploiement.
- [DokuWiki Commun — Configuration d'application partagée](DokuWiki_Common.md) — la configuration partagée par les deux cibles de déploiement.
