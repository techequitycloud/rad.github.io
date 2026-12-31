---
title: "Medusa sur GKE Autopilot"
description: "Référence de configuration pour le déploiement de Medusa sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Medusa_GKE.md @ cd6b5825 sha256:aa203b0ca920 -->

# Medusa sur GKE Autopilot {#medusa-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Medusa_GKE.png" alt="Medusa on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

## 1. Introduction {#1-introduction}

**La chose la plus importante à savoir sur ce module : Medusa n'a pas d'image
Docker officielle, donc `Medusa_GKE` en construit une à partir des sources à chaque
déploiement.** Tous les autres modules d'application de ce catalogue encapsulent
une image amont pré-construite ; celui-ci fait plutôt en sorte que Cloud Build
clone le modèle de monorepo `medusajs/dtc-starter` (seul `apps/backend` — le serveur Medusa
plus son interface d'administration intégrée, même processus et port — est
construit ; le `apps/storefront` Next.js séparé est explicitement hors de portée) et
exécute `medusa
build` à l'intérieur d'un Dockerfile multi-étapes. Attendez-vous à un
vrai `git clone` + `pnpm
install` + `medusa build` à chaque build d'image — prévoyez
environ 10 minutes pour l'étape de build seule, en dehors du provisionnement
Cloud SQL et du temps d'exécution du job Kubernetes.

Medusa est une plateforme e-commerce open source, headless — une alternative
API-first à Shopify Plus/Saleor avec un contrôle programmatique complet sur les
produits, les paniers, les commandes, les clients et les paiements, ainsi qu'une
interface d'administration intégrée servie par le même processus serveur. Ce
module déploie Medusa sur **GKE Autopilot** au-dessus de la fondation
[App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google
Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Medusa et sur la
manière de les explorer et de les exploiter depuis la console Google Cloud et la
ligne de commande. Pour les mécanismes communs à toutes les applications GKE —
Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement
— reportez-vous au [guide de la fondation App_GKE](App_GKE.md) plutôt que de les
répéter ici.

---

## Ce que coûte Medusa sur RAD, et comment cela se compare {#what-medusa-costs-on-rad-and-how-that-compares}

**L'exécution de Medusa dans votre propre projet GCP coûte environ 106,53 $/mois en frais Google Cloud ; les frais de module de RAD sont de 175 crédits uniques (ou 157,5 crédits dans un projet géré par RAD), couvrant la configuration et le support — pas la facture cloud continue, que Google vous facture directement dans votre propre projet ou que RAD mesure à l'heure en crédits dans un projet géré par RAD.**
Si un coût d'exécution inférieur est plus important que la cible de déploiement, consultez le guide Cloud Run pour l'option la moins chère ; sinon, si vous déployez dans un projet géré par RAD, vous pouvez tout mettre en pause gratuitement lorsque vous ne l'utilisez pas — voir [Mettre en pause gratuitement](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | 175 crédits, une fois | 157,5 crédits, une fois (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés pour le temps de build à la minute | Idem |
| Coût d'exécution Google Cloud | ~106,53 $/mois, facturé à votre propre compte de facturation au prix catalogue de Google | ~122 crédits/jour, mesuré à l'heure par RAD au prix catalogue plus marge |

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | US$/mois (prix catalogue Google, us-central1) |
|---|---|
| Pod GKE Autopilot, 1x vCPU / 1 GiB | 36,08 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ |
| Frais de gestion de cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ si c'est votre seul cluster, sinon ~73 $ |
| **Total** | **106,53 $** |

### Comment cela se compare {#how-it-compares}

- Le cloud géré officiel de Medusa (Medusa Cloud) commence à **29 $/mois** pour son plan d'entrée Develop, passant à 99 $/mois (Launch, ajoute l'autoscaling et les sauvegardes) et 299 $/mois (Scale) (source : https://medusajs.com/pricing/), géré par le projet lui-même sans infrastructure à exploiter — la comparaison qui importe ici est moins le prix affiché que de savoir si vous voulez le cloud du fournisseur ou votre propre projet GCP avec RAD le gérant.
- L'exécuter vous-même sur un VPS nu dimensionné pour cette charge de travail (une machine plus petite suffit — un Hetzner de classe CX11 ou un Droplet DigitalOcean de 1 vCPU/1-2 Go coûte **6-12 $/mois** — mais il faut toujours quelqu'un pour le patcher, le sauvegarder et le surveiller, ce que Cloud SQL, Secret Manager et la surveillance gérés par RAD couvrent pour vous) est l'option encore moins chère en termes de coûts, car l'empreinte de ce module est faible — mais vous êtes de nouveau responsable de le patcher et de le sauvegarder vous-même.
- Dans tous les cas, il s'agit d'un backend de vitrine de production, donc le coût d'exécution ci-dessus est ce qui génère réellement la facture, pas les frais de module — et ce coût d'exécution est celui que vous pouvez mettre en pause (voir ci-dessous).

### Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

**C'est le titre pour un projet géré par RAD.** La suppression d'un projet géré par RAD
délie d'abord sa facturation, puis demande à Google de supprimer purement et simplement
le projet — la suppression logique récupérable de 30 jours de Google. Contrairement à la
suppression d'un module, cela ne détruit pas Cloud SQL, aucune VM ou la ressource de
calcul une par une : l'ensemble du projet s'arrête simplement, et rien n'est facturé
pendant qu'il attend, car la facturation est déjà déliée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être invoquée comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, dans les 30 jours et uniquement par le propriétaire du projet, demande à
Google de récupérer le projet et de rattacher son compte de facturation, puis vous demande
d'exécuter une mise à jour sur chaque déploiement pour confirmer que tout est revenu.
Comme rien n'a été détruit individuellement, cette mise à jour trouve les mêmes ressources
déjà présentes — c'est une vérification, pas une reconstruction, et une mise à jour ne
facture jamais les frais de module à nouveau. Les mises à jour sont incluses dans le prix
(5 par mois pour chaque déploiement), donc une restauration ne coûte normalement aucun
crédit.

Ce qu'il faut : vous devez être propriétaire du projet (pas un projet dont RAD gère
uniquement la facturation), vous devez le restaurer vous-même dans les 30 jours — après
cela, Google le supprime définitivement — et la restauration est admise comme la création
d'un nouveau projet, donc votre solde de crédits achetés doit toujours dépasser le seuil
du palier (100 crédits pour le palier sandbox que la plupart des utilisations d'étude/démo
conviennent). Google indique que la plupart des services sont de nouveau pleinement
opérationnels dans les 36 heures suivant une restauration.

**Une lacune importante :** les sauvegardes nocturnes sont écrites dans un bucket situé à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression douce de Cloud Storage, telle que configurée par le module). Par conséquent, ne comptez pas dessus une fois que vous aurez supprimé le projet, même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé l'application et souhaitez conserver ce travail, extrayez une sauvegarde (vers Google Drive ou vers un bucket hors du projet) avant la suppression. Le bucket qui contient les images de produits importées (`gcs-<service-name>-storage`) se trouve également dans le projet et ne conserve les objets supprimés que pendant 7 jours ; veillez donc à en extraire les images également. Pour une installation par défaut qui ne contient rien d'irremplaçable, cela n'a pas d'importance.

### Payer uniquement pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet (ou une fois que vous avez dépassé la fenêtre de restauration de 30 jours ci-dessus), l'alternative est de supprimer Medusa purement et simplement et de le redéployer plus tard. Un redéploiement coûte à nouveau les frais de module (les builds sont inclus) — 175 crédits.

La suppression ne permet d'économiser de l'argent que si Medusa reste inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son propre coût d'exécution quotidien — par rapport au total du projet propre ci-dessus, cela représente environ 5 jours ou plus. La majeure partie du coût d'exécution ici est généralement la base de données et la VM de fichier/cache partagée ; elles ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, donc la suppression de cette application pendant que quelque chose d'autre partage le projet n'économise que la partie calcul de cette application.

