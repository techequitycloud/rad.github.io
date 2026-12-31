---
title: "Payload CMS on GKE Autopilot"
description: "Configuration reference for deploying Payload CMS on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/Payload_GKE.md @ 2ea88681 sha256:74497f085b9d -->

# Payload CMS on GKE Autopilot {#payload-cms-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Payload_GKE.png" alt="Payload CMS on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Payload CMS est un CMS headless et framework d'application orienté code, natif TypeScript, construit
directement sur Next.js — il ne s'agit pas d'un produit SaaS hébergé, mais d'une bibliothèque installée dans votre propre
application Next.js. Le contenu est modélisé par le biais de "Collections" typées définies dans `payload.config.ts`, et
Payload génère une interface d'administration ainsi que des API REST, GraphQL et locales à partir de cette même configuration. Ce
module déploie une véritable application Payload sur **GKE Autopilot** au-dessus du
socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et
Kubernetes.

Ce guide se concentre sur les services cloud utilisés par ce déploiement et sur la manière de les explorer et de les exploiter
depuis la Google Cloud Console et la ligne de commande. Pour les mécanismes communs à toute
application GKE — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au
[guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Payload sur RAD, et comparaison {#what-payload-costs-on-rad-and-how-that-compares}

**Pour une petite équipe, Payload sur le module GKE Autopilot de RAD coûte environ 107 $ par mois sans licence par utilisateur.** GKE convient à une application Payload qui doit rester disponible, s'exécuter sur plusieurs réplicas (pods) ou tourner aux côtés d'autres charges de travail Kubernetes. Pour un coût minimal, le [module Cloud Run](Payload_CloudRun.md) exécute le même Payload pour environ 84 $ par mois. Les chiffres sont valables au 8 octobre 2026 ; les sources sont listées à la fin de cette section.

Si vous n'en avez besoin que de manière occasionnelle — préparation d'une certification, démo, activité saisonnière —, un projet géré par RAD peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires, ce qui fait passer ces 107 $ à quelques dollars par mois. Voir **Pause it for free**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD |
|---|---|---|
| Frais de module, une fois par déploiement | 175 crédits (17,50 $ au prix de la recharge) | 157,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build à la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et aucun frais en cas de suppression ou de build en échec, jusqu'à 10 builds en échec par jour (UTC). Les sessions de lab et les projets clients font exception : les temps de build y sont toujours facturés à la minute | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation (tableau ci-dessous) | Comptabilisé à l'heure en crédits ; RAD affiche **122 crédits par jour**, soit environ 3 660 par mois (environ 366 $ au prix de la recharge ; estimé à partir des prix publics de Google, incluant les frais de cluster) |
| Qui possède quoi | Vous êtes propriétaire du projet et de sa facturation ; RAD le déploie et le met à jour | RAD est propriétaire du projet avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console et un solde minimum de crédits achetés est conservé en réserve |

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins dans le cadre d'un abonnement mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas de seconde base de données.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 1 vCPU / 1 Go | 36,08 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ |
| Cloud NAT et réseau | 5 $ |
| Cloud Storage (add-ons, sauvegardes) | 1 $ |
| Frais de gestion du cluster GKE | partagés entre toutes les app GKE du projet ; 0 $ s'il s'agit de votre unique cluster, sinon ~73 $ |
| **Total** | **environ 107 $**, ou environ 180 $ sans le niveau gratuit (free tier) |

- Le niveau gratuit de GKE couvre les frais de gestion d'un seul cluster Autopilot ou zonal par compte de facturation ; il ne s'applique donc que s'il s'agit de votre unique cluster de ce type. Cloud SQL coûte la même chose à africa-south1 (Johannesburg) ; le pod et la VM y coûtent environ 10 % de plus.
- **GKE Autopilot ne passe pas à zéro.** Au moins un pod Payload s'exécute en permanence ; le coût ci-dessus est donc identique, que quelqu'un utilise l'application ou non. Des réplicas supplémentaires ne sont ajoutés qu'en cas de charge.
- **Évitez Filestore pour un petit déploiement.** Le module utilise par défaut une petite VM NFS/cache. La plus petite instance Filestore est de 1 Tio, ce qui coûte environ 164 $ par mois à elle seule.

### Comparaison {#how-it-compares}

- Payload Cloud, l'offre hébergée propre au projet, ne publie pas de grille tarifaire publique actuelle ; cette comparaison s'établit donc face à un serveur nu (bare server).
- Un VPS nu — Hetzner CPX22 ou un Droplet DigitalOcean 2 vCPU / 4 Go, tous deux à environ 24 $/mois — est moins cher que le chiffre obtenu ci-dessus pour votre propre projet RAD. Payload n'a besoin que de 1 vCPU / 1 à 2 Go, de sorte qu'un palier de VPS plus petit et moins cher ferait probablement l'affaire ; les chiffres ci-dessus correspondent à la plus petite catégorie vérifiée de manière indépendante.
- La différence réside dans la gestion de la base de données et des secrets : les sauvegardes Cloud SQL avec restauration à un moment précis (PITR) et Secret Manager sont incluses chez RAD au lieu de constituer une tâche de maintenance personnelle sur un VPS.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Payload s'exécute dans **un projet géré par RAD**, vous disposez d'une seconde option qui
va bien au-delà de la mise à l'échelle à zéro : **supprimer l'ensemble du projet et le restaurer dans un délai de 30
jours pour un coût quasi nul.** Cela convient beaucoup mieux à un usage occasionnel —
préparation d'une certification, environnement de démo, activité saisonnière — que de faire tourner Payload
en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après leur restauration ; on ne peut donc pas compter sur cette fonctionnalité comme moyen infaillible de récupérer un projet supprimé. Avant de supprimer un projet, assurez-vous d'avoir réalisé les sauvegardes appropriées des données et de la configuration de l'application, et de les avoir stockées en dehors du projet. En cas d'échec de la restauration ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à
  Google de supprimer le projet. Google ne supprime pas le projet immédiatement : elle le
  conserve, de manière récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais
  n'est facturé pendant cette période d'attente. Contrairement à la suppression d'un seul module, cette opération ne démonte pas Cloud SQL, les machines virtuelles ou le cluster GKE
  un par un — c'est le projet entier, ainsi que tout ce qu'il contient, qui s'arrête simplement.
- **La restauration est une vérification, pas un re-build.** Dans un délai de 30 jours, le
  propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son
  compte de facturation, puis vous invite à exécuter un **Update** sur chaque déploiement pour confirmer
  que tout est bien revenu. Rien n'ayant été détruit individuellement, cet Update retrouve
  les mêmes ressources déjà en place — il s'agit d'une vérification et non d'un re-build, et un Update ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Un mois d'utilisation occasionnelle ne coûte donc que quelques dollars, et non les 366 $ par mois que représenterait un fonctionnement continu.**
  Déployez Payload, utilisez-le pendant un certain temps, supprimez le projet. Restaurez-le la prochaine fois que vous
  en avez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que
  les frais de module une seule fois et le temps pendant lequel Payload a réellement été en ligne.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet personnel où RAD gère uniquement
  la facturation), et vous devez effectuer la restauration vous-même dans les 30 jours — passé ce délai,
  Google supprime définitivement le projet. La restauration est traitée comme la création d'un nouveau projet : votre
  solde de crédits achetés doit toujours couvrir le plan minimal (le palier sandbox utilisé pour la plupart des études et démos convient). Google indique que la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.
- **Une lacune réelle : le bucket de sauvegarde ne survit pas.** Les sauvegardes de Payload sont écrites dans un
  bucket situé à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud
  Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous avez supprimé le
  projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez apporté
  des modifications à Payload que vous souhaitez conserver, copiez une sauvegarde hors du projet (sur Google Drive ou dans un bucket
  externe) avant la suppression, de la même manière que pour le flux de travail de redéploiement ci-dessous. Les fichiers
  média téléversés se trouvent dans un second bucket à l'intérieur du projet, et non dans la sauvegarde ; copiez ces fichiers
  également. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a
  aucune importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

GKE Autopilot ne passe pas à zéro entre deux requêtes. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la fenêtre de 30 jours passée, la méthode pour cesser de payer consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 175 crédits (17,50 $), car RAD recrée le projet et les services
  partagés avant Payload. La suppression ne fait réaliser des économies que si Payload devait par la suite
  rester inutilisé pendant environ 6 jours ou plus, que ce soit dans votre propre projet (environ
  3,55 $ par jour) ou dans un projet géré par RAD (122 crédits par jour).
- **La majeure partie du coût de fonctionnement provient généralement de la base de données et de la machine virtuelle partagée (fichiers/cache).**
  Elles ne s'arrêtent que lorsque plus rien d'autre dans le projet ne les
  utilise ; supprimer Payload alors que d'autres éléments partagent le
  projet ne permet d'économiser que la partie calcul propre à Payload.
- **Conservez vos données au préalable.** Les sauvegardes sont écrites dans un bucket situé à l'intérieur du déploiement et sont
  supprimées avec lui ; veillez donc à copier la dernière sauvegarde avant la suppression si vous souhaitez la conserver.
- **RAD ne recrée pas pour vous un déploiement supprimé** ; vous devez saisir à nouveau les paramètres
  lors du déploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab (lab sessions), pour la formation.** Un formateur lance une session pour une classe. Chaque participant
  obtient l'application dans son propre projet Google Cloud pour une durée de 15 minutes à 24 heures, dans le cadre d'un
  quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application ainsi que ses données. Soit le formateur finance l'ensemble des places, soit chaque participant
  paie pour sa propre utilisation. Tout est supprimé à la fin de la session et les crédits non utilisés sont
  restitués au formateur.
- **Environnements gérés (Managed Environments), pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un
  portefeuille cloisonné qu'il finance, et règle les comptes directement avec le client. Si le portefeuille
  s'épuise, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de facture inattendue. À
  la fin, le partenaire transmet le projet et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, dont le XAF, le XOF, le NGN, le GHS, le KES et
le ZAR, par carte bancaire, virement ou paiement mobile.

**Sources (8 octobre 2026) :** Prix publics de Google Cloud issus de l'API Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les tarifs propres de RAD et les estimations de crédits journaliers ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) (en anglais) pour la fenêtre de pause/restauration et ses spécificités concernant les objets Cloud Storage sans suppression logique.

---

## 1. Vue d'ensemble {#1-overview}

Payload s'exécute en tant que pod Node.js (Next.js) sur GKE Autopilot. Il n'existe **pas d'image Docker officielle Payload** — ce module compile une application de démarrage réelle et vérifiée localement à partir du code source (un modèle `create-payload-app` vide utilisant l'adaptateur PostgreSQL) via Cloud Build. Le déploiement assemble
un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pods Node.js (Next.js standalone), mis à l'échelle horizontalement |
| Build | Cloud Build | Compile l'application de démarrage Payload fournie à partir de `Payload_Common/scripts/Dockerfile` — aucune image pré-construite n'existe à récupérer |
| Base de données | Cloud SQL pour PostgreSQL 15 | Obligatoire — l'adaptateur Postgres de Payload est utilisé ; MySQL/MongoDB ne sont pas configurés |
| Stockage objet | Cloud Storage | Un bucket, `gcs-<application_name><prefix>-media`, monté sur `/app/media` avec GCS Fuse ; les médias téléversés y sont conservés |
| Secrets | Secret Manager | `PAYLOAD_SECRET` généré automatiquement ; mot de passe du premier administrateur ; mot de passe de la base de données |
| Ingress | Cloud Load Balancing | LoadBalancer externe par défaut, domaine personnalisé en option + certificat managé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire et le schéma n'est pas créé au démarrage.** Le démarrage du serveur compilé
  sur une base de données vierge crée zéro table — le job d'initialisation `payload-migrate` applique le schéma via
  la CLI `payload migrate`, en utilisant un fichier de migration pré-généré intégré dans l'image.
