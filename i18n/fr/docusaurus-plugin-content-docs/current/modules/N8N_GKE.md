---
title: "n8n sur GKE Autopilot"
description: "Référence de configuration pour le déploiement de n8n sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/N8N_GKE.md @ cd6b5825 sha256:76e00b82657d -->

# n8n sur GKE Autopilot {#n8n-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/N8N_GKE.png" alt="n8n on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

n8n est une plateforme d'automatisation de flux de travail à code équitable qui
connecte les API, les bases de données et les services avec un éditeur de nœuds
visuel. Ce module déploie n8n sur **GKE Autopilot** sur la base de la
fondation [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure
partagée de Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par n8n et sur la façon
de les explorer et de les exploiter depuis la console Google Cloud et la ligne
de commande. Pour les mécanismes communs à toutes les applications GKE —
Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC Service Controls, sauvegardes et cycle de vie du
déploiement — veuillez vous référer au [guide de la fondation
App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte N8N sur RAD, et comment cela se compare {#what-n8n-costs-on-rad-and-how-that-compares}

**L'exécution de N8N dans votre propre projet GCP coûte environ 149,81 $/mois en frais Google Cloud ; les frais de module de RAD sont de 300 crédits uniques (ou 270 crédits dans un projet géré par RAD), couvrant la configuration et le support — pas la facture cloud continue, que Google vous facture directement dans votre propre projet ou que RAD facture à l'heure en crédits dans un projet géré par RAD.**
Si un coût d'exécution inférieur est plus important que la cible de déploiement, consultez le guide Cloud Run pour l'option à moindre coût ; sinon, si vous déployez dans un projet géré par RAD, vous pouvez tout mettre en pause gratuitement lorsque vous ne l'utilisez pas — voir [Mettez-le en pause gratuitement](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | 300 crédits, une fois | 270 crédits, une fois (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | ~149,81 $/mois, facturé à votre propre compte de facturation au prix catalogue de Google | ~146 crédits/jour, facturé à l'heure par RAD au prix catalogue plus marge |

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | US$/mois (prix catalogue Google, us-central1) |
|---|---|
| Pod GKE Autopilot, 2x vCPU / 4 Gio | 79,35 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ |
| Frais de gestion de cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ si c'est votre seul cluster, sinon ~73 $ |
| **Total** | **149,81 $** |

### Comment cela se compare {#how-it-compares}

- Le cloud géré officiel de n8n (n8n Cloud) commence à **20 €/mois** facturé annuellement pour le plan Starter (2 500 exécutions de flux de travail) (source : https://n8n.io/pricing), géré par le projet lui-même sans infrastructure à exploiter — la comparaison qui importe ici est moins le prix affiché que de savoir si vous voulez le cloud du fournisseur ou votre propre projet GCP avec RAD le gérant.
- L'exécuter vous-même sur un VPS nu reste l'option la moins chère — Hetzner CPX22 (2 vCPU/4 Go) coûte environ **24 $/mois**, un Droplet DigitalOcean 2 vCPU/4 Go coûte également **24 $/mois**, et un GCP Compute Engine e2-standard-2 (2 vCPU/8 Go) coûte environ **49 $/mois** — plus le temps de l'administrateur pour les sauvegardes, les correctifs de sécurité et les mises à niveau, que le Cloud SQL géré par RAD, Secret Manager et la surveillance couvrent pour vous — mais le prix de RAD n'est jamais destiné à battre un VPS, seulement à remplacer le temps d'administration qu'un VPS nécessite encore.
- Dans tous les cas, il s'agit de l'épine dorsale de l'automatisation des flux de travail d'une équipe, donc le coût d'exécution ci-dessus est ce qui génère réellement la facture, pas les frais de module — et ce coût d'exécution est celui que vous pouvez mettre en pause (voir ci-dessous).

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

**C'est le titre pour un projet géré par RAD.** La suppression d'un projet géré par RAD
délie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le
projet — la suppression logique récupérable de 30 jours de Google. Contrairement à la
suppression d'un module, cela ne détruit pas Cloud SQL, aucune VM ou la ressource de calcul
une par une : l'ensemble du projet s'arrête simplement, et rien n'est facturé pendant qu'il
attend, car la facturation est déjà déliée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être invoquée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, dans les 30 jours et uniquement par le propriétaire du projet, demande à Google
de récupérer le projet et de rattacher son compte de facturation, puis vous demande d'exécuter
une mise à jour sur chaque déploiement pour confirmer que tout est revenu. Comme rien n'a été
détruit individuellement, cette mise à jour trouve les mêmes ressources déjà présentes — c'est
une vérification, pas une reconstruction, et une mise à jour ne facture jamais à nouveau les
frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque
déploiement), donc une restauration ne coûte normalement aucun crédit.

Ce que cela nécessite : vous devez être propriétaire du projet (pas un projet dont RAD gère
uniquement la facturation), vous devez le restaurer vous-même dans les 30 jours — après quoi
Google le supprime définitivement — et la restauration est admise comme la création d'un
nouveau projet, de sorte que votre solde de crédits achetés doit toujours dépasser le seuil du
palier (100 crédits pour le palier sandbox que la plupart des utilisations d'étude/démo
conviennent). Google indique que la plupart des services sont à nouveau entièrement
fonctionnels dans les 36 heures suivant une restauration.

**Une lacune réelle :** les sauvegardes nocturnes sont écrites dans un seau (bucket) à l'intérieur du projet, et ce seau ne conserve les objets supprimés que pendant 7 jours (suppression douce Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé l'application et souhaitez conserver ce travail, copiez une sauvegarde vers l'extérieur (sur Google Drive ou dans un seau hors du projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre façon : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet (ou une fois que vous avez dépassé la fenêtre de restauration de 30
jours ci-dessus), l'alternative est de supprimer N8N purement et simplement et de le
redéployer plus tard. Un redéploiement coûte à nouveau les frais de module (les builds sont
inclus) — 300 crédits.

La suppression ne permet d'économiser de l'argent que si N8N reste inutilisé suffisamment
longtemps pour compenser ce coût de redéploiement par rapport à son propre coût d'exécution
quotidien — par rapport au total du projet propre ci-dessus, cela représente environ 6 jours ou
plus. La majeure partie du coût d'exécution ici est généralement la base de données et la VM de
fichier/cache partagée ; elles ne s'arrêtent que lorsque rien d'autre dans le projet ne les
utilise, donc la suppression de cette application pendant que quelque chose d'autre partage le
projet n'économise que la partie calcul de cette application.

**Conservez d'abord les données :** les sauvegardes nocturnes vont dans un bucket à l'intérieur
du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde avant de la
supprimer si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur anime une session pour une classe. Chaque
  participant reçoit l'application dans son propre projet Google Cloud pendant 15 minutes à 24
  heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance
  toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la
  session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les cabinets de conseil :** un partenaire exécute l'application
  pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec
  le client. Si le portefeuille est faible, la facturation est suspendue et les données sont
  conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire
  transfère le projet et les déploiements deviennent la propriété du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et
  ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing Catalog ;
radmodules.dev/pricing pour les frais propres à RAD et les estimations de crédits quotidiens ;
https://cloud.google.com/resource-manager/docs/delete-restore-projects pour les mécanismes de
pause/restauration ; https://n8n.io/pricing pour le prix du concurrent nommé.

## 1. Vue d'ensemble {#1-overview}

n8n s'exécute comme une charge de travail Node.js. Le déploiement relie un
ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pods Node.js, 2 vCPU / 4 Gio par défaut, autoscalés horizontalement |
| Base de données | Cloud SQL pour PostgreSQL 15 | Requis — n8n utilise PostgreSQL pour toutes les données de flux de travail et d'informations d'identification |
| Fichiers partagés | Filestore (NFS) | Données de fichiers binaires partagées entre tous les réplicas ; sert également de point de terminaison Redis par défaut |
| Stockage d'objets | Cloud Storage | Un bucket de données dédié |
| Queue & coordination | Redis | Adresse transmise à n8n ; utilisée uniquement si vous configurez vous-même le mode file d'attente (queue) |
| Secrets | Secret Manager | Clé de chiffrement générée automatiquement, mot de passe du premier propriétaire et espace réservé pour le mot de passe SMTP |
| Ingress | Cloud Load Balancing | Équilibreur de charge externe, domaine personnalisé facultatif + certificat géré |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Le moteur de base de données est fixe ; la
  sélection de tout autre moteur ou `NONE` interrompt le démarrage.
- **Une seule copie de n8n s'exécute.** Sans le mode file d'attente (queue mode), plusieurs copies peuvent exécuter le même déclencheur plus d'une fois : avec deux copies, n8n 2.4.7 exécutait chaque planification deux fois. Le module exécute donc un seul réplica, sauf si `environment_variables` définit `EXECUTIONS_MODE = "queue"`.
- **Le premier propriétaire est créé pour vous.** Le job `n8n-prepare` le crée à partir de `admin_email`
  et d'un mot de passe généré avant que le site ne soit public. Lisez le mot de passe dans le secret nommé dans
  la sortie `admin_password_secret`. Un site qui possède déjà un propriétaire n'est pas modifié.
- **`/metrics` est désactivé.** Le module ne disposant pas de connexion, il serait public. Définissez `N8N_METRICS = "true"` dans
  `environment_variables` uniquement si le site n'est pas accessible depuis Internet.
- **La clé de chiffrement est irremplaçable.** `N8N_ENCRYPTION_KEY` est générée une
  fois et stockée dans Secret Manager. Toutes les informations d'identification
  des flux de travail sont chiffrées avec elle. Si la clé est renouvelée ou
  supprimée, toutes les informations d'identification enregistrées deviennent
  définitivement illisibles.
- **L'affinité de session est `ClientIP`.** L'éditeur utilise des WebSockets,
  donc les requêtes d'un navigateur sont épinglées à un pod.
- **`WEBHOOK_URL` et `N8N_EDITOR_BASE_URL` sont pré-définis** à l'URL de service
  attendue avant le déploiement afin que les webhooks se résolvent
  correctement dès le premier démarrage.
- Le secret du **mot de passe SMTP** est initialisé avec une valeur factice ;
  mettez-le à jour dans Secret Manager avant de configurer l'envoi d'e-mails.

---


**Ses propres bases de données Redis.** Sur le Redis partagé du tenant, ce site utilise son propre bloc de dix bases de données ; la plateforme attribue la première en tant que `RAD_REDIS_DATABASE`. Jusqu'au 2026-12-26, il utilisait la base de données 0, que tous les autres sites de cette application au sein du tenant utilisaient également, de sorte qu'un site pouvait lire le cache d'un autre et récupérer ses jobs en attente. Lors de la première mise à jour suivant cette date, le site bascule vers ses propres bases de données, et le contenu de l'ancienne est abandonné, une seule fois : les utilisateurs peuvent avoir à se reconnecter, et un job qui était en attente à ce moment-là ne s'exécute pas. Si `redis_host` est défini (un serveur Redis qui vous est propre), rien ne change.

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont signalés dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail n8n {#a-gke-autopilot--the-n8n-workload}

Les pods n8n sont planifiés sur Autopilot, qui facture le CPU/la mémoire que les
pods demandent réellement. L'autoscaling horizontal des pods dimensionne le
déploiement entre les nombres minimum et maximum de réplicas. L'affinité de
session épingle les sessions de l'éditeur à un seul pod.

- **Console :** Kubernetes Engine → Charges de travail → sélectionnez la charge de
  travail n8n pour voir les pods, les révisions et les événements. Kubernetes
  Engine → Services et Ingress affiche l'adresse IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

Voir [App_GKE](App_GKE.md) pour la gestion d'Autopilot, de la mise à l'échelle
et du type de charge de travail (Déploiement vs StatefulSet).

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

n8n stocke toutes les définitions de flux de travail, l'historique d'exécution
et les informations d'identification chiffrées dans une instance Cloud SQL pour
PostgreSQL 15 gérée. Les pods l'atteignent en privé via le sidecar **Cloud SQL
Auth Proxy** sur un socket Unix, de sorte qu'aucune IP publique n'est exposée.
Le script `entrypoint.sh` traduit les variables `DB_*` injectées par la
plateforme en variables `DB_POSTGRESDB_*` natives de n8n au moment de l'exécution.
Lors du premier déploiement, un job d'initialisation crée la base de données et
l'utilisateur de l'application.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les
  sauvegardes, les indicateurs et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, le nom de la base de données, l'utilisateur et le secret
Secret Manager contenant le mot de passe sont tous affichés dans les
[Sorties](#5-outputs). Pour le modèle de connexion, les sauvegardes
automatisées et la rotation des mots de passe, voir [App_GKE](App_GKE.md).

### C. Filestore (NFS) et Cloud Storage {#c-filestore-nfs-and-cloud-storage}

Les fichiers binaires téléchargés ou produits par les flux de travail sont
écrits dans un partage **Filestore (NFS)** monté dans chaque pod afin que tous
les réplicas voient les mêmes données (`N8N_DEFAULT_BINARY_DATA_MODE=filesystem`). L'adresse IP de
l'hôte NFS sert également de point de terminaison Redis par défaut lorsqu'aucun
`redis_host` explicite n'est configuré. Un bucket **Cloud Storage** dédié
est provisionné pour une persistance des données plus large.

- **Console :** Filestore → Instances pour le partage NFS ; Cloud Storage →
  Buckets pour le bucket de données.
- **CLI :**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<data-bucket>/          # bucket name is in the Outputs
  # Confirm the share is mounted inside a pod:
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- df -h | grep -i nfs
  ```

Voir [App_GKE](App_GKE.md) pour le provisionnement NFS, GCS Fuse et les options
CMEK.

### D. Redis {#d-redis}

Le module transmet une adresse Redis à n8n, mais n8n n'utilise Redis qu'en **mode file d'attente (queue mode)**. Ce
module ne configure pas le mode file d'attente : il ne définit aucune `EXECUTIONS_MODE` et ne lance aucun worker, de sorte que n8n
s'exécute dans son mode par défaut et n'utilise pas Redis. Pour configurer vous-même le mode file d'attente, définissez
`EXECUTIONS_MODE = "queue"` dans `environment_variables` et exécutez les workers n8n ; cela n'a
pas été testé avec ce module. Lorsqu'aucun hôte Redis n'est défini et que NFS est activé, l'adresse est l'IP
du serveur NFS.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  ```

### E. Secret Manager {#e-secret-manager}

La clé de chiffrement n8n et l'espace réservé au mot de passe SMTP sont stockés
en tant que secrets Secret Manager et injectés dans les pods au moment de
l'exécution ; le texte en clair n'apparaît jamais dans la configuration. Le mot
de passe de la base de données est géré séparément par la fondation.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  # Update the SMTP password with the real credential:
  echo -n "my-real-smtp-password" | \
    gcloud secrets versions add <smtp-secret-name> --data-file=- --project "$PROJECT"
  ```

Le nom du secret du mot de passe de la base de données se trouve dans les
[Sorties](#5-outputs). Voir [App_GKE](App_GKE.md) pour l'intégration et la
rotation de Secret Store CSI.

### F. Réseau et ingress {#f-networking--ingress}

Par défaut, la charge de travail est exposée via une adresse IP externe Cloud
Load Balancing. Un domaine personnalisé avec un certificat géré par Google peut
être activé, et une adresse IP statique peut être réservée afin que l'adresse
survive aux redéploiements.

- **Console :** Services réseau → Équilibrage de charge ; Réseau VPC → Adresses
  IP.
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les
détails des adresses IP statiques.

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les flux stdout/stderr des pods vers Cloud Logging ; les métriques GKE et Cloud
SQL vers Cloud Monitoring. Des tests de disponibilité et des politiques
d'alerte facultatifs sont disponibles.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de
  bord / Alertes.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application n8n {#3-n8n-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job
  d'initialisation (`db-init`) utilise `postgres:15-alpine` pour créer la base de
  données et l'utilisateur n8n et accorder les privilèges avant le démarrage de
  l'application. Il est idempotent et peut être réexécuté en toute sécurité.
- **Traduction des variables d'environnement.** `entrypoint.sh` mappe
  `DB_HOST`, `DB_NAME`, `DB_USER` et `DB_PASSWORD` (injectées par la
  plateforme) aux équivalents `DB_POSTGRESDB_*` natifs de n8n au démarrage du
  conteneur. Le chemin du socket Cloud SQL Auth Proxy est réécrit en un lien
  symbolique que les pilotes PostgreSQL peuvent localiser.
- **Compte propriétaire.** `n8n-prepare` s'exécute après `db-init` et crée le premier propriétaire si le site
  n'en a pas. Ensuite, n8n gère le mot de passe ; modifier le secret ne le modifie pas.
- **Mises à jour de version.** Modifier `application_version` builde une image avec cette version de n8n, et
  n8n met à niveau sa base de données au premier démarrage. Sauvegardez d'abord la base de données : n8n ne prend pas en charge
  le retour à une version antérieure sur une base de données mise à niveau.
- **Stabilité de l'URL du webhook.** `WEBHOOK_URL` et `N8N_EDITOR_BASE_URL` sont
  définis sur l'URL de service prédite avant le déploiement. Si l'adresse IP
  externe ou le domaine personnalisé change, ces valeurs doivent être mises à
  jour et la charge de travail redéployée.
- **Stockage des données binaires.** `N8N_DEFAULT_BINARY_DATA_MODE=filesystem` indique à n8n
  d'écrire les fichiers binaires (pièces jointes, téléchargements) dans le
  système de fichiers monté NFS plutôt que dans la base de données, ce qui est
  requis pour les déploiements multi-réplicas.
- **Chemin de santé.** Les sondes de disponibilité/vivacité ciblent la racine
  n8n (`/`), qui renvoie HTTP 200 uniquement une fois que
  l'application et la connexion à la base de données sont entièrement
  initialisées. La sonde de démarrage autorise 120 secondes pour la
  configuration du premier démarrage.
- **Criticité de la clé de chiffrement.** `N8N_ENCRYPTION_KEY` chiffre toutes les
  informations d'identification des flux de travail stockées dans la base de
  données. La clé est générée une fois ; si elle change, toutes les
  informations d'identification enregistrées (clés API, mots de passe, jetons)
  deviennent définitivement illisibles.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la
plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour n8n
sont listés ; toutes les autres entrées sont héritées de
[App_GKE](App_GKE.md) avec leur comportement standard et leurs valeurs par
défaut.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Court suffixe qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | E-mails ayant accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources pour le suivi des coûts/de la propriété. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `n8n` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | `N8N Workflow Automation` | Nom convivial affiché dans la console. |
| `description` | _(défini)_ | Annotation de description de la charge de travail. |
| `application_version` | `2.49.9` | La version de n8n à installer : une version exacte, 2.4.7 ou plus récente. `latest` installe la version 2.49.9. |
| `deploy_application` | `true` | Définir `false` pour provisionner uniquement l'infrastructure. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `cpu_limit` | `2000m` | CPU par pod ; 2 vCPU recommandés pour l'exécution des flux de travail n8n. |
| `memory_limit` | `4Gi` | Mémoire par pod. |
| `min_instance_count` | `1` | Réplicas minimum. Conservez 1 : les planifications et le polling s'exécutent à l'intérieur du pod. |
| `max_instance_count` | `1` | Utilisé uniquement avec `EXECUTIONS_MODE = "queue"` ; sinon, une seule copie s'exécute. |
| `container_port` | `5678` | n8n écoute sur le port 5678. |
| `enable_cloudsql_volume` | `true` | Sidecar Cloud SQL Auth Proxy pour les connexions socket. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image n8n dans Artifact Registry avant le déploiement. |
| `timeout_seconds` | `300` | Durée maximale de la requête en secondes. |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | Valeurs par défaut de l'espace réservé SMTP | Paramètres supplémentaires non secrets. Les valeurs principales `N8N_*` et `DB_TYPE` sont définies automatiquement. La carte par défaut inclut `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SSL` et `EMAIL_FROM` comme valeurs vides/espaces réservés prêts à être remplacées par de véritables informations d'identification. |
| `secret_environment_variables` | `{}` | Carte de la variable d'environnement → nom du secret Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence de notification de rotation de Secret Manager (~30 jours). |

**Courrier.** Remplissez `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_SSL` et `EMAIL_FROM` dans `environment_variables` ; le script
de démarrage les transmet à n8n sous les noms propres de n8n (`N8N_SMTP_*`). `SMTP_SSL` est `true` pour le port 465 et `false` pour le port 587,
où n8n active le chiffrement de lui-même. `EMAIL_FROM` est nécessaire lorsque le nom d'utilisateur n'est pas une adresse e-mail (SendGrid : `apikey`). Google Cloud bloque le port 25 vers les serveurs externes. Le mot de passe est `SMTP_PASSWORD`
(sous forme de référence dans `secret_environment_variables`) ou une nouvelle version du secret derrière `N8N_SMTP_PASS`. Quiconque définit
`N8N_SMTP_HOST` utilise les noms propres de n8n pour tous ces éléments, et les noms ci-dessus sont alors ignorés.

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Comment le service est exposé. |
| `session_affinity` | `ClientIP` | Routage persistant requis pour les sessions d'éditeur WebSocket de n8n. |
| `workload_type` | `null` | Se résout automatiquement en StatefulSet lorsque le stockage par pod est activé. |
| `network_tags` | `['nfsserver']` | Tags des nœuds/réplicas (pods) ; `nfsserver` est requis pour la connectivité NFS. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les tags de ses machines. |
| `gke_cluster_name` | `""` | Laisser vide pour la découverte automatique. |
| `namespace_name` | `""` | Laisser vide pour la génération automatique. |
| `configure_service_mesh` | `false` | Activer l'injection Istio pour l'espace de noms. |
| `termination_grace_period_seconds` | `30` | Secondes à attendre après SIGTERM avant SIGKILL. |

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Activer les modèles PVC dans le StatefulSet. La définition de `true` sélectionne automatiquement le type de charge de travail StatefulSet. |
| `stateful_pvc_size` | `10Gi` | Taille de stockage par PVC. |
| `stateful_pvc_mount_path` | `/data` | Chemin de montage à l'intérieur du conteneur. |
| `stateful_pvc_storage_class` | `standard-rwo` | StorageClass Kubernetes pour les PVC. |

### Groupe 9 — Politiques de fiabilité {#group-9--reliability-policies}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protéger la disponibilité pendant les mises à niveau de nœuds. |
| `pdb_min_available` | `1` | Augmenter `min_instance_count` au-dessus de 1 si vous avez besoin d'une marge d'éviction. |
| `enable_topology_spread` | `false` | Répartir les pods sur les zones. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` / `liveness_probe` | HTTP `GET /` | Les sondes ciblent la racine n8n. La sonde de démarrage autorise un délai initial de 120 s. |
| `startup_probe_config` / `health_check_config` | _(défini)_ | Objets de sonde structurés transmis à la fondation. |
| `uptime_check_config` | désactivé | Test de disponibilité Cloud Monitoring facultatif. |
| `alert_policies` | `[]` | Politiques d'alerte métrique facultatives. |

### Groupe 11 — Jobs et tâches planifiées {#group-11--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Vos propres jobs de configuration. Ils s'exécutent en plus de `db-init` et `n8n-prepare` ; un job portant l'un de ces noms remplace le job existant. |
| `cron_jobs` | `[]` | CronJobs planifiés. Le planificateur intégré de n8n gère les déclencheurs de flux de travail ; utilisez-les pour les opérations externes (scripts de maintenance, jobs de données personnalisés). |
| `additional_services` | `[]` | Services GKE sidecar ou auxiliaires déployés avec n8n. |

### Groupe 12 — CI/CD et intégration GitHub {#group-12--cicd--github-integration}

Intégration standard App_GKE Cloud Build / Cloud Deploy — voir
[App_GKE](App_GKE.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Volume Filestore partagé pour les données de fichiers binaires (garder activé pour les multi-réplicas). |
| `nfs_mount_path` | `/mnt/nfs` | Chemin de montage à l'intérieur du conteneur. |
| `nfs_volume_name` | `nfs-data-volume` | Nom du volume Kubernetes pour le montage NFS. |
| `nfs_instance_name` | `""` | Nom d'une VM NFS GCE existante. Laisser vide pour la découverte automatique. |
| `nfs_instance_base_name` | `app-nfs` | Nom de base pour une VM GCE NFS intégrée (inline) lorsqu'aucune n'existe. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provisionner le bucket de données. |
| `storage_buckets` / `gcs_volumes` | _(défini)_ | Buckets supplémentaires / montages GCS Fuse. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(défini)_ | Politique de nettoyage d'Artifact Registry. |

### Groupe 15 — File d'attente Redis {#group-15--redis-queue}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | Transmettre une adresse Redis à n8n. Utilisé uniquement en mode file d'attente (queue mode), que le module ne configure pas. |
| `redis_host` | `""` | Laisser vide pour utiliser l'adresse IP de l'hôte NFS ; définir explicitement lorsque NFS est désactivé. |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis facultatif (sensible). |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `db_name` | `n8n_db` | Nom de la base de données PostgreSQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `n8n_user` | Utilisateur de l'application. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16-64). |
| `enable_auto_password_rotation` | `false` | Rotation du mot de passe de la base de données sans interruption de service. |

### Groupe 17 — Sauvegarde et maintenance {#group-17--backup--maintenance}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; augmenter à 30-90 pour la production/conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` | options de restauration | Restaurer à partir d'une sauvegarde lors du déploiement. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site dans lequel vous restaurez : les clés du site qui a effectué la sauvegarde. Voir ci-dessous. |

**Clés après une restauration.** Une partie de ce que cette application conserve est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` la nomme) — `N8N_ENCRYPTION_KEY` : tous les identifiants enregistrés dans n8n. Elle ne figure pas dans une sauvegarde effectuée depuis cette version ; les plus anciennes la contiennent, voir ci-dessous. Chaque sauvegarde en note une empreinte, et une restauration dans un site doté d'une autre clé s'arrête avant de modifier quoi que ce soit et indique comment procéder. Conservez la valeur là où vous conservez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { N8N_ENCRYPTION_KEY = "..." }`. Une clé n'est prise en compte que lors de la création du secret du site ; sur un site existant, le paramètre ne change rien. Détails : le guide App_GKE, « Keys after a restore ».

**Les sauvegardes plus anciennes contiennent la clé.** n8n écrit sa clé en clair dans son propre dossier sur le disque partagé, et les sauvegardes effectuées
avant cette version copiaient ce dossier. La clé se trouve dans une telle archive sous le nom `nfs_files/n8n/.n8n/config`, à côté de la
base de données : quiconque peut lire l'archive peut ouvrir tous les identifiants enregistrés dans n8n. Les sauvegardes effectuées depuis omettent
ce fichier unique, et le journal du job de sauvegarde l'indique ; n8n recrée le fichier à son prochain démarrage. Pour les plus anciennes :

- Vérifiez quelles archives la contiennent : `gcloud storage cat gs://BUCKET/backups/backup-TIME.tar.gz | tar -tz | grep n8n/.n8n/config`
- Restreignez l'accès au bucket de sauvegardes, ainsi qu'à tout emplacement où vous avez copié une archive.
- Effectuez d'abord une nouvelle sauvegarde. Supprimez ensuite les anciennes archives dont vous n'avez plus besoin :
  `gcloud storage rm gs://BUCKET/backups/backup-TIME.tar.gz`. Une archive supprimée peut encore être récupérée pendant un certain temps,
  car le bucket conserve les fichiers supprimés. Le job de sauvegarde supprime également les archives de plus de `backup_retention_days`,
  mais il conserve toujours les trois plus récentes.
- Si une personne qui n'aurait pas dû lire une archive a pu le faire, modifiez les mots de passe et les jetons des comptes
  enregistrés dans n8n. Ne modifiez pas `N8N_ENCRYPTION_KEY` elle-même : ce qui y est enregistré ne pourrait plus être lu.

### Groupe 18 — Scripts SQL personnalisés {#group-18--custom-sql-scripts}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — exécuter du SQL à partir d'un bucket GCS après le provisionnement. Voir
[App_GKE](App_GKE.md).

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionner une passerelle pour les noms d'hôte personnalisés + certificat géré. |
| `application_domains` | `[]` | Noms d'hôte à servir. |
| `reserve_static_ip` | `true` | IP externe stable sur les redéploiements. |

### Groupe 20 — Proxy conscient de l'identité (IAP) {#group-20--identity-aware-proxy-iap}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Exiger une connexion Google devant n8n. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Requis lorsque l'IAP est activé (sensible). |
| `iap_support_email` | `""` | Affiché sur l'écran de consentement OAuth. |

> Une personne autorisée à accéder à une application protégée par IAP réussit également la connexion Google des autres applications protégées par IAP dans le même projet :
> n'en prévoyez qu'une par projet, ou les mêmes personnes pour toutes. Plus de détails dans [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Groupe 21 — Cloud Armor {#group-21--cloud-armor}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attacher une politique Cloud Armor (WAF) au backend Ingress. |
| `admin_ip_ranges` | `[]` | CIDR autorisés à un accès privilégié. |
| `cloud_armor_policy_name` | `default-waf-policy` | Nom de la politique. |

### Groupe 22 — Contrôles de service VPC et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen
le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `admin_password_secret` | Secret contenant le mot de passe généré du premier propriétaire. |
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel la charge de travail s'exécute. |
| `service_cluster_ip` | ClusterIP intra-cluster. |
| `stage_service_cluster_ips` | Carte des ClusterIP pour les services spécifiques à l'étape. |
| `service_external_ip` | IP de l'équilibreur de charge externe (lorsqu'une IP statique est réservée). |
| `service_url` | URL pour atteindre n8n. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` | Nom de la base de données de l'application. |
| `database_user` | Utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (via le proxy d'authentification) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | État et canaux de surveillance. |
| `initialization_jobs` / `db_import_job` | Noms des jobs de configuration et d'importation (facultatifs). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `cicd_configuration` | État et détails CI/CD (dépôt, déclencheur, registre). |
| `kubernetes_ready` | Indique si le cluster/la charge de travail est prêt. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | État de la journalisation d'audit et de CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `N8N_ENCRYPTION_KEY` | _(auto-généré, ne jamais faire pivoter)_ | Critique | La rotation ou la suppression de cette clé détruit définitivement toutes les informations d'identification de flux de travail enregistrées. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `enable_nfs` | `true` | Critique | Sans stockage partagé, les fichiers binaires ne sont pas partagés entre les réplicas et le mode binaire `filesystem` échoue. |
| `enable_backup_import` | `false` sauf restauration | Critique | L'activation sans un `backup_file` valide fait échouer le job d'importation. |
| `max_instance_count` | `1` | Élevé | Davantage de copies sans mode file d'attente peuvent exécuter le même déclencheur plus d'une fois ; le module l'empêche. |
| `redis_host` | `""` (NFS) ou explicite | Élevé | Pas de point de terminaison valide si Redis est activé mais NFS est désactivé et aucun hôte n'est défini. |
| `session_affinity` | `ClientIP` | Élevé | Sans persistance, les sessions d'éditeur WebSocket sont interrompues lorsqu'elles sont acheminées vers un pod différent. |
| `min_instance_count` | `1` | Élevé | `0` arrête les planifications et le polling lorsqu'aucun pod ne s'exécute. |
| `memory_limit` | `4Gi` | Élevé | Trop peu de mémoire provoque des OOM lors de l'exécution de grands lots de flux de travail. |
| `enable_iap` / `enable_cloud_armor` | activer pour la production | Moyen | L'éditeur n8n est autrement publiquement accessible et expose toutes les informations d'identification enregistrées. |
| `backup_retention_days` | `7` (augmenter pour la production) | Moyen | Trop court pour la rétention de conformité. |
| `pdb_min_available` vs `min_instance_count` | laisser une marge | Moyen | `1`/`1` peut bloquer les mises à niveau de nœuds (un seul pod ne peut pas être évincé). |

> **Remarque :** `enable_resource_quota` et les variables `quota_*` (Groupe 8) sont
> déclarées dans `N8N_GKE/variables.tf` pour satisfaire la convention de mise en miroir du
> dépôt, mais ne sont jamais transmises à `App_GKE` dans `main.tf`/`n8n.tf` — la
> description de chaque variable indique qu'elle n'a aucun effet sur le
> déploiement dans ce module. Elles ne présentent aucun risque opérationnel ici.

---

Pour le comportement de la fondation référencé tout au long — IAM et Workload
Identity, autoscaling, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, sauvegardes et mise en miroir d'images — voir
**[App_GKE](App_GKE.md)**. La configuration d'application spécifique à n8n
partagée avec la variante Cloud Run est décrite dans
**[N8N_Common](N8N_Common.md)**.

<!-- related-guides -->

## Guides associées {#related-guides}

- [Lab pratique : n8n sur GKE Autopilot](../labs/N8N_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [n8n sur Google Cloud Run](N8N_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [n8n Common — Configuration d'application partagée](N8N_Common.md) — la configuration partagée par les deux cibles de déploiement.