**La conservation des données d'abord :** les sauvegardes nocturnes vont dans un bucket situé à l'intérieur du déploiement et sont supprimées avec lui. Par conséquent, extrayez la dernière sauvegarde avant la suppression si vous souhaitez la conserver. Les images de produits importées se trouvent dans le bucket `gcs-<service-name>-storage`, qui est également supprimé avec le déploiement ; extrayez-les également.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing Catalog ; radmodules.dev/pricing pour les frais propres de RAD et les estimations de crédits quotidiens ; https://cloud.google.com/resource-manager/docs/delete-restore-projects pour les mécanismes de pause/restauration ; https://medusajs.com/pricing/ pour le prix du concurrent nommé.

## 2. Vue d'ensemble {#2-overview}

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pods Node.js (construits à partir des sources), 1 vCPU / 1 GiB par défaut, autoscaling horizontal |
| Base de données | Cloud SQL pour PostgreSQL 15 | Requis — Medusa ne prend pas en charge MySQL ou d'autres moteurs |
| Cache & background workflows | Redis (**required**) | Sessions. Dans ce build, les événements, workflows et scheduled jobs restent en mémoire dans le conteneur, avec également Redis |
| Object storage | Cloud Storage | Un bucket est toujours créé et monté sur `/server/static`, où Medusa conserve les images de produits importées. `enable_gcs_storage = true` configure seulement les variables `S3_*` et crée une clé HMAC ; l'image construite ne les utilise pas, elle ne fait donc pas basculer Medusa sur S3 |
| Secrets | Secret Manager | `JWT_SECRET`, `COOKIE_SECRET`, mot de passe administrateur auto-générés ; mot de passe de la base de données |
| Ingress | Cloud Load Balancing | `service_type = LoadBalancer` par défaut |
| Build | Cloud Build | Clone `medusajs/dtc-starter`, exécute `medusa build` — aucune image pré-construite n'existe pour être tirée à la place |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Le moteur de base de données est fixé par la
  couche d'application partagée ; la sélection de tout autre moteur interrompt le
  démarrage.
- **Redis est requis, non facultatif, en production.** `enable_redis = true` par
  défaut. Medusa enregistre `"redisUrl not found. A fake redis instance will be
  used."` et démarre quand même si Redis est
  inaccessible — c'est une solution de repli pour le développement/test, pas un
  mode de production pris en charge.
- **`container_port = 9000`** — le port par défaut documenté de Medusa, servant à la
  fois l'API REST et l'interface d'administration.
- **`container_image_source = "custom"` ne peut pas être changé en `"prebuilt"` de manière
  significative** — il n'y a pas d'image Medusa pré-construite à déployer à la
  place.