- **`container_image_source` est fixé à `"custom"`.** Il n'y a rien à déployer sans une exécution de Cloud
  Build — le module compile toujours `Payload_Common/scripts/` à partir du code source.
- **Les sondes de santé ciblent `/admin`, et non `/` ou une route d'API.** `/admin` sert le formulaire de
  connexion de Payload et renvoie un code `200` non authentifié ; les routes REST/GraphQL
  de Payload nécessitent une authentification et constituent des cibles de sonde inadaptées.
- **Les médias téléversés sont conservés dans un bucket.** Le module crée `gcs-<application_name><prefix>-media`
  et le monte sur `/app/media`, où Payload écrit les fichiers téléversés, afin qu'ils survivent au redémarrage d'un pod ou à un
  redéploiement. Avec `stateful_pvc_enabled = true`, le disque est monté sur `/app/media` à la place
  (`stateful_fs_group = 1001`), le montage du bucket cède sa place, et les médias se trouvent alors sur le disque
  (vérifié dans un plan, et non sur un site en cours d'exécution). Les fichiers déjà présents dans le bucket ne sont pas copiés sur le
  disque.
- **`enable_redis` et les variables associées du Groupe 21 sont déclarées mais inactives.** Elles ne sont pas transmises à
  `Payload_Common`, qui ne comporte aucun raccordement Redis.
- **`service_type` a pour valeur par défaut `LoadBalancer`.** La vérification en direct de ce déploiement
  a utilisé `ClusterIP` uniquement parce que le quota d'adresses IP statiques `IN_USE_ADDRESSES` du projet cible était épuisé
  au moment du déploiement — un choix opérationnel effectué pour ce déploiement spécifique, et non une valeur par défaut du module.
  Rebasculez sur `LoadBalancer` (ou réservez une IP statique) dès que le quota est disponible.
- **Mot de passe administrateur généré.** Le job de configuration `payload-migrate` crée le compte
  avant que le site ne soit créé ou mis à jour. La sortie `admin_password_secret` nomme le secret
  Secret Manager qui détient le mot de passe de `admin@example.com`.
- **Un réplica minimum est maintenu par défaut** (`min_instance_count = 1`).

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définies. L'espace de noms (namespace) et les autres identifiants sont
indiqués dans les [Sorties du déploiement](#5-outputs).

### A. GKE Autopilot — la charge de travail Payload {#a-gke-autopilot--the-payload-workload}

Les pods Payload sont planifiés sur Autopilot, qui facture le CPU et la mémoire que les pods demandent
réellement.

- **Console :** Kubernetes Engine → Workloads → sélectionnez la charge de travail Payload pour afficher les pods,
  les révisions et les événements. Kubernetes Engine → Services & Ingress affiche l'IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail (Deployment vs
StatefulSet) sont gérés.

### B. Cloud Build — building the Payload image {#b-cloud-build--building-the-payload-image}

Aucune image Payload officielle n'existant, chaque déploiement (et chaque redéploiement suite à une modification du Dockerfile ou du
code source) déclenche une exécution de Cloud Build sur `Payload_Common/scripts/`.