- **Le temps de build est réel et distinct du temps de déploiement.** L'étape
  Cloud Build est allouée jusqu'à 30 minutes (`timeout: 1800s` dans la référence
  `cloudbuild.yaml`) bien qu'un build typique — clone, `pnpm install`, `medusa
  build` — se
  termine en environ 10 minutes. Cela s'ajoute au provisionnement normal de Cloud
  SQL (20 à 35 minutes lors d'un premier déploiement) et aux quatre exécutions
  de job d'initialisation (Kubernetes Job) qui suivent.
- **Une chaîne d'initialisation en quatre étapes s'exécute avant que la charge
  de travail ne soit considérée comme prête** : `db-init` → `medusa-migrate` →
  `medusa-verify` → `medusa-admin-create`, chacune dépendant de la précédente.
- **`MEDUSA_WORKER_MODE = "shared"`** — un seul pod gère à la fois les requêtes API et les
  jobs/abonnés/workflows en arrière-plan de Medusa, car la topologie serveur/worker
  officiellement recommandée de Medusa ne correspond pas à une seule charge de
  travail GKE.
- **Les fichiers importés sont conservés dans un bucket.** Le bucket
  `gcs-<service-name>-storage` est toujours créé et monté sur
  `/server/static`, ce qui permet aux images de produits et autres fichiers importés de survivre
  à un redémarrage de pod. Vos propres `gcs_volumes` sont ajoutés à ce point de montage.
  `enable_gcs_storage = false` par défaut ; `true` définit uniquement des variables et
  crée une clé, sans basculer Medusa sur S3 (voir la section E).
- **`application_version` ne fixe pas le code source buildé.** Le Dockerfile ne comporte
  aucune instruction `ARG` le consommant — seul `MEDUSA_STARTER_REF` (un commit figé dans
  `Medusa_Common`) contrôle la branche `dtc-starter` clonée.

---

## 3. Services Google Cloud et comment les explorer {#3-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials
<cluster> --region <region> --project <project>` et que `PROJECT`,
`REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres identifiants
sont rapportés dans les [Sorties](#6-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Medusa {#a-gke-autopilot--the-medusa-workload}

```bash
kubectl get pods,svc -n "$NAMESPACE"
kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
```

Voir [App_GKE](App_GKE.md) pour la gestion d'Autopilot, de la mise à l'échelle et du type de charge de travail (Deployment vs StatefulSet).

### B. Cloud Build — la construction d'image à partir des sources {#b-cloud-build--the-from-source-image-build}

Chaque déploiement (et chaque reconstruction déclenchée par une modification de la configuration de build du module Application) exécute un build réel : `git clone --depth 1 --branch main
https://github.com/medusajs/dtc-starter.git`, `pnpm install`, `pnpm build` à l'intérieur de `apps/backend`, puis un second `pnpm install --prod` en dehors de l'espace de travail pnpm avant que l'image d'exécution ne soit assemblée.

```bash
gcloud builds list --project "$PROJECT" --limit 5
gcloud builds log <build-id> --project "$PROJECT"
```

### C. Cloud SQL pour PostgreSQL 15 {#c-cloud-sql-for-postgresql-15}

Medusa stocke toutes les données de l'application (produits, commandes, clients, paniers, inventaire) dans une instance Cloud SQL pour PostgreSQL 15 gérée. Les pods l'atteignent en privé via le sidecar **Cloud SQL Auth Proxy** sur un socket Unix par défaut.

```bash
gcloud sql instances list --project "$PROJECT"
gcloud sql instances describe <instance-name> --project "$PROJECT"
# To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#6-outputs). Voir [App_GKE](App_GKE.md) pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### D. Redis {#d-redis}

Redis est **activé par défaut**. Lorsque `redis_host` est laissé vide, l'IP de la VM NFS de la plateforme est utilisée comme solution de repli pour l'hôte Redis (nécessite `enable_nfs = true` ou un serveur NFS géré par `Services_GCP` découvert) ; sinon, définissez `redis_host` explicitement.

```bash
# From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
redis-cli -h <redis-host> ping
# Confirm the resolved REDIS_URL constructed by entrypoint.sh at boot:
kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep -i redis
```

### E. Cloud Storage {#e-cloud-storage}

Le bucket `gcs-<service-name>-storage` est toujours créé (avec le `create_cloud_storage = true` par
défaut) et monté sur `/server/static` via
le pilote CSI Cloud Storage FUSE. Medusa écrit les images de produits et autres
fichiers importés dans ce dossier, afin qu'ils persistent après le redémarrage d'un
pod. Chaque image importée reçoit l'adresse propre du site (`<site-address>/static/<file>`) ;
auparavant, Medusa lui attribuait `http://localhost:9000/static/...`, qu'aucun
visiteur ne peut ouvrir.

Vos propres `gcs_volumes` sont ajoutés à ce point de montage ; un volume
supplémentaire ne le supprime pas. Le montage par défaut n'est omis que si quelque
chose se trouve déjà sur `/server/static` : une entrée `gcs_volumes`
de votre part avec ce `mount_path`, ou le disque partagé (`enable_nfs`
avec `nfs_mount_path` à cet emplacement), ou un disque persistant
(`stateful_pvc_enabled` avec `stateful_pvc_mount_path` à cet emplacement). Les fichiers
importés résident alors sur ce point de montage à la place. Cette règle a été
vérifiée dans un plan, et non sur un site en cours d'exécution.

Avec `create_cloud_storage = false`, le module ne crée aucun bucket mais en monte
tout de même un. Créez d'abord un bucket nommé `gcs-<service-name>-storage`, sous
peine de voir le site refuser de démarrer (d'après le code, non testé).

Testé sur un site réel le 25 décembre 2026, avec le montage par défaut : une image
importée possédait l'adresse du site et était toujours présente, identique, après
un redémarrage et après un nouvel apply.

`enable_gcs_storage = true` ne bascule pas Medusa vers S3. Il définit seulement
`STORAGE_PROVIDER = "s3"` ainsi que les variables `S3_*` et crée un compte
de service dédié doté d'une clé HMAC. L'image générée ne les utilise pas (lu
dans le code et dans le starter épinglé, non testé). Les fichiers importés vont de
toute façon vers `/server/static`. Laissez-le à `false`.

**Avant de mettre à jour un site existant :** jusqu'à présent, les fichiers importés
étaient conservés à l'intérieur du conteneur. La mise à jour remplace le
conteneur, et les fichiers importés avant la mise à jour sont perdus. Rien ne
permet de les copier automatiquement dans le bucket. Téléchargez-les au préalable
et importez-les à nouveau après la mise à jour.

**Limites connues :**

- Les fichiers privés (exportations de commandes et de clients) ne sont pas écrits
  sur `/server/static` ni dans le bucket. Ils restent à l'intérieur du conteneur
  et sont temporaires.
- **Une liste de produits importée pour les besoins d'un import est stockée comme
  une image**, de sorte que toute personne disposant de son adresse peut la
  lire. L'adresse contient l'heure de l'import en millisecondes, et il est
  impossible de lister les fichiers. Omettez de la liste ce qu'un visiteur de la
  boutique ne doit pas voir, ou supprimez le fichier du bucket après l'import.
- Il n'est pas possible de télécharger une exportation depuis les pages d'administration
  pour le moment.

```bash
gcloud storage buckets list --project "$PROJECT"
gcloud storage ls gs://gcs-<service-name>-storage/
```

### F. Secret Manager {#f-secret-manager}

`JWT_SECRET`, `COOKIE_SECRET` et le mot de passe administrateur initialisé sont générés automatiquement. Le mot de passe de la base de données est géré séparément par la fondation.

```bash
gcloud secrets list --project "$PROJECT" --filter="name~medusa"
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

### G. Réseau et ingress {#g-networking--ingress}

```bash
kubectl get svc -n "$NAMESPACE"
gcloud compute addresses list --project "$PROJECT"
```

Voir [App_GKE](App_GKE.md) pour les détails sur les domaines personnalisés, Cloud CDN et les adresses IP statiques.

### H. Cloud Logging et Monitoring {#h-cloud-logging--monitoring}

```bash
gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
  --project "$PROJECT" --limit 50
```

---

## 4. Comportement de l'application Medusa {#4-medusa-application-behaviour}

### La chaîne d'initialisation en quatre étapes {#the-four-stage-initialization-chain}

1.  **`db-init`** (`postgres:15-alpine`) — attend la base de données, crée le rôle et la base de données de l'application, accorde les privilèges sur `public` et installe au mieux les extensions `uuid-ossp`/`postgis`.
2.  **`medusa-migrate`** — exécute `npx medusa db:migrate` sur l'image construite (2 vCPU / 2 Gi, jusqu'à 30 minutes, 3 tentatives).
3.  **`medusa-verify`** — un job de garde qui se connecte après `medusa-migrate` et **fait échouer l'apply** si le schéma `public` a zéro table. Cela existe parce que le paramètre `App_GKE` de `execute_on_apply` ne contrôle que si Terraform *attend* un job, pas si le pod Kubernetes sous-jacent est planifié avant le démarrage de la charge de travail principale — et un échec de job d'initialisation ne fait pas échouer l'apply par défaut. Sans `medusa-verify`, une migration en concurrence ou échouée pourrait silencieusement livrer un pod d'apparence saine pointant vers une base de données **vide**. Vérifié en direct : `"public schema has 146 table(s)"` enregistré lors d'un déploiement réussi.
4. **`medusa-admin-create`** — exécute `npx medusa user -e <email> -p <password>`
   pour créer la première connexion administrateur, en utilisant `admin_email` (valeur
   par défaut `admin@example.com`) et le secret admin-password généré
   automatiquement. Vérifié en direct : `"User created successfully."` enregistré.

> Un site installé pour la première fois avant la version 13.8 conserve l'administrateur avec lequel il a été créé. Sauf si vous aviez saisi une autre adresse, il s'agit de `admin@techequity.cloud`.

```bash
kubectl get jobs -n "$NAMESPACE"
kubectl logs -n "$NAMESPACE" job/<job-name>
```

### Point de terminaison de santé {#health-endpoint}

`/health` n'est pas authentifié et est utilisé à la fois par la sonde de démarrage (délai initial de 120 secondes, 40 × 15 secondes de tentatives — environ 12 minutes au total) et la sonde de vivacité (délai initial de 30 secondes, 3 tentatives). Vérifié en direct : `curl
/health` renvoie `OK` avec HTTP 200.

```bash
kubectl get pods -n "$NAMESPACE" -o wide
curl -s -o /dev/null -w "%{http_code}\n" "http://<external-ip>/health"
```

### `MEDUSA_WORKER_MODE = "shared"` {#medusa_worker_mode--shared}

Un seul pod exécute à la fois le serveur API et les
jobs/abonnés/workflows d'arrière-plan de Medusa — la topologie serveur/worker
séparée recommandée officiellement par Medusa ne correspond pas à une seule
charge de travail GKE, ce module exécute donc toujours le mode partagé. En
pratique : chaque réplica en cours d'exécution gère à la fois les requêtes *et*
le travail d'arrière-plan planifié par le moteur de workflow de Medusa. Dans
cette version, ce travail réside uniquement dans la mémoire du conteneur : une
mise à jour ou un redémarrage fait perdre ce qui est en cours d'exécution ou en
attente. Contrairement à Cloud Run, GKE ne connaît pas la notion de limitation CPU
basée sur les requêtes — la limite CPU de chaque pod est disponible en continu.

### Récupération des identifiants administrateur de première exécution {#retrieving-the-first-run-admin-credentials}

```bash
ADMIN_SECRET=$(gcloud secrets list --project "$PROJECT" --filter="name~medusa-admin-password" --format="value(name)")
gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project "$PROJECT"
```

L'adresse e-mail de l'administrateur correspond à la valeur définie pour `admin_email`
lors du déploiement (par défaut `admin@example.com`).

### Accès à l'interface d'administration intégrée {#accessing-the-built-in-admin-ui}

Medusa sert son interface d'administration à partir du même processus et du même port que l'API — ouvrez `http://<external-ip>/app` dans un navigateur et connectez-vous avec l'e-mail/mot de passe récupérés ci-dessus.

---

## 5. Variables de configuration {#5-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Medusa sont listés ; toutes les autres entrées sont héritées de [App_GKE](App_GKE.md) avec son comportement standard et ses valeurs par défaut.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `medusa` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `admin_email` | `admin@example.com` | Adresse e-mail du premier utilisateur administrateur créé par `medusa-admin-create`. |
| `application_version` | `latest` | Balise de suivi de déploiement uniquement. **Ne détermine pas ce qui est compilé** — le Dockerfile ne comporte aucun élément `ARG` l'exploitant ; seul `MEDUSA_STARTER_REF` (un commit figé) détermine le code cloné. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `container_resources` | `{ cpu_limit = "1000m", memory_limit = "1Gi" }` | Limites de ressources par pod — valeur par défaut de mémoire inférieure à celle de la variante CloudRun (2 Gi) ; augmentez-la sous une charge combinée API + workflow en arrière-plan. |
| `min_instance_count` / `max_instance_count` | `1` / `3` | Bornes des réplicas. |
| `container_port` | `9000` | Port par défaut documenté de Medusa. |
| `container_image_source` | `custom` | Toujours construit à partir des sources — il n'y a pas d'image Medusa `"prebuilt"`. |
| `enable_cloudsql_volume` | `true` | Sidecar Cloud SQL Auth Proxy. |

### Groupe 6 — Configuration du backend GKE {#group-6--gke-backend-configuration}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Expose l'interface d'administration et l'API en externe par défaut. |
| `workload_type` | `null` (résout en `Deployment`) | `StatefulSet` sélectionné automatiquement uniquement si `stateful_pvc_enabled = true`. |

### Groupe 15 — Base de données {#group-15--database}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixé par `Medusa_Common` ; MySQL n'est pas pris en charge. |
| `application_database_name` / `application_database_user` | `medusa` / `medusa` | Nom de la base de données / utilisateur de l'application. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `gcs_volumes` | `[]` | Montages de buckets supplémentaires. Ils s'ajoutent au montage par défaut du bucket de stockage sur `/server/static`. Une entrée dotée de ce `mount_path` prend sa place. |
| `enable_gcs_storage` | `false` | Définit uniquement `STORAGE_PROVIDER = "s3"` et les variables `S3_*` et crée une clé HMAC. L'image générée ne les utilise pas, ce qui signifie que cela ne bascule pas Medusa vers S3 (lu dans le code, non testé). Le bucket est créé et monté sur `/server/static` que cette valeur soit `true` ou `false`. |

### Groupe 21 — Redis et Cloud Armor {#group-21--redis--cloud-armor}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | Requis en production. |
| `redis_host` | `""` | Vide utilise l'IP de la VM NFS de la plateforme comme solution de repli (nécessite `enable_nfs = true`) ; sinon, définissez explicitement. |
| `redis_port` / `redis_auth` | `"6379"` / `""` | Port Redis / mot de passe d'authentification (sensible). |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe_config` | HTTP `/health`, délai de 120s, seuil de 40 échecs | Fenêtre totale d'environ 12 minutes. |
| `health_check_config` | HTTP `/health`, délai de 30s, seuil de 3 échecs | |

Pour tous les autres groupes (CI/CD, sauvegarde, IAM, VPC-SC, équilibreur de charge/CDN, quota de ressources, charge de travail avec état, etc.), voir [App_GKE](App_GKE.md) — Medusa hérite du comportement standard de la Fondation sans aucune surcharge spécifique à l'application.

---

## 6. Sorties {#6-outputs}

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel la charge de travail s'exécute. |
| `service_external_ip` / `service_url` | IP de l'équilibreur de charge externe / URL pour atteindre Medusa. |
| `database_instance_name` / `database_name` / `database_user` | Identifiants Cloud SQL. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (127.0.0.1 via le proxy d'authentification) / port. |
| `storage_buckets` | Buckets Cloud Storage créés — inclut toujours le bucket `storage` destiné aux fichiers importés. |
| `container_image` / `container_registry` | L'image Medusa produite par Cloud Build et son dépôt Artifact Registry. |
| `initialization_jobs` | Noms des quatre jobs d'initialisation créés. |
| `kubernetes_ready` | Indique si le cluster/la charge de travail est prêt. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `cicd_configuration` / `artifact_registry_repository` | Statut et détails CI/CD. |
| `vpc_sc_enabled` / `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Indicateurs de posture de sécurité. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (connectez-vous avec admin_email, par défaut admin@example.com). |

---

## 7. Pièges de configuration et valeurs par défaut judicieuses {#7-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service
> dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment de la planification.** Ce module transmet sa
> configuration au moteur de la fondation [App_GKE](App_GKE.md), qui valide les
> valeurs et les combinaisons au moment de la planification. Une configuration
> invalide fait échouer le **plan** avec une erreur claire et nommée avant la
> création de toute ressource — voir aussi la section Validation Guards au niveau
> du module de `modules/Medusa_GKE/README.md`.

| Paramètre | Valeur judicieuse | Risque | Conséquence si erreur |
|---|---|---|---|
| Build à partir des sources (`container_image_source = "custom"`) | Aucune action nécessaire — c'est le seul mode valide | Élevé | Toute modification du Dockerfile, de `entrypoint.sh` ou des arguments de build dans `Medusa_Common` nécessite une reconstruction réelle de Cloud Build (environ 10 minutes pour l'étape de build seule) avant de prendre effet. Forcez une reconstruction avec `tofu taint 'module.medusa_app.module.app_build.null_resource.build_and_push_application_image[0]'` si le déclencheur de hachage de contenu manque une modification. |
| `enable_redis` | `true` | Critique | Medusa journalise `"redisUrl not found. A fake redis instance will be used."` et démarre malgré tout — ce message de journal d'apparence bénigne est un repli de dev/test, et non un mode de production pris en charge. Sans Redis, tout le monde est déconnecté à chaque redémarrage ; la désactivation de Redis dans un déploiement de production de longue durée n'est pas prise en charge. |
| `medusa-verify` init job | Laisser dans la chaîne par défaut | Critique | Ce job existe spécifiquement parce qu'un échec de job d'initialisation ne provoque **pas** l'échec de l'apply du module, et `execute_on_apply` sur GKE gère uniquement l'*attente*, et non l'ordre d'ordonnancement par rapport au démarrage de la charge de travail principale. Supprimer `medusa-verify` (avec un job qui vous est propre et nommé `medusa-verify`) réouvre précisément le risque d'une base de données vide et silencieuse qu'il a été introduit pour combler. |
| Isolation de l'espace de travail pnpm (leçon pour étendre ce modèle de Dockerfile) | N/A — informatif | Élevé | Si vous clonez ce modèle à partir des sources pour une autre application basée sur un espace de travail pnpm/npm, rappelez-vous que la sortie de build produite *à l'intérieur* d'un monorepo cloné est toujours imbriquée sous le `pnpm-workspace.yaml` de ce monorepo. L'exécution de `pnpm install --prod` directement sur cette sortie la réinstalle silencieusement dans le cadre de l'espace de travail externe et peut écrire **zéro** `node_modules` — confirmé ici comme `sh: medusa: not found` à l'exécution. Copiez toujours la sortie de build autonome dans un répertoire sans ancêtre `pnpm-workspace.yaml` avant d'installer ses dépendances de production. |
| `admin_email` / mot de passe administrateur initialisé | Récupérer de Secret Manager après le déploiement | Élevé | Il n'y a pas d'identifiant administrateur pré-rempli visible nulle part sauf dans Secret Manager (sortie `admin_password_secret_id`) — le perdre signifie récupérer l'accès via `npx medusa user` manuellement contre la base de données en cours d'exécution. |
| `container_resources.memory_limit` | Valeur par défaut `1Gi` | Moyen | Inférieur à la valeur par défaut de 2 Gi de la variante CloudRun malgré l'exécution du même processus en mode worker partagé ; augmentez-le si les pods montrent une pression mémoire sous une charge combinée API + workflow en arrière-plan. |
| `application_version` | Comprendre qu'il s'agit uniquement de métadonnées | Faible | Sa modification ne fige ni ne change le code compilé ; seul `MEDUSA_STARTER_REF` (un commit figé) contrôle la branche `dtc-starter` clonée. Une compilation figée et totalement reproductible nécessite de surcharger `container_build_config.build_args`. |

---

Pour le comportement de la fondation référencé tout au long — IAM et Workload
Identity, autoscaling, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, sauvegardes et mise en miroir d'images — voir
**[App_GKE](App_GKE.md)**. La configuration d'application spécifique à Medusa
partagée avec la variante Cloud Run est décrite dans
**[Medusa_Common](Medusa_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Medusa sur GKE Autopilot](../labs/Medusa_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Medusa sur Google Cloud Run](Medusa_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Medusa Common — Configuration d'application partagée](Medusa_Common.md) — la configuration partagée par les deux cibles de déploiement.