- **Console :** Cloud Build → History.
- **CLI :**
  ```bash
  gcloud builds list --project "$PROJECT" --limit=10
  gcloud builds log <build-id> --project "$PROJECT"
  ```

### C. Cloud SQL for PostgreSQL 15 {#c-cloud-sql-for-postgresql-15}

Payload stocke toutes les données de l'application (Collections, utilisateurs, métadonnées des documents téléversés) dans une instance gérée
Cloud SQL pour PostgreSQL 15. Les pods y accèdent de manière privée via le conteneur secondaire (sidecar) **Cloud SQL Auth Proxy**
sur un socket Unix ; aucune IP publique n'est exposée. Lors du premier déploiement, `db-init` crée la
base de données et le rôle, puis `payload-migrate` applique le schéma.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, le nom de la base de données, l'utilisateur et le secret Secret Manager contenant le mot de passe sont
tous affichés dans les [Sorties](#5-outputs). Consultez [App_GKE](App_GKE.md) pour le modèle de connexion,
les sauvegardes automatisées et la rotation des mots de passe.

### D. Secret Manager {#d-secret-manager}

Deux secrets sont générés automatiquement et stockés dans Secret Manager : `PAYLOAD_SECRET`
(utilisé pour signer les jetons de session/authentification de Payload) et le mot de passe du premier administrateur (utilisé uniquement par
le job `payload-migrate`). Le mot de passe de la base de données est géré séparément par le socle.

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour l'intégration et la rotation via Secret Store CSI.

### E. Réseau et ingress {#e-networking--ingress}

Par défaut, la charge de travail est exposée via une IP externe Cloud Load Balancing
(`service_type = LoadBalancer`). Un domaine personnalisé avec un certificat géré par Google peut être
activé, et une adresse IP statique peut être réservée afin que l'adresse survive aux redéploiements.

- **Console :** Network services → Load balancing ; VPC network → IP addresses.
- **CLI :**
  ```bash
  kubectl get svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Si le déploiement a été configuré sur `service_type = "ClusterIP"` (par exemple parce que le quota d'adresses IP statiques
était épuisé au moment du déploiement), accédez à l'application depuis l'intérieur du cluster à la place :

```bash
kubectl port-forward -n "$NAMESPACE" svc/<service-name> 18080:3000
curl -s http://localhost:18080/admin -o /dev/null -w '%{http_code}\n'
```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails sur les adresses IP statiques.

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les flux de sortie standard (stdout/stderr) des pods sont acheminés vers Cloud Logging ; les métriques de GKE et Cloud SQL sont acheminées vers Cloud Monitoring.
Des tests de disponibilité (uptime checks) et des règles d'alerte facultatifs sont disponibles.

- **Console :** Logging → Logs Explorer ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Payload {#3-payload-application-behaviour}

- **Configuration de la base de données lors du premier déploiement.** `db-init` (utilisant `postgres:15-alpine`) se connecte via le
  Cloud SQL Auth Proxy et crée de manière idempotente le rôle applicatif et la base de données.
- **La migration du schéma est un job séparé et dépendant.** `payload-migrate` (`depends_on_jobs =
  ["db-init"]`) exécute `./node_modules/.bin/payload migrate` à partir d'une copie complète `/app/cli`
  de `node_modules` + le code source TypeScript intégré dans l'image — l'environnement d'exécution minimaliste Next.js standalone
  utilisé pour desservir le trafic n'inclut pas la CLI de Payload ni ses dépendances. Sur GKE, le Cloud SQL
  Auth Proxy s'exécute en tant que conteneur secondaire natif (native sidecar) ; le script de migration lui envoie un signal d'arrêt via
  `http://localhost:9091/quitquitquit` une fois les migrations terminées.
- **`PAYLOAD_SECRET` doit être considéré comme immuable après le premier démarrage.** Il signe les jetons de
  session/authentification de Payload ; le faire pivoter invalide toutes les sessions actives.
- **Chemin de santé (health path).** Les sondes de démarrage et de vivacité ciblent `/admin` — la route de l'interface d'administration de Payload, qui
  renvoie un code `200` non authentifié une fois que le serveur Node.js et la connexion à la base de données sont prêts.
  Prévoyez plusieurs minutes lors du premier démarrage pour que le job `payload-migrate` se termine avant que le service
  ne soit en mesure de servir du contenu réel.
- **Premier administrateur.** Connectez-vous en tant que `admin@example.com` avec le mot de passe lu par
  `gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"`.
  Le job de configuration `payload-migrate` crée le compte avant que le site ne soit créé ou mis à jour.
  Un site qui possède déjà des utilisateurs n'est pas modifié : sur un site existant, vérifiez la liste des utilisateurs pour identifier
  les comptes que vous ne connaissez pas.
- **Persistance des téléversements de médias.** Les fichiers téléversés sont écrits dans `/app/media`, qui correspond au
  bucket monté `gcs-<application_name><prefix>-media`. Testé sur un site réel le 25 décembre 2026 :
  avec l'ancien code, le fichier disparaissait après un redémarrage ; avec le nouveau code, il était toujours présent,
  identique, après un redémarrage et après un second apply. Vos propres entrées `gcs_volumes` sont ajoutées à ce point de montage. Il est omis uniquement si un autre élément
  se trouve déjà sur `/app/media` : l'une de vos entrées `gcs_volumes` (même chemin),
  un disque persistant (`stateful_pvc_enabled` avec `stateful_pvc_mount_path` à ce chemin),
  ou le disque partagé (`enable_nfs` avec `nfs_mount_path` à ce chemin). Les fichiers téléversés se trouvent
  alors sur ce point de montage. Vérifié dans un plan, et non sur un site en cours d'exécution.
  Les sauvegardes couvrent PostgreSQL uniquement ; les médias se trouvent dans le bucket, et non dans l'archive de sauvegarde.
- **`create_cloud_storage = false` :** le module ne crée aucun bucket mais monte tout de même
  `gcs-<application_name><prefix>-media`. Créez d'abord un bucket portant ce nom, sous peine de voir le site
  refuser de démarrer (d'après le code, non testé).
- **Sites existants :** les fichiers téléversés avant cette mise à jour se trouvent à l'intérieur du conteneur. Ils sont perdus
  lorsque la mise à jour remplace le conteneur, et rien ne les copie vers le bucket. Téléchargez-les
  avant d'effectuer la mise à jour.
- **`service_type` peut nécessiter une inversion manuelle.** En cas d'exposition sous forme de `ClusterIP` en raison de contraintes de
  quota d'adresses IP, l'application n'est accessible que via `kubectl port-forward`/`kubectl exec` jusqu'à ce qu'elle soit
  rebasculée sur `LoadBalancer` (ou qu'une adresse IP statique soit réservée) et re-déployée.
- **Inspecter l'exécution d'un job :**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<job-name>
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement de la même manière que sur la plateforme de déploiement. Seuls les paramètres spécifiques
ou notables pour Payload sont listés ; toutes les autres entrées sont héritées de
[App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `payload` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_display_name` | `Payload CMS` | Nom explicite affiché dans la console. Texte résiduel provenant de la source du clone du module — à remplacer par `Payload CMS` au moment du déploiement ; c'est purement cosmétique. |
| `application_version` | `latest` | Balise de suivi de déploiement intégrée dans l'image via l'argument de build Cloud Build `application_version`. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `custom` | Fixe — il n'y a pas d'image Payload pré-construite à déployer. |
| `min_instance_count` / `max_instance_count` | `1` / `3` | Réplicas minimums maintenus au chaud ; GKE ne passe pas à zéro. |
| `container_port` | `3000` | Valeur par défaut de Next.js. |
| `container_resources` | `{ cpu_limit="1000m", memory_limit="1Gi" }` | Payload (Next.js) a besoin d'une marge de manœuvre pour le serveur standalone ainsi que pour l'empreinte TypeScript/CLI du job de migration ; envisagez d'augmenter la mémoire pour la production. |
| `enable_cloudsql_volume` | `true` | Conteneur secondaire Cloud SQL Auth Proxy pour les connexions par socket. |
| `enable_image_mirroring` | `true` | Met en miroir l'image construite dans Artifact Registry. |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires. Ne définissez ni `PAYLOAD_SECRET` ni `DATABASE_URL` ici — ces deux éléments sont calculés automatiquement. |
| `secret_environment_variables` | `{}` | Table de correspondance entre variable d'environnement et nom de secret Secret Manager. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Mode d'exposition du service Kubernetes. Définissez sur `ClusterIP` si le quota d'adresses IP statiques du projet est épuisé ; accédez-y plutôt via `kubectl port-forward`. |
| `workload_type` | `null` (résout vers `Deployment`) | Payload n'a pas besoin de PVCs par pod par défaut. |
| `session_affinity` | `None` | Aucune exigence de persistance de session (sticky session) pour cette application de démarrage minimale. |

### Groupe 11 — Cloud Storage et Artifact Registry {#group-11--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_gcs_storage` | `false` | Déclaré dans `variables.tf` mais **non transmis** à `Payload_Common` — sans effet. Le bucket de médias est créé et monté, que cette valeur soit `true` ou `false`. |
| `gcs_volumes` | `[]` | Montages de volumes GCS Fuse. Vos entrées sont ajoutées au montage par défaut du bucket de médias sur `/app/media`. Une entrée sur `/app/media` prend sa place. |

### Group 13 — Filesystem (NFS) & Jobs {#group-13--filesystem-nfs--jobs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laissez vide pour utiliser la chaîne intégrée `db-init` → `payload-migrate`. Les jobs que vous ajoutez s'exécutent en parallèle ; un job portant le même nom remplace celui intégré. |
| `enable_nfs` | `false` | Non requis — les données propres à Payload résident dans Postgres, et non sur NFS. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe_config` | HTTP `/admin`, délai de 120s, période de 15s, 40 essais | Fenêtre totale d'environ 12 minutes pour que les migrations du premier démarrage se terminent. |
| `health_check_config` | HTTP `/admin`, délai de 30s | Sonde de vivacité (liveness). |

### Groupe 15 — Backend de base de données {#group-15--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixe ; Payload requiert PostgreSQL. |
| `application_database_name` / `application_database_user` | `payload` / `payload` | Nom de la base de données PostgreSQL et utilisateur applicatif. Immuable après le premier déploiement. |

### Groupe 19 — Domaine personnalisé, adresse IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `reserve_static_ip` | `true` | IP externe stable lors des redéploiements — utile une fois que `service_type = LoadBalancer` est rétablie après un éventuel repli temporaire `ClusterIP`. |

### Groupe 21 — Cloud Armor et cache Redis {#group-21--cloud-armor--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` / `redis_host` / `redis_port` / `redis_auth` | `true` / `""` / `6379` / `""` | **Inactif.** Déclaré dans `variables.tf` (avec une description affirmant que Payload v0.4+ requiert Redis) mais jamais transmis à `Payload_Common`, qui ne comporte aucun raccordement Redis. Définir ces valeurs n'a aucun effet. |

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et
d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms (namespace) dans lequel la charge de travail s'exécute. |
| `service_cluster_ip` | ClusterIP interne au cluster. |
| `service_external_ip` | IP externe du LoadBalancer (lorsqu'une IP statique est réservée ou `service_type = LoadBalancer`). |
| `service_url` | URL pour accéder à Payload. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données applicative / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe initial de `admin@example.com`. |
| `database_host` / `database_port` | Point de terminaison (endpoint) DB (127.0.0.1 via l'Auth Proxy) / port. |
| `storage_buckets` | Buckets créés, incluant le bucket `media` qui conserve les fichiers téléversés. |
| `container_image` / `container_registry` | Image construite et dépôt Artifact Registry. |
| `initialization_jobs` / `db_import_job` | Noms des jobs de configuration et d'import (optionnel). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut de surveillance (monitoring) et canaux. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails CI/CD. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et statut CMEK. |

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen**
> (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `PAYLOAD_SECRET` (généré automatiquement) | Ne jamais effectuer de rotation après le premier démarrage | Critique | Effectuer une rotation invalide toutes les sessions actives, forçant tous les utilisateurs à se reconnecter. |
| `application_database_name` / `application_database_user` | Définir une seule fois | Critique | Immensurable après le premier déploiement ; le renommage recrée la base de données/l'utilisateur et détruit toutes les données. |
| Calendrier `startup_probe_config` / `payload-migrate` | Prévoir la fenêtre complète d'environ 12 minutes | Élevé | Si la fenêtre de la sonde est raccourcie en deçà du temps nécessaire à `payload-migrate`, le pod peut être marqué comme non sain avant la fin de la migration du schéma, les deux s'exécutant simultanément plutôt que la sonde n'attendant le job. |
| Persistance des médias/uploads | Laisser le point de montage des médias par défaut en place, ou placer votre propre point de montage sur `/app/media` | Élevé | Sans point de montage sur `/app/media`, les uploads restent à l'intérieur du conteneur et sont perdus à chaque redémarrage ou nouveau déploiement de pod. Les fichiers uploadés avant la mise à jour ayant ajouté le point de montage sont perdus lors du remplacement du pod ; téléchargez-les au préalable. |
| `service_type` | `LoadBalancer` (par défaut) | Élevé | S'il est laissé sur `ClusterIP` (par exemple après un repli motivé par un quota), l'application n'est plus accessible de l'extérieur tant qu'il n'est pas réactivé. |
| `enable_gcs_storage` | Ne pas compter sur ce paramètre | Moyen | Déclaré mais non transmis à `Payload_Common` — il n'a aucun effet. Le seau de médias est monté dans tous les cas. |
| `enable_redis` / `redis_*` | Ne pas compter sur ces paramètres | Moyen | Déclarés mais non transmis à `Payload_Common`, qui ne comporte aucun câblage Redis — les modifier n'a aucun effet. |
| Premier mot de passe administrateur (`admin@example.com`) | Généré (`admin_password_secret`) | Moyen | Le secret conserve uniquement le premier mot de passe ; il ne suit pas un mot de passe que vous choisissez dans Payload. |
| `container_image_source` | Laisser sur `custom` | Faible | Il n'existe pas d'image Payload pré-construite ; définir `prebuilt` sans un `container_image` valide casse le déploiement. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_GKE](App_GKE.md)**. La configuration d'application spécifique à Payload partagée avec la variante Cloud Run est décrite dans **[Payload_Common](Payload_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Hands-on lab: Payload CMS on GKE Autopilot](../labs/Payload_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Payload CMS on Google Cloud Run](Payload_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Payload Common — Shared Application Configuration](Payload_Common.md) — la configuration partagée par les deux cibles de déploiement.
