---
title: "DocuSeal sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez DocuSeal sur GKE Autopilot dans votre propre projet Google Cloud (installation guidée, vérification, opérations, observabilité et suppression)."
---

<!-- translated-from: docs/labs/Docuseal_GKE.md @ 3ab7d334 sha256:bd9ea294fde5 -->

# DocuSeal sur GKE Autopilot — Guide de lab {#docuseal-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Docuseal_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** chemin principal (tâches 1 à 2) environ 45 à 60 minutes, dont une grande partie à attendre le premier déploiement et le certificat Gateway ; chaque lab de fonctionnalité prend 10 à 40 minutes ; l'ensemble du lab de bout en bout prend environ 8 à 9 heures.

DocuSeal est une plateforme de signature de documents open source (une alternative à DocuSign) : vous y téléchargez un PDF, y placez des champs et l'envoyez pour signature. Le module **DocuSeal on GKE Autopilot** l'exécute sous forme de déploiement Kubernetes sur le port 3000, derrière l'équilibreur de charge global Gateway API, adossé à Cloud SQL pour PostgreSQL 15 via un sidecar Cloud SQL Auth Proxy sur `127.0.0.1`. C'est un wrapper léger : les éléments spécifiques à DocuSeal proviennent de la configuration d'application DocuSeal partagée — une image légère construite `FROM docuseal/docuseal` dont le point d'entrée assemble `DATABASE_URL` à partir des variables `DB_*` de la plateforme, puis démarre le serveur web Puma de DocuSeal (lequel exécute les migrations de schéma de DocuSeal au démarrage), un secret Rails généré `SECRET_KEY_BASE`, un bucket `storage`, un job `db-init` et un job `docuseal-prepare` qui crée le premier administrateur avec un mot de passe généré. DocuSeal conserve les documents téléchargés et signés sous `WORKDIR` (`/data/docuseal`), où ce module monte le partage NFS partagé. Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_GKE.

Ce lab concerne l'exploitation du **module GKE et de la plateforme Google Cloud**, et non DocuSeal en soi. Il s'agit de nombreux labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 à 2).** Déployez une base de référence avec les valeurs par défaut et vérifiez-la (y compris la première connexion en tant qu'administrateur). Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalité.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son temps, son coût et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploiter, observer, dépanner, supprimer (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code de socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu du lab {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer DocuSeal avec les valeurs par défaut, vous connecter en tant qu'administrateur et trouver chaque ressource créée | 35–50 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers les personnes et apposer des étiquettes d'imputation des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes qui apparaissent | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms des ressources, et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et redimensionner un pod en cours d'exécution | 30 min | Oui (plus de pods) | Aucune |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets Secret Manager dans le pod, et voir les valeurs ressemblant à des identifiants être déplacées automatiquement dans un secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Isoler l'espace de noms avec une NetworkPolicy, affiner le calendrier d'arrêt et de déploiement progressif, et voir quelle stratégie le partage NFS impose | 25 min | Non | Le service mesh / Multi-Cluster Services nécessitent des fonctionnalités de plateforme (optionnel) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en un StatefulSet avec un disque persistant par pod et **prouver** la persistance avec une séquence écriture–redémarrage–lecture | 35 min | Oui (un disque de 10 Go par pod) | Aucune |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner ce que l'espace de noms peut consommer avec une ResourceQuota dimensionnée pour que les mises à jour progressives fonctionnent toujours | 15 min | Non | Aucune |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Maintenir l'application disponible pendant les mises à niveau des nœuds avec un PodDisruptionBudget et répartir les réplicas entre les zones | 20 min | Oui (un deuxième pod) | Aucune |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes de démarrage / de vivacité / de disponibilité (qui pilotent également la sonde de santé de la Gateway), et ajouter un test de disponibilité et une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucune |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service connexe que l'application atteint par une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucune |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Confirmer que le partage NFS se trouve là où DocuSeal écrit ses documents et prouver qu'un fichier survit au remplacement d'un pod | 20 min | Non | Aucune |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire depuis le pod et l'chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucune |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Voir exactement quelles variables Redis le module injecterait, et pourquoi DocuSeal laisse Redis de côté | 15 min | Non | Aucune |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Ajouter une extension PostgreSQL, exposer la connexion sous des noms supplémentaires et faire pivoter le mot de passe de la base de données de DocuSeal sans l'interrompre | 40 min | Faible (job de rotation) | Aucune |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifier le CronJob d'exportation de base de données, exécuter une sauvegarde à la demande et voir ce qu'une restauration nécessite | 25 min | Faible (bucket de sauvegarde) | Un dump personnel à restaurer (optionnel) |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données de l'application | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Placer l'application derrière l'équilibreur de charge Gateway API avec un certificat HTTPS `nip.io` sans configuration (ou votre propre domaine) et contrôler son IP statique | 40 min | Oui (équilibreur global + IP) | Propre domaine optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google devant l'application avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les injections SQL et le XSS et limite le taux de requêtes, et voir ce que fait et ne fait pas `enable_cdn` | 35 min | Oui (politique Armor, équilibreur) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; parcourir un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer DocuSeal sur GKE depuis la plateforme RAD, vous connecter en tant qu'administrateur et localiser toutes les ressources qu'il provisionne dans le cluster et le projet.
- Expliquer comment le module connecte DocuSeal à PostgreSQL, à son secret de signature et au partage NFS.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver l'effet de chaque modification en consultant l'objet Kubernetes en direct, la ressource Google Cloud ou la vue propre du pod.
- Reconnaître les paramètres que ce module affiche mais n'utilise pas.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, le serveur NFS, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et
  `gcloud auth application-default login` terminés.
- Les droits IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet, afin de pouvoir lire le cluster, Secret Manager et Monitoring. `kubectl` nécessite au moins le rôle **Développeur Kubernetes Engine**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir un code de vérification** (**Get code de vérification**), d'exécuter les commandes indiquées en tant que propriétaire du projet, puis de cliquer sur **Vérifier** (**Verify**)) et d'attribuer le rôle **Propriétaire** (**Owner**) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Toutes les autres saisies — y compris tous les paramètres des labs de fonctionnalités ci-dessous — se modifient ensuite à l'aide du bouton **Update** (Mettre à jour) sur la page du déploiement après avoir coché **Enable advanced mode** (Activer le mode avancé), qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables de shell une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="docuseal"           # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
export LOCATION=$(gcloud container clusters list --project="$PROJECT" --format="value(location)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --location="$LOCATION" --project="$PROJECT"

# Derived names. The module names everything after the SERVICE NAME:
#   service_name = application_name + tenant_id + an 8-character hash
# and, unless you set namespace_name, the namespace has the same name.
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"                       # Deployment / Service / job prefix
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, PDB, NetworkPolicy)
export WL="deploy/$SERVICE"                # becomes sts/$SERVICE in Lab 7
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Exécutez à nouveau le bloc de noms dérivés après la Tâche 1, une fois que l'espace de noms existe. Trois autres variables proviennent du déploiement en cours d'exécution et sont définies dans la Tâche 1 : `HOST` (le nom d'hôte HTTPS public), `URL` et
`DB_SECRET`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments** (Déploiements), cliquez sur **Update** (Mettre à jour), cochez **Enable advanced mode** (Activer le mode avancé) pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plans) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Modifiable sans risque ou non (Update-safe vs not).** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** (Modifiable sans risque) issue des métadonnées du module. Un champ signalé comme modifiable sans risque peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce signal affiche un avertissement avant que vous ne le modifiiez, car le changement peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est réglé sur **Enforce Update Safe** (Appliquer les modifications sans risque), les champs non signalés sont en lecture seule — il s'agit d'une protection de la plateforme pour un déploiement en production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis continuez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet apporté par vos soins.
- **La validation au moment du plan fait partie de la leçon.** Si une combinaison est invalide, la mise à jour échoue au stade du **plan** en affichant un message d'erreur qui nomme les variables, et rien n'est modifié. Plusieurs labs vous en montrent délibérément un.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis utilisez **Revert** (Rétablir) (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause d'un changement.
- **Vérifier en relisant la ressource déployée.** Chaque étape de vérification lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` du point de terminaison, ou une écriture-redémarrage-lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres sont passés au vert sans rien changer (ils sont signalés dans la section *À surveiller* (*Watch out for*) de chaque lab). Une application réussie (verte) n'est pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

La base de référence (baseline) correspond aux valeurs par défaut du module. Le Groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez définir ; il est donc traité ici plutôt que dans son propre lab.

Ce que les valeurs par défaut vous apportent : un pod DocuSeal (limites de 2 vCPU / 4 Gio) géré par un HorizontalPodAutoscaler pouvant monter jusqu'à cinq ; un Deployment avec la stratégie **Recreate** (car NFS est monté) ; un sidecar Cloud SQL Auth Proxy ; le partage NFS à l'emplacement `/data/docuseal` ; Redis désactivé ; une affinité de session `ClientIP` ; une passerelle (Gateway) avec une IP globale réservée, un certificat géré par Google et un nom d'hôte HTTPS `<ip-with-dashes>.nip.io`
(`enable_custom_domain = true`) ; un PodDisruptionBudget ; `SECRET_KEY_BASE`, le mot de passe de l'administrateur et le mot de passe de la base de données dans Secret Manager, synchronisés dans l'espace de noms ; les buckets `gcs-<service>-data`,
`gcs-<service>-storage` (ajouté par la configuration DocuSeal) et `gcs-<service>-backups` ; ainsi qu'un CronJob nocturne d'export de base de données.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **DocuSeal (GKE)** depuis la liste **Platform Modules** (Modules de la plateforme), et choisissez **Configuration Form** (Formulaire de configuration) sous la question *How would you like to configure this deployment?* (Comment souhaitez-vous configurer ce déploiement ?) (le formulaire s'ouvre sur l'**Assistant conversationnel** (**Conversational Assistant**) si vous possédez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module** (Déployer le module). Si une instance de DocuSeal s'exécute déjà sur le même tenant dans ce projet, définissez `application_name` (Groupe 3) sur une autre valeur, telle que `docuseal-lab`, et mettez à jour `APP` dans vos variables de shell en conséquence. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** (Confirmation du déploiement) et cliquez sur **Submit** (Soumettre) (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet apporté, terminez-la et cliquez sur **Confirm** (Confirmer)). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'a pas, puis construit l'image wrapper avec Cloud Build, crée les secrets, l'espace de noms, les secrets Kubernetes synchronisés depuis Secret Manager et les buckets, exécute les jobs ponctuels (les composants du socle `nfs-setup` et `db-create`, puis ceux de DocuSeal : `db-init`, qui crée le rôle et la base de données et attribue le schéma `public` au rôle de l'application, et `docuseal-prepare`, qui crée les tables et le premier administrateur), et enfin crée le Deployment et la Gateway. Au démarrage, le point d'entrée (entrypoint) construit `DATABASE_URL` et passe le relais à Puma ; DocuSeal migre son schéma au démarrage. Un premier déploiement prend environ **25 à 40 minutes**.

   > Sur un cluster tout neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les logs.

3. Lorsque le déploiement indique un succès, réexécutez le bloc de noms dérivés de la section **Prerequisites** afin que `NS`, `SERVICE` et `PREFIX` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à trouver un Deployment `$SERVICE` avec un pod (`2/2` — DocuSeal plus `cloud-sql-proxy`), un HPA
   `1/5`, des jobs terminés `…-nfs-setup`, `…-db-create`, `…-db-init` et `…-docuseal-prepare`, un CronJob `$SERVICE-db-export`
   et une Gateway `${PREFIX}-gateway`.

4. Recherchez l'adresse publique et le secret de la base de données :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   echo "$URL  $DB_SECRET"
   ```

   La Gateway est le seul point d'entrée public : lorsqu'elle est activée, le service DocuSeal est créé en tant que `ClusterIP` même si `service_type` est défini par défaut sur `LoadBalancer`.

Paramètres du Groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'il fait |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP où les ressources sont déployées (par exemple, 'my-project-123'). |
| `tenant_id` | `"demo"` | **Non** | Identifiant de tenant utilisé pour le nommage des ressources. Partagé par tous les modules déployés sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (par exemple, prod, dev, t1) — la limite supérieure est imposée par la limite de 30 caractères des ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Health.** `/up` (l'endpoint de santé intégré de Rails) est le chemin des sondes de démarrage, de vivacité (liveness) et de disponibilité (readiness) ainsi que de la vérification de santé de la Gateway, qui nécessite un littéral `200` :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/up"   # 200
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"     # 302 (to sign-in)
   ```

   *`/up` 200 et `/` 302 au niveau du pod ont été observés dans l'enregistrement du 11-09-2026.*
   Un code 302 sur `/` est normal : DocuSeal redirige chaque visiteur non authentifié.

   > Un certificat et une Gateway gérés par Google flambant neufs peuvent prendre **5 à 15 minutes** après la fin du déploiement avant de répondre en HTTPS, et le certificat jusqu'une heure. En attendant, accédez au pod via un transfert de port (port-forward) : `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`, puis
   > `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8080/up`.

2. **Vérifiez la configuration de DocuSeal** (noms des secrets uniquement) :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
     'for v in DB_HOST DB_PORT WORKDIR RAILS_LOG_TO_STDOUT GKE_SERVICE_URL; do echo "$v=$(printenv $v)"; done; printenv | cut -d= -f1 | grep -E "^(SECRET_KEY_BASE|DB_PASSWORD)$"'
   kubectl logs -n "$NS" "$WL" -c "$APP" | grep "cloud-entrypoint"
   ```

   Attendu : `DB_HOST=127.0.0.1` (le sidecar proxy), `WORKDIR=/data/docuseal`, les deux noms de secrets
   présents, et dans les logs `DATABASE_URL: loopback proxy TCP (127.0.0.1:5432)`, puis
   `WORKDIR=/data/docuseal SECRET_KEY_BASE=<set>` et la transmission à Puma. Sur cette branche, le
   point d'entrée se connecte sans SSL, car le proxy chiffre la connexion vers Cloud SQL.

3. **Connectez-vous en tant qu'administrateur.** Ouvrez `$URL` dans un navigateur et connectez-vous avec
   `admin@example.com` (le paramètre `admin_email`) et le mot de passe généré, qui se trouve dans le
   secret nommé par la sortie `admin_password_secret` :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~docuseal-admin-password" --format="value(name)" | head -1)"
   ```

   Le job `docuseal-prepare` crée cet administrateur avant que le site ne soit public, de sorte que le formulaire de configuration de DocuSeal ne s'ouvre pas. Modifiez le nom, l'e-mail et le mot de passe dans votre profil. Un site qui contenait déjà des utilisateurs lors de sa mise à jour conserve ces derniers ainsi que leurs mots de passe.

4. **Vérifiez ce que le socle a provisionné :**

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /data/docuseal     # the NFS share
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud secrets list --project="$PROJECT" --filter="name~docuseal" --format="value(name)"
   ```

   Attendez-vous au partage monté depuis le serveur NFS (observé sous le nom `nfs4` dans l'enregistrement du 11-09-2026), aux
   trois buckets listés dans la Tâche 1 (DocuSeal n'en utilise aucun pour les documents — ceux-ci vont sur le partage
   NFS), et à `secret-<tenant><hash>-docuseal-secret-key-base` et
   `secret-<tenant><hash>-docuseal-admin-password` parmi les secrets.
   **Traitez `SECRET_KEY_BASE` comme permanent** : Rails signe les sessions et chiffre les identifiants stockés
   avec celui-ci, de sorte qu'une nouvelle valeur déconnecte tout le monde et peut rendre les paramètres chiffrés illisibles.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms (namespace), un Deployment et un bucket **déjà existants**.
**Durée :** 15 min · **Coût :** aucun au-delà des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs devant se voir accorder l'accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Oui | Paires clé-valeur de libellés appliquées à toutes les ressources (par ex. &#123; environment = "dev", team = "support" }). |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que les canaux de notification, deux règles d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour en place** sur l'espace de noms, le Deployment, les objets de compte de service et les buckets. Rien n'est remplacé. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Labels reached the live Kubernetes objects (they existed before this update)
kubectl get ns "$NS" --show-labels | tr ',' '\n' | grep -E "env=|cost-team="
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.labels}{"\n"}'          # contains cost-team: platform

# ...and a GCS bucket
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(labels)"

# Monitoring objects created by support_users
gcloud beta monitoring channels list --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,type,labels.email_address)"
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,enabled)"                                      # cpu- and memory-utilization-alert
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "GKE Dashboard"
```

Attendu : les deux libellés présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `DocuSeal - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un second canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/" >/dev/null; done`) pour voir les panneaux de requêtes et de CPU bouger.

#### Points de vigilance {#watch-out-for}

- Les clés/valeurs des libellés doivent être en minuscules (règles des libellés GCP). Un libellé invalide fait échouer l'apply sur la première ressource GCP qui le rejette.
- `support_users` sert uniquement aux alertes. L'accès à l'application est contrôlé par l'IAP (Lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

Le retour arrière (revert) supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance active).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, et savoir quel champ d'identité ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et une description et trouver où ils apparaissent · comprendre pourquoi `application_name` est figé · voir ce que fait `application_version` sur un build personnalisé.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** le paramètre `support_users` du Lab 2 permet l'existence du tableau de bord, qui est l'endroit où le nom d'affichage s'affiche.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"docuseal"` | **Non** | Identifiant interne de l'application. Doit être en minuscules (par ex., 'docuseal'). |
| `application_display_name` | `"DocuSeal"` | Oui | Nom lisible par l'homme pour l'application (par ex., 'DocuSeal'). |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'application (par ex., 'DocuSeal document signing on GKE Autopilot'). |
| `application_version` | `"latest"` | Oui | Version de DocuSeal à exécuter, sous forme de tag exact de son image. 'latest' désigne la version testée '3.4.4', afin qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et lancez un apply. |
| `admin_email` | `"admin@example.com"` | Oui | E-mail de connexion du premier administrateur. Le mot de passe est généré et conservé dans Secret Manager (sortie `admin_password_secret`). Utilisé uniquement sur un nouveau site. |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Lab DocuSeal"                      # shows up in the dashboard title
application_description  = "DocuSeal lab deployment"           # documentation only
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Seul le tableau de bord est mis à jour en place ; aucune modification de charge de travail. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab DocuSeal"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

#### Pour aller plus loin {#explore-further-1}

- **Montée de version :** définissez `application_version` sur un tag publié pour `docuseal/docuseal`. Il est transmis au build en tant que `DOCUSEAL_VERSION`, il sélectionne donc réellement la version de DocuSeal, et un tag qui n'existe pas fait échouer Cloud Build. Ne passez pas à une version plus ancienne que celle en cours d'exécution : les migrations de DocuSeal ne vont que de l'avant, exportez donc d'abord la base de données (Lab 17). Surveillez **Cloud Build → History** pour voir un nouveau build, puis confirmez le nouveau tag : `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. Les pods utilisent `imagePullPolicy: Always` pour les images personnalisées, de sorte qu'une image reconstruite sous un tag réutilisé est tout de même récupérée.

#### Points de vigilance {#watch-out-for-1}

- Une montée de version reconstruit l'image — cela teste Cloud Build autant que le module. Si le build échoue, la charge de travail conserve l'image précédente.
- `latest` désigne la version testée `3.4.4` : une reconstruction sur la valeur par défaut ne fait pas passer DocuSeal à une autre version. Pour passer à une version plus récente, effectuez une sauvegarde et définissez le tag exact de cette version.
- Le socle utilise la stratégie **Recreate** (le stockage NFS est monté), de sorte qu'un déploiement de version entraîne une brève interruption pendant que l'ancien pod s'arrête avant que le nouveau ne démarre.

#### Rétablir {#revert-1}

```hcl
application_display_name = "DocuSeal"
application_description  = "DocuSeal document signing on GKE Autopilot"
```

Si vous êtes passé à une version plus récente, laissez `application_version` tel quel. `latest` représente la version testée `3.4.4`, de sorte un retour en arrière pourrait constituer une rétrogradation.

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** Contrôler le nombre de pods en cours d'exécution et leur taille, choisir entre l'autoscaling horizontal (HPA) et vertical (VPA), et redimensionner un pod en cours d'exécution.

**Vous allez :** augmenter les seuils minimal et maximal du HPA et voir un second pod apparaître · allonger le délai d'expiration de l'équilibreur de charge · redimensionner le pod en cours d'exécution et relire sa nouvelle taille · constater que le plan refuse un VPA dont le minimum est supérieur à 1.
**Durée :** 30 min · **Coût :** chaque pod supplémentaire est facturé pour le CPU et la mémoire qu'il demande (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Indique si la charge de travail Kubernetes est déployée. Définissez sur false pour provisionner uniquement l'infrastructure. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active l'autoscaling vertical (Vertical Pod Autoscaling) pour l'ajustement automatique des requêtes CPU/mémoire. |
| `container_image_source` | `"custom"` | **Non** | Détermine la source de l'image de conteneur. 'prebuilt' ou 'custom'. |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods. (par ex., 1) |
| `max_instance_count` | `5` | Oui | Nombre maximal de réplicas de pods. (par ex., 5) |
| `container_image` | `""` | Oui | URI de l'image déployée sur GKE. Laissez vide pour utiliser l'image par défaut ou générée par build. |
| `container_port` | `3000` | Oui | Port TCP sur lequel DocuSeal écoute à l'intérieur du conteneur. DocuSeal s'exécute via Puma, qui écoute par défaut sur le port 3000. Sur GKE, la variable d'environnement PORT n'est PAS injectée (contrairement à Cloud Run), donc Puma utilise sa valeur par défaut 3000 — le container_port et les sondes K8s DOIVENT par conséquent être configurés sur 3000, faute de quoi les sondes ciblent un port inactif et le pod n'atteint jamais l'état Ready bien que l'application soit saine. |
| `container_resources` | voir `variables.tf` | Oui | Limites et requêtes de CPU/mémoire pour le conteneur Docuseal. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pour la réponse d'un pod backend. (par ex., 300) |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP pour le backend du Service Kubernetes. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image de conteneur depuis son registre source vers Artifact Registry. Toujours vrai pour Docuseal (image Docker Hub). |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un conteneur d'accompagnement (sidecar) Cloud SQL Auth Proxy pour les connexions PostgreSQL. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du socket Unix Cloud SQL Auth Proxy. (par ex., '/cloudsql') |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués à la ressource Service Kubernetes. |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
min_instance_count = 2          # HPA floor: a second pod starts
max_instance_count = 5          # HPA ceiling / cost cap
timeout_seconds    = 600        # Gateway backend timeout
container_resources = {
  cpu_limit    = "2000m"        # resizes the running pods
  memory_limit = "3Gi"
  cpu_request  = "1000m"
  mem_request  = "2Gi"          # mem_request — a misspelt key is silently dropped
}
```

**Ce que transmet ce wrapper.** L'objet `container_resources` complet (limites, requêtes et les champs de stockage éphémère) remplace le dimensionnement de la configuration de DocuSeal, et `timeout_seconds` ainsi que `enable_vertical_pod_autoscaling` sont transmis au socle.

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. Le HPA est mis à jour sur place et redimensionne le Deployment à 2 pods en une à deux minutes. La nouvelle taille remplace les pods, et avec la stratégie `Recreate`, le site est brièvement indisponible. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module. Cet enregistrement couvre le HPA ; il est antérieur à la méthode actuelle d'application des tailles de conteneurs.

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods, 2/2 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Attendu : le HPA indique `2/5` et deux pods s'exécutent. Les colonnes de ressources affichent la **nouvelle** taille : des requêtes de `1` CPU / `2Gi` et des limites de `2` CPU / `3Gi` ; Autopilot peut ajuster ces valeurs.

#### Pour aller plus loin {#explore-further-2}

- **Prouver la protection du plan :** définissez `enable_vertical_pod_autoscaling = true` alors que `min_instance_count = 2` est actif. La mise à jour échoue au stade du plan avec le message *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : l'application réussit, `kubectl get vpa -n "$NS"` indique `$SERVICE-vpa` et `kubectl get hpa -n "$NS"` affiche **No resources found**.
- **Une nouvelle taille remplace les pods.** Le module compare la taille demandée à celle en cours d'exécution et ne modifie la charge de travail qu'en cas de différence ; appliquer à nouveau la même taille ne change donc rien.
- **Deux pods, un partage.** Les deux pods montent le même partage NFS et la même base de données, et `session_affinity = "ClientIP"` garantit que les requêtes d'un signant sont traitées par le même pod.
- **Image précompilée :** `container_image_source = "prebuilt"` avec un `container_image` vide provoque un échec du plan — essayez-le pour voir le message. Pointer vers l'image standard `docuseal/docuseal` contourne le point d'entrée du wrapper qui génère `DATABASE_URL` à partir des variables `DB_*` de la plateforme, de sorte que l'image standard démarrerait sans URL de base de données. Conservez `custom`.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` ne sont pas modifiés sur un objet Service Kubernetes existant : l'apply est validé en vert, sans diff. Ils atteignent toutefois bien le modèle de pod.
- Sur Autopilot, vous payez pour les **requêtes**. Si vous laissez les requêtes indéfinies, elles deviennent égales aux limites.
- Le produit `max_instance_count` × le nombre de connexions à la base de données par pod doit rester inférieur à la limite `max_connections` de Cloud SQL.

#### Rétablir {#revert-2}

```hcl
min_instance_count = 1
max_instance_count = 5
timeout_seconds    = 300
container_resources = { cpu_limit = "2000m", memory_limit = "4Gi" }
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

Le HPA redimensionne l'application à un seul pod, à la taille par défaut.

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Transmettre des configurations et des secrets au pod en toute sécurité — valeurs en clair sous forme de variables d'environnement, secrets Secret Manager via la synchronisation GKE Secret Manager, et valeurs en clair ressemblant à des identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret dans Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement en clair · observer une valeur nommée comme un jeton se transformer en `secretKeyRef` · lire le calendrier de rotation.
**Durée :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques injectées dans le conteneur Docuseal. (par ex., &#123; NGINX_SERVER_NAME = "_" }) |
| `secret_environment_variables` | `{}` | Oui | Références Secret Manager injectées en tant que variables d'environnement. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… vers le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Oui | Calendrier de rotation des secrets. (par ex., '2592000s' pour 30 jours) |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création ou la mise à jour d'un secret. (par ex., 30) |

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (référencer un secret inexistant fait échouer le déploiement). Éinglez le réplica sur votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Puis dans **Update** :

```hcl
environment_variables = {
  LAB_GROUP     = "5"                       # plain config, visible in the pod spec
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/up"   # sentinel replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Mise à jour**. Le secret est ajouté au SecretSync, les Secrets Kubernetes sont mis à jour et le pod est redémarré (rolling update). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<a-b-c-d>.nip.io/up / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/up
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Un pod qui est `2/2 Running` constitue en soi une preuve ici : une variable `secretKeyRef` impossible à résoudre empêche un pod de démarrer.

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation entre Secret Manager et Kubernetes s'effectue environ toutes les **120 s**, de sorte qu'en 1 à 2 minutes environ, `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez d'utiliser un nom comportant un double tiret bas (`LAB__KEY`) et observez le rejet de la synchronisation.
- DocuSeal lit également ses propres paramètres depuis l'environnement ; `environment_variables` fusionne par-dessus les valeurs `RAILS_LOG_TO_STDOUT` et `WORKDIR` de la configuration. Ne surchargez pas `WORKDIR` — le partage NFS est monté sur `/data/docuseal`, et les documents écrits ailleurs restent sur le disque du pod.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échouera.
- `secret_rotation_period` ne fait l'objet d'aucune rotation — cela planifie uniquement des notifications.
- Les valeurs ayant subi une rotation atteignent le Secret Kubernetes en ~2 minutes mais n'atteignent le **pod** qu'au redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — Backend GKE et cluster (Groupe 6) {#lab-6--gke-backend--cluster-group-6}

> **Objectif :** isoler l'espace de noms (namespace) DocuSeal avec une NetworkPolicy et ajuster les délais d'arrêt et de déploiement, tout en maintenant le fonctionnement du chemin du répartiteur de charge (load balancer).

**Vous allez :** activer la segmentation réseau ; prouver que DocuSeal accède toujours à Cloud SQL et que le chemin Internet fonctionne toujours ; ajuster la période de grâce et le délai d'expiration du déploiement.
**Durée :** 25 min · **Coût :** aucun · **Prérequis / configuration externe :** Multi-Cluster Services nécessite une flotte enregistrée ; le service mesh nécessite Cloud Service Mesh — tous deux sont optionnels et ne sont pas requis pour ce lab.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Oui | Active les Multi-Cluster Services (MCS) pour l'application. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **Non** | Active l'injection du service mesh Istio pour l'espace de noms (namespace) de l'application. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de Service Kubernetes. |
| `workload_type` | `null` | **Non** | Type de charge de travail (workload) Kubernetes. (par exemple, 'Deployment' ou 'StatefulSet') |
| `termination_grace_period_seconds` | `60` | Oui | Secondes pendant lesquelles Kubernetes attend après l'envoi de SIGTERM avant de terminer de force le conteneur. (par exemple, 60) |
| `enable_network_segmentation` | `false` | **Non** | Crée des ressources NetworkPolicy Kubernetes pour restreindre le trafic entre les pods. |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE. Laissez vide pour une découverte automatique. |
| `namespace_name` | `""` | **Non** | Espace de noms (namespace) Kubernetes pour l'application. Laissez vide pour une génération automatique. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site ainsi que ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `session_affinity` | `"ClientIP"` | Oui | Mode d'affinité de session (session affinity) pour le Service Kubernetes. |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes pendant lesquelles Terraform attend que le déploiement Kubernetes se termine. (par exemple, 1800) |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de démarrer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 90      # let in-flight requests finish (default 60)
deployment_timeout               = 2400    # first boots and big images take time
session_affinity                 = "ClientIP"
service_type                     = "LoadBalancer"
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Crée une NetworkPolicy ; le modèle de pod change (période de grâce), donc DocuSeal redémarre — avec Recreate, une courte interruption. 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# The pod restarted under the policy. DocuSeal migrates its schema on boot, so a pod that
# reaches Ready again has reached Cloud SQL through the proxy; the LB path still works.
kubectl rollout status "$WL" -n "$NS" --timeout=600s
kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20         # connections, no errors
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/up"              # 200
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"                # 302
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 90
```

La politique autorise le trafic à l'intérieur de l'espace de noms (namespace), depuis les plages du répartiteur de charge (load-balancer) et de vérification de l'état de santé de Google, le DNS, l'IP privée de l'instance Cloud SQL, le serveur NFS et Redis.

#### Pour aller plus loin {#explore-further-4}

- Démarrez un pod jetable dans un autre espace de noms (namespace) et essayez d'atteindre directement DocuSeal — cela devrait expirer (timeout) : `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/up`.
- Lisez les règles de trafic sortant (egress) et notez que la règle Cloud SQL cible la véritable IP privée de l'instance.

#### Points de vigilance {#watch-out-for-4}

- `gke_cluster_name` et `namespace_name` ne sont pas modifiables en toute sécurité : les modifier relocalise l'application (et recrée la Gateway ainsi que son IP réservée). Si vous devez les fixer, fixez-les aux valeurs dérivées que vous voyez aujourd'hui (`$CLUSTER`, `$NS`).
- `deployment_strategy = "RollingUpdate"` exécute brièvement deux pods DocuSeal sur le même partage NFS et la même base de données lors d'une mise à jour ; les deux exécutent des migrations au démarrage. Le paramètre déduit `Recreate` évite précisément cela ; ne le remplacez que si vous acceptez le chevauchement. Vérifiez le résultat avec `kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}'`. La description de la variable indique qu'elle n'est pas référencée ; elle l'est — ce wrapper la transmet et le socle (foundation) l'applique.
- Activer `configure_service_mesh` sans la fonctionnalité de plateforme sous-jacente échoue lors de l'apply ou ne fait rien d'utile.

#### Rétablir {#revert-4}

`enable_network_segmentation = false`, `termination_grace_period_seconds = 60`, `deployment_timeout = 1800`.

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** donner à chaque réplica son propre disque de bloc persistant en faisant passer la charge de travail (workload) à un StatefulSet, et prouver que les données survit à un remplacement de pod.

**Vous allez :** convertir le Deployment en un StatefulSet avec un PVC disque dur (HDD) de 10 GiB · ajouter un Service sans tête (headless Service) · écrire un fichier marqueur, supprimer le pod et relire le marqueur à partir du pod de remplacement.
**Durée :** 35 min · **Coût :** un disque persistant standard de 10 GiB par réplica (conservé jusqu'à ce que vous le supprimiez) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **Non** | Active les modèles de PVC de blocs par pod dans la spécification du StatefulSet. DocuSeal stocke les documents importés sur le système de fichiers local (/data/docuseal) ; associez-les soit à NFS (enable_nfs=true, la valeur par défaut), soit à un PVC de blocs — définissez ceci sur true (sélectionne automatiquement StatefulSet) avec stateful_pvc_mount_path=/data/docuseal pour un déploiement avec PVC de blocs. Utilise par défaut la logique intégrée du module lorsqu'il est défini sur null. |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille de stockage pour chaque PVC du StatefulSet. (par exemple, '20Gi') |
| `stateful_pvc_mount_path` | `"/data/docuseal"` | **Non** | Chemin à l'intérieur du pod où le PVC de blocs par pod est monté. Pour DocuSeal, définissez-le sur son répertoire de données (/data/docuseal) si vous utilisez un PVC de blocs StatefulSet au lieu de NFS pour les documents importés. |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass pour les PVC du StatefulSet. (par exemple, 'standard-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un Service Kubernetes sans tête (headless) pour des entrées DNS stables. Utilise par défaut la logique intégrée du module lorsqu'il est défini sur null. |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre de création des pods dans le StatefulSet. Vaut par défaut 'OrderedReady' lorsqu'il est à null. |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet. Utilise par défaut la logique intégrée du module lorsqu'il est défini sur null. |
| `stateful_fs_group` | `0` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Définissez sur 0 pour laisser non défini. |

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
workload_type                  = "StatefulSet"   # explicit, though stateful_pvc_enabled implies it
stateful_pvc_enabled           = true
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/srv/appdata"  # NOT /mnt/nfs — one path, one volume
stateful_pvc_storage_class     = "rad-hdd-rwo"      # HDD: keeps SSD_TOTAL_GB quota free
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
stateful_fs_group              = 1000            # shown for the field; the wrapper image ends with USER root
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Le formulaire prévient : `workload_type` et `stateful_pvc_enabled` ne sont pas modifiables en toute sécurité. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une courte interruption. Environ 10 minutes. Ensuite :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 1000
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/appdata /data/docuseal   # a real block device + the NFS share

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/up"   # still serving
```

#### Pour aller plus loin {#explore-further-5}

- Essayez `stateful_pvc_mount_path = "/data/docuseal"` (sa valeur par défaut, qui équivaut au chemin NFS) alors que NFS est toujours activé : le plan échoue, en nommant les deux variables et le chemin partagé. Cela a été observé sur ce module dans l'enregistrement du 11/09/2026. Le module définit par défaut les deux sur le répertoire `WORKDIR` de DocuSeal exprès, afin que celui que vous utilisez contienne les documents.
- **Les documents sur le PVC au lieu de NFS** nécessiteraient `enable_nfs = false` et `stateful_pvc_mount_path = "/data/docuseal"`, et alors un seul réplica, car chaque pod StatefulSet obtient son propre disque. Non testé sur ce module.
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue ainsi que les compagnons de taille/chemin s'ils sont manquants.
- Augmentez `min_instance_count` à 2 : un deuxième pod `$SERVICE-1` ne démarre qu'après que `-0` est Ready (`OrderedReady`) et obtient son **propre** PVC `data-$SERVICE-1` — le stockage par pod n'est pas un stockage partagé (utilisez NFS, Lab 13, pour cela).

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` s'applique uniquement lors de la création sur un StatefulSet : le modifier ultérieurement apparaît en vert dans le plan (apply) et ne change rien.
- Modifier `stateful_pvc_storage_class` ultérieurement n'affecte que les nouveaux PVC ; les disques existants conservent leur classe sans différence dans le plan.
- La classe par défaut est basée sur SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ; passer à zéro **conserve** les PVC.
- Une mise à jour de StatefulSet échoue parfois avec l'erreur *"Missing Resource Identity After Update"* (un bug de fournisseur). Le changement a généralement été appliqué : lancez **Update** à nouveau sans modification ; l'opération se termine.
- Avec `/srv/appdata`, DocuSeal n'écrit rien sur le disque — ses documents vont toujours vers le partage NFS. Ce lab prouve le mécanisme, pas l'utilisation qu'en fait DocuSeal.

#### Rétablir {#revert-5}

```hcl
workload_type                  = null       # back to Deployment
stateful_pvc_enabled           = null
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/data/docuseal"
stateful_pvc_storage_class     = "standard-rwo"
stateful_headless_service      = null
stateful_pod_management_policy = null
stateful_update_strategy       = null
stateful_fs_group              = 0
```

Le StatefulSet est remplacé par un Deployment (`export WL="deploy/$SERVICE"`). **Les PVC ne sont pas supprimés avec le StatefulSet** — supprimez-les pour éviter de continuer à payer : `kubectl delete pvc -n "$NS" -l app="$APP"` (ou `kubectl delete pvc data-$SERVICE-0 -n "$NS"`).

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** Plafonner le total du CPU, de la mémoire et du nombre d'objets que l'espace de noms peut utiliser, dimensionné de manière à ce que les déploiements normaux tiennent toujours.

**Vous allez :** créer un ResourceQuota avec de la marge · lire l'utilisation en direct par rapport à celui-ci · voir le plan rejeter une valeur de mémoire en entier brut.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée un ResourceQuota Kubernetes dans l'espace de noms de l'application. |
| `quota_cpu_requests` | `""` | Oui | Total des requêtes de CPU autorisées sur l'ensemble des pods de l'espace de noms. |
| `quota_cpu_limits` | `""` | Oui | Total des limites de CPU autorisées sur l'ensemble des pods de l'espace de noms. |
| `quota_memory_requests` | `""` | Oui | Total des requêtes de mémoire autorisées sur l'ensemble des pods (doit utiliser un suffixe binaire, par exemple '4Gi'). |
| `quota_memory_limits` | `""` | Oui | Total des limites de mémoire autorisées sur l'ensemble des pods (doit utiliser un suffixe binaire, par exemple '8Gi'). |

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_resource_quota = true
quota_cpu_requests    = "4"       # >= 2x what the app + sidecar + jobs request,
quota_cpu_limits      = "8"       # so a surge pod or a Job can still be admitted
quota_memory_requests = "8Gi"     # binary suffix: "8Gi", never "8"
quota_memory_limits   = "16Gi"
```

`quota_max_pods`, `quota_max_services` et `quota_max_pvcs` constituent le groupe 0 dans ce module et ne sont pas
transmis, de sorte que le quota plafonne uniquement le CPU et la mémoire. Avec le pod par défaut de 2 vCPU / 4 Go plus le sidecar proxy, les valeurs ci-dessus laissent de la marge pour un déploiement Recreate et les jobs.

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update** (Mise à jour). Un objet ResourceQuota est créé ; les pods ne sont pas affectés. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.cpu, limits.memory
```

Attendu : `Used` montre le ou les pods en cours d'exécution — application plus sidecar proxy — bien en deçà de `Hard`.

#### Approfondir {#explore-further-6}

- Définir `quota_memory_requests = "8"` : le plan échoue sur la validation de la variable avant que quoi que ce soit ne change.
- Réduire le quota juste au-dessus de l'utilisation actuelle (par exemple, `quota_cpu_requests` égal à la valeur utilisée) et effectuer une mise à jour de version ou un `kubectl rollout restart "$WL" -n "$NS"`. Avec une stratégie RollingUpdate, le pod de surplus est refusé (`kubectl get events -n "$NS" | grep -i quota` indique `exceeded quota`) ; c'est pourquoi le lab dimensionne le quota à environ deux fois l'état stable.

#### Points de vigilance {#watch-out-for-6}

- Le quota compte **chaque** pod de l'espace de noms, y compris les Jobs d'initialisation, le CronJob de sauvegarde et les services supplémentaires (Lab 11). Dimensionnez pour le pic, pas pour l'état stable.
- Un quota qui correspond exactement à l'ensemble en cours d'exécution bloque les mises à jour progressives (rolling updates).

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Group 9) {#lab-9--reliability-group-9}

> **Objectif :** Permettre à l'application de continuer à servir pendant les perturbations volontaires telles que les mises à niveau des nœuds Autopilot, et répartir les réplicas entre domaines de défaillance.

**Vous allez :** exécuter deux réplicas avec un PDB qui autorise exactement une éviction · ajouter des contraintes de répartition topologique (topology spread constraints) et les observer sur la spec du pod · apprendre quelles valeurs de PDB bloquent indéfiniment les drains.
**Temps :** 20 min · **Coût :** un second pod · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Oui | Crée un PodDisruptionBudget Kubernetes pour limiter l'indisponibilité simultanée des pods. |
| `pdb_min_available` | `"1"` | Oui | Nombre minimal de pods disponibles lors de perturbations volontaires (par exemple, '1', '50%'). |
| `enable_topology_spread` | `false` | Oui | Ajoute des TopologySpreadConstraints pour répartir les pods de manière homogène entre les zones. |
| `topology_spread_strict` | `false` | Oui | Lorsque défini sur true, utilise 'DoNotSchedule' pour whenUnsatisfiable. |

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
min_instance_count           = 2      # Group 4: two replicas so one can be evicted
max_instance_count           = 5
enable_pod_disruption_budget = true
pdb_min_available            = "1"    # 1 of 2 must stay up -> 1 disruption allowed
enable_topology_spread       = true
topology_spread_strict       = false  # safe with few replicas/zones
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update** (Mise à jour). Le PDB est mis à jour, le modèle de pod intègre les contraintes de répartition (un déploiement progressif), et le HPA passe à 2. ~5 à 10 minutes. Sur un StatefulSet (si vous avez conservé le Lab 7), vous risquez de voir l'erreur du fournisseur "Missing Resource Identity" — réexécutez **Update**.

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

#### Approfondir {#explore-further-7}

- Définir `pdb_min_available = "50%"` avec `min_instance_count = 1` : `ALLOWED DISRUPTIONS` vaut `0` — 50 % d'un réplica est arrondi à l'entier supérieur, soit un, de sorte qu'un seul pod ne peut jamais être évincé volontairement.
- Définir `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant chaque réplica bloquerait définitivement les drains de nœuds.
- `topology_spread_strict = true` avec deux réplicas se planifie généralement encore sur Autopilot ; avec plus de réplicas que de zones, surveillez les événements `FailedScheduling`.

#### Points de vigilance {#watch-out-for-7}

- Un PDB dont le minimum est égal au nombre de réplicas bloque chaque drain et chaque mise à niveau GKE. Conservez une marge.
- `pdb_min_available = "1"` sur un seul réplica n'autorise aucune perturbation ; c'est pourquoi le module omet le PDB lorsque `max_instance_count` vaut 1.

#### Rétablir {#revert-7}

```hcl
min_instance_count     = 1
max_instance_count     = 5
pdb_min_available      = "1"
enable_topology_spread = false
```

---

### Lab 10 — Observabilité (Group 10) {#lab-10--observability-group-10}

> **Objectif :** Ajuster les sondes qui déterminent quand un pod est démarré, vivant et prêt, et ajouter une surveillance synthétique et basée sur des métriques.

**Vous allez :** configurer les deltas temporels des sondes et les observer sur le pod en direct · créer un test de disponibilité (uptime check) sur l'hôte par défaut `nip.io` · ajouter une politique d'alerte personnalisée.
**Temps :** 25 min · **Coût :** faible (exécutions des tests de disponibilité) · **Prérequis / configuration externe :** le composant `support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness). |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup). |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité (uptime check). |
| `alert_policies` | voir `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Kubernetes pour Docuseal. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Kubernetes pour Docuseal. |

**Quels paramètres de sonde sont actifs ici.** Le wrapper transmet `startup_probe` et `liveness_probe` à
la configuration de DocuSeal, et le socle lit les sondes à partir de là : `liveness_probe` pilote
la sonde de vivacité, la sonde de disponibilité (readiness) et le HealthCheckPolicy de la Gateway ; `startup_probe` pilote
la sonde de démarrage. `health_check_config` et `startup_probe_config` sont également transférés mais ne sont pas
lus, de sorte que leur modification ne change rien. Les deux sondes actives utilisent par défaut HTTP `/up` sur le port 3000 avec un délai initial de 60 secondes (la sonde de démarrage autorise 30 échecs espacés de 15 secondes).

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
startup_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/up"
  initial_delay_seconds = 30
  timeout_seconds       = 5
  period_seconds        = 10
  failure_threshold     = 30      # up to ~5.5 min: the first boot migrates the schema
}
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/up"   # must return a literal 200
  initial_delay_seconds = 20
  timeout_seconds       = 6
  period_seconds        = 20
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/"           # a real page, not the probe path
  check_interval = "60s"         # note the field name: check_interval
  timeout        = "10s"
}
alert_policies = [{
  name               = "lab-cpu-limit"
  metric_type        = "kubernetes.io/container/cpu/limit_utilization"   # a GAUGE metric
  comparison         = "COMPARISON_GT"
  threshold_value    = 0.85
  duration_seconds   = 300
  aggregation_period = "60s"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-8}

**Update** (Mise à jour). Le modèle de pod change (déploiement progressif), un test de disponibilité et une politique d'alerte sont créés. ~5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: initialDelaySeconds 20, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
# startup:            initialDelaySeconds 30, timeoutSeconds 5, periodSeconds 10, failureThreshold 30

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** (Surveillance → Tests de disponibilité) indique que le test réussit depuis plusieurs régions.

#### Approfondir {#explore-further-8}

- Définir `uptime_check_config.path` sur `/up` : cela fonctionne, mais prouve moins de choses que ce que les utilisateurs de la page chargent. Avec `/`, le test suit la redirection 302 de DocuSeal vers la page de connexion.
- Modifier `health_check_config.path` au lieu de `liveness_probe` et relire la spec du pod : rien ne change, c'est ainsi que l'on reconnaît un paramètre inerte.
- Provoquer intentionnellement une panne de la sonde de vivacité (`path = "/nope"`) : l'application renvoie 404, kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds`, et `kubectl get pods` montre que les redémarrages augmentent. Rétablissez rapidement.

#### Points de vigilance {#watch-out-for-8}

- Un test de disponibilité (uptime check) n'est créé que lorsque l'end point dispose d'un hôte public stable : un service LoadBalancer avec `reserve_static_ip = true` (testé comme `<ip>.nip.io` en HTTP), un domaine personnalisé, ou la Gateway avec `enable_custom_domain = true`. Sur une IP éphémère ou un service ClusterIP, le test est silencieusement ignoré.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- Un chemin de sonde qui renvoie 3xx ou 204 satisfait kubelet mais fait échouer la vérification de santé de la Gateway (qui nécessite un 200 littéral) une fois que vous arrivez au Lab 19.

#### Rétablir {#revert-8}

```hcl
startup_probe        = { enabled = true, type = "HTTP", path = "/up", initial_delay_seconds = 60, timeout_seconds = 10, period_seconds = 15, failure_threshold = 30 }
liveness_probe       = { enabled = true, type = "HTTP", path = "/up", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }
uptime_check_config  = { enabled = false, path = "/" }
alert_policies       = []
```

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs de configuration ponctuels dans un ordre contrôlé, un CronJob planifié et un service connexe que l'application atteint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs à côté de ceux du module · ajouter un CronJob et l'exécuter à la demande · ajouter un service connexe `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Kubernetes à exécuter avant le démarrage de l'application. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND le job (wait_for_completion), et sa valeur par défaut est ici false. Par conséquent, un job dépendant est créé dès que l'objet Job de son prédécesseur existe, plutôt qu'après la réussite de ce dernier — les deux pods s'exécutent alors en même temps. Mesuré : un job de base avec une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les init jobs s'y terminent avant la création du Service. |
| `cron_jobs` | `[]` | Oui | Tâches de cluster planifiées. |
| `additional_services` | `[]` | **Non** | Services GKE sidecar ou auxiliaires déployés aux côtés de Docuseal. La suppression d'une entrée dotée d'un persistent_volume entraîne la suppression de ce disque et de ses données. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
initialization_jobs = [
  {
    name             = "lab-base"
    image            = "curlimages/curl:8.11.1"
    command          = ["sh", "-c"]
    args             = ["echo base start; sleep 45; echo base done"]
    execute_on_apply = true           # Terraform WAITS for it -> dependents start after it COMPLETES
    needs_db         = false          # no Cloud SQL proxy / DB env needed
    needs_secrets    = false
  },
  {
    name            = "lab-dependent"
    image           = "curlimages/curl:8.11.1"
    command         = ["sh", "-c"]
    args            = ["echo dependent start"]
    depends_on_jobs = ["lab-base"]
    needs_db        = false
    needs_secrets   = false
  }
]
cron_jobs = [{
  name     = "lab-cron"
  schedule = "0 3 * * *"              # daily 03:00 UTC
  image    = "curlimages/curl:8.11.1"
  command  = ["sh", "-c"]
  args     = ["echo gke cron ran"]
}]
additional_services = [{
  name  = "nginx"                     # -> Service <SERVICE>-nginx, env NGINX_URL
  image = "nginx:alpine"
  port  = 80
}]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

**Mise à jour**. Nouveaux jobs, un CronJob, un Deployment + Service pour `nginx` et un déploiement progressif de l'application (qui intègre `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
# <SERVICE>-lab-dependent START is after <SERVICE>-lab-base DONE
kubectl logs -n "$NS" job/"$SERVICE"-lab-base --all-containers

kubectl get cronjob "$SERVICE-lab-cron" -n "$NS"                         # SCHEDULE 0 3 * * *
kubectl create job lab-cron-manual --from=cronjob/"$SERVICE"-lab-cron -n "$NS"
kubectl wait --for=condition=complete job/lab-cron-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-cron-manual                                # gke cron ran

kubectl get deploy,svc -n "$NS" | grep nginx                             # <SERVICE>-nginx
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $NGINX_URL'         # http://<SERVICE>-nginx:80
kubectl exec -n "$NS" "$WL" -c "$APP" -- ruby -rnet/http -e \
  'r = Net::HTTP.get_response(URI(ENV["NGINX_URL"])); puts r.code, r.body[0, 60]'
# 200 <!DOCTYPE html>...
```

#### Pour aller plus loin {#explore-further-9}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` fait en sorte que Terraform attende leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → chaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Vos jobs sont ajoutés à ceux du module, `db-init` et `docuseal-prepare`. Ne réutilisez pas ces noms : un job portant le même nom remplace celui du module.
- Les jobs ne sont recréés que lorsque leur définition ou le script monté change ; un apply sans modification laisse les jobs terminés tranquilles.
- Les pods connexes comptent pour un ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []           # the module's own jobs stay
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** Activer Binary Authorization pour cette application, voir ce que cela fait et ne fait pas, et comprendre la configuration du pipeline Cloud Build déclenché par GitHub et du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre du cluster ainsi que la stratégie du projet · constater que la stratégie par défaut ne bloque rien · parcourir les paramètres CI/CD et Cloud Deploy.
**Durée :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un token d'accès personnel GitHub (`repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur Cloud Build pour le déploiement automatique depuis GitHub. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub. |
| `github_token` | `""` | Oui | Token d'accès personnel GitHub pour l'authentification Cloud Build. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée du déclencheur — branches, fichiers, etc. |
| `enable_cloud_deploy` | `false` | **Non** | Fasse basculer la CI/CD vers un pipeline Cloud Deploy géré. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Étapes du pipeline de promotion Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la stratégie par défaut (ALWAYS_ALLOW) laisse s'exécuter toutes les images. Les images ne sont refusées que lorsque le cluster les examine et que la stratégie du projet exige des attestations. Les deux sont définis dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour** (le formulaire prévient : non update-safe). Attendez-vous à ce que l'attestateur, la note et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La stratégie du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la stratégie par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la stratégie du projet exige des attestations **et** que le cluster vérifie les images. Les deux sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et s'appliquent ensuite à chaque pod du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un token, vous définiriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, pushez un commit et observez **Cloud Build → History** (Historique) compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par étape ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-10}

- Une stratégie qui exige des attestations (`REQUIRE_ATTESTATION`, définie dans `Services_GCP`) refuse toute image qui n'a pas été signée par chaque attestateur de la stratégie, retours arrière compris. `Services_GCP` possède son propre attestateur, l'image de cette application est donc refusée tant que celui-ci ne l'a pas signée également. Ne testez ceci que dans un projet jetable et consultez `kubectl get events -n "$NS"` pour les refus liés à `image policy webhook`.

#### Points de vigilance {#watch-out-for-10}

- La stratégie Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte l'ensemble des charges de travail de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD est refusé au moment du plan — les versions (releases) proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms propres à chaque étape.

#### Rétablir {#revert-10}

```hcl
enable_binary_authorization = false
```

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Monter le partage NFS mutualisé où l'application écrit, prouver que les fichiers survèsent au remplacement d'un réplica, et comprendre que la VM NFS fournit également Redis.

**Vous allez :** déplacer le point de montage vers un nouveau chemin et nom de volume · écrire, redémarrer, lire · comparer `NFS_SERVER_IP` et `REDIS_HOST` · définir l'échéance du job.
**Temps :** 20 min · **Coût :** nul (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_nfs` | `true` | **Non** | Provisionne un dossier réseau partagé (NFS) pour le stockage des pièces jointes de Docuseal. |
| `nfs_mount_path` | `"/data/docuseal"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté pour les documents et pièces jointes importés dans DocuSeal. Doit être égal au WORKDIR de DocuSeal (/data/docuseal). |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante. Laissez vide pour la découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline) (par exemple, 'app-nfs'). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs      = true
nfs_mount_path  = "/data/docuseal"   # keep: DocuSeal's WORKDIR
nfs_volume_name = "lab-nfs-vol"
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Update**. Le modèle de réplica change et le réplica est recréé (stratégie Recreate). Environ 5 minutes.

**Ne déplacez pas `nfs_mount_path`** sur DocuSeal : la configuration définit `WORKDIR=/data/docuseal` et
le point d'entrée le maintient, de sorte qu'un montage différent fournit un partage sain et vide tandis que les nouveaux documents atterrissent
sur le disque du réplica et disparaissent au redémarrage. `nfs_instance_name` (également dans ce groupe) choisit
le serveur NFS ; laissez-le vide sur un socle `Services_GCP`.
`job_active_deadline_seconds` est le groupe 0 ici et n'est pas transmis.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /data/docuseal   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /data/docuseal     # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /data/docuseal/lab13-marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /data/docuseal/lab13-marker.txt   # lab13-marker

# The NFS server VM (Redis is off in this module, so the share is the only thing it provides here)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP'
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

#### Pour aller plus loin {#explore-further-11}

- Le véritable test est celui de DocuSeal : téléchargez un PDF en tant que modèle, effectuez le redémarrage ci-dessus et rouvrez le modèle. Aucun téléchargement n'a été effectué lors des exécutions de test réutilisées.
- Avec `enable_nfs = false`, la stratégie inférée devient `RollingUpdate` — mais les documents résident alors sur le disque de chaque réplica et sont perdus au redémarrage. Utilisez plutôt le PVC du Lab 7 si vous souhaitez abandonner NFS.

#### Points de vigilance {#watch-out-for-11}

- Montez le partage là où l'application **écrit réellement**. Un montage au mauvais chemin vous donne un partage sain et vide tandis que les données restent sur le disque éphémère du réplica — seule une séquence écriture-redémarrage-lecture le prouve.
- Les stockages à base de verrous (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; utilisez un disque par réplica (Lab 7) pour ceux-ci.

#### Rétablir {#revert-11}

```hcl
nfs_volume_name = "nfs-data-volume"
```

Le fichier marqueur reste sur le partage parmi les fichiers de DocuSeal ; supprimez-le avec `kubectl exec … rm /data/docuseal/lab13-marker.txt`, ou laissez-le — DocuSeal l'ignore.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** Provisionner un bucket d'application, le monter dans le réplica avec le pilote CSI GCS Fuse, y écrire depuis le réplica et le chiffrer avec une clé gérée par le client.

**Vous allez :** créer un bucket `assets` avec versionnement · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le réplica et le retrouver dans le bucket · activer CMEK sur les buckets.
**Temps :** 30 min · **Coût :** faible (stockage de bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Indique si le module provisionne des buckets GCS. |
| `storage_buckets` | voir `variables.tf` | **Non** | Configurations des buckets Cloud Storage. |
| `gcs_volumes` | `[]` | **Non** | Volumes GCS Fuse montés via CSI dans le conteneur. |
| `manage_storage_kms_iam` | `false` | **Non** | Si vrai, active le chiffrement CMEK sur les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si vrai, active le chiffrement CMEK sur le dépôt Artifact Registry. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry (par exemple, 7). |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement sur socle, Services_GCP fournit un dépôt Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet ici — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur de 30 jours de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images peuvent être supprimées d'Artifact Registry (par exemple, 30).  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement sur socle, Services_GCP fournit un dépôt Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet ici — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur de 30 jours de Services_GCP. |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },            # the default bucket: restate it, or it is deleted
  {
    name_suffix        = "assets"      # -> gs://gcs-<SERVICE>-assets
    versioning_enabled = true
  }
]
gcs_volumes = [{
  name       = "assets"                # matches name_suffix, so bucket_name is derived
  mount_path = "/srv/gcs"
  readonly   = false
  # mount_options REPLACES the defaults, so restate them. DocuSeal runs as root
  # (the wrapper image ends with USER root), so no uid/gid options are needed.
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Update** (attention : `storage_buckets` et `manage_storage_kms_iam` ne sont pas update-safe). Un bucket et éventuellement une clé KMS sont créés, et le réplica est recréé avec le conteneur auxiliaire (sidecar) Fuse. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket**, et ne pas simplement réussir dans le conteneur — la dernière commande le prouve.

#### Pour aller plus loin {#explore-further-12}

- Sur une image sans privilèges root (non-root), le pilote GKE Fuse ne configure pas par défaut un propriétaire inscriptible ; vous ajouteriez `uid=<n>`, `gid=<n>`, `file-mode=0664`, `dir-mode=0775`, en récupérant l'UID du processus qui écrit. DocuSeal s'exécute ici en tant que root, l'écriture réussit donc sans ces paramètres.
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le réplica après l'expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) et la configuration `gcs-$SERVICE-storage` de DocuSeal existent indépendamment de `storage_buckets`. DocuSeal n'utilise ni l'un ni l'autre pour les documents (ils vont dans `WORKDIR` sur NFS).

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` n'est **pas** update-safe et `force_destroy` a pour valeur par défaut `true` : supprimer une entrée supprime le bucket **avec son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient en rien un socle Services_GCP, dont le registre partagé possède sa propre politique.
- Le chemin de montage GCS ne doit pas être égal au chemin de montage du PVC (vérification au moment de la planification).

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = [{ name_suffix = "data" }]   # back to the default; DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** pointer l'application vers un serveur Redis et comprendre exactement quelles variables le module injecte, avec et sans mot de passe.

**Vous allez :** modifier le port Redis · configurer `redis_auth` et observer la disparition de `REDIS_URL` et l'apparition de `REDIS_AUTH` en tant que secret.
**Temps :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun. La configuration de DocuSeal ne lit aucune variable `REDIS_*` (le commentaire du module indique qu'il s'exécute sans Redis), ce lab se contente donc d'inspecter la configuration injectée. Activer Redis ne change rien au comportement de DocuSeal.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | Oui | Active Redis/Memorystore. DocuSeal ne requiert pas Redis (il stocke son état dans PostgreSQL), laissez donc sur false. |
| `redis_host` | `""` | Oui | Nom d'hôte ou IP du serveur Redis. Laissez vide pour utiliser l'IP du serveur NFS. |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis (ex. : « 6379 »). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si non requis. La définition d'une valeur MODIFIE également ce que le socle injecte : tant qu'il est vide, le socle injecte REDIS_URL (redis://hote:port) ; dès qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true
redis_port   = "6380"                      # visible change in the pod env
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Update**. Le Secret explicit-secrets est mis à jour et le pod redémarre. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

Dans la configuration de référence, Redis est désactivé et aucune variable `REDIS_*` n'est présente. Avec `enable_redis = true` et sans `redis_host`, `REDIS_HOST` correspond à l'IP du serveur NFS (le plan refuse Redis sans NFS ou sans hôte). *Non testé sur ce module.*

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = false` : toutes les variables `REDIS_*` disparaissent. C'est le réglage approprié pour DocuSeal.
- Pointez `redis_host` vers l'IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`) pour utiliser un Redis géré.

#### Points de vigilance {#watch-out-for-13}

- Une application qui lit `REDIS_URL` doit le construire elle-même une fois que `redis_auth` est défini, car le module cesse de composer une URL plutôt que d'y intégrer le mot de passe.
- Pointer `redis_host` vers une adresse inexistante se déploie sans erreur et l'échec ne se manifeste qu'au sein de l'application. Si la segmentation réseau (Lab 6) est activée, la NetworkPolicy autorise l'accès sortant (egress) vers l'hôte Redis configuré.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
redis_port   = "6379"
redis_auth   = ""
```

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** étendre la base de données PostgreSQL de DocuSeal avec une extension, exposer sa connexion sous des noms de variables d'environnement supplémentaires, et effectuer une rotation de son mot de passe sans perturber DocuSeal.

**Vous allez :** installer `pg_trgm` ; ajouter des alias `DOCUSEAL_DB_*` ; activer la rotation automatique et exécuter un cycle complet de rotation.
**Temps :** 40 min · **Coût :** modeste (un job Cloud Run et un déclencheur Eventarc pour la rotation) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL. DocuSeal requiert PostgreSQL 15+ (ex. : « POSTGRES_15 »). |
| `application_database_name` | `"docuseal"` | Oui | Nom de la base de données PostgreSQL pour DocuSeal (ex. : « docuseal »). REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles déduisent le nom réel de la base de données uniquement à partir du NOM DU SERVICE (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservée par compatibilité et INERTE : la modifier ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"docuseal"` | Oui | Utilisateur PostgreSQL pour DocuSeal (ex. : « docuseal »). REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles déduisent l'utilisateur réel uniquement à partir du NOM DU SERVICE (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé par compatibilité et INERT : le modifier ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Plage valide : 16 à 64 (ex. : 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Le mot de passe est régénéré dans Terraform et une nouvelle version est écrite dans Secret Manager alors que la base de données détient toujours l'ancienne, et l'ancienne version est détruite, ce qui rend tout retour arrière impossible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce comportement est DIFFÉRENT de celui d'enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_postgres_extensions` | `false` | Oui | Active l'installation d'extensions PostgreSQL après le provisionnement. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer. |
| `enable_mysql_plugins` | `false` | Oui | Active les plugins MySQL. Non utilisé par DocuSeal (PostgreSQL uniquement). |
| `mysql_plugins` | `[]` | Oui | Plugins MySQL. Non utilisé par DocuSeal. |
| `enable_auto_password_rotation` | `false` | Oui | Active la rotation automatique du mot de passe de l'utilisateur de la base de données. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après la rotation du mot de passe avant de redémarrer les pods GKE (ex. : 90). |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le mot de passe de la base de données. |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'utilisateur de la base de données. |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le port de la base de données. |

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_postgres_extensions     = true
postgres_extensions            = ["pg_trgm"]   # DocuSeal does not need it; it shows the mechanism
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
db_host_env_var_name           = "DOCUSEAL_DB_HOST_ALIAS"
db_port_env_var_name           = "DOCUSEAL_DB_PORT_ALIAS"
db_user_env_var_name           = "DOCUSEAL_DB_USER_ALIAS"
db_password_env_var_name       = "DOCUSEAL_DB_PASSWORD_ALIAS"
db_name_env_var_name           = "DOCUSEAL_DB_NAME_ALIAS"
```

Laissez `database_type` sur `POSTGRES_15` ; DocuSeal nécessite PostgreSQL.

#### Étape 2 — Appliquer {#step-2--apply-14}

Crée le job d'extensions, le job de rotation `<service>-pw-rotator`, le déclencheur Eventarc `<service>-pw-rot-trigger`, et redémarre DocuSeal avec les variables d'environnement d'alias (Recreate : une brève interruption).
8 à 15 minutes. DocuSeal lui-même ne lit pas ces alias — son point d'entrée utilise les noms standard `DB_*` — ils ne concernent donc que tout autre élément s'exécutant dans le pod.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `Odoo_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Extensions: read the extensions job's own log (the DocuSeal image is not known to ship psql)
kubectl logs -n "$NS" job/"$SERVICE"-db-extensions --all-containers | tail -20
# Aliases equal the standard variables
kubectl exec -n "$NS" deploy/"$SERVICE" -c "$APP" -- sh -c 'echo "$DB_HOST=$DOCUSEAL_DB_HOST_ALIAS $DB_NAME=$DOCUSEAL_DB_NAME_ALIAS $DB_USER=$DOCUSEAL_DB_USER_ALIAS"'
# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

Exécutez à présent un cycle complet de rotation :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version, the old one DISABLED

# The Kubernetes Secret follows within ~2 minutes; compare fingerprints, not values
sleep 150
for s in $(kubectl get secret -n "$NS" -o name); do
  kubectl get "$s" -n "$NS" -o jsonpath='{.data.DB_PASSWORD}' 2>/dev/null | base64 -d | sha256sum | sed "s|-|$s|"; done | grep -v e3b0c442
gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT" | sha256sum

# Restart DocuSeal so it reads the new password, then check it reconnects
kubectl rollout restart deploy/"$SERVICE" -n "$NS" && kubectl rollout status deploy/"$SERVICE" -n "$NS" --timeout=900s
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/up"                          # 200
```

Le point d'entrée de DocuSeal assemble `DATABASE_URL` à partir de `DB_PASSWORD` à chaque démarrage ; par conséquent, après le redémarrage, DocuSeal se connecte avec le mot de passe mis à jour. `/up` ne constitue pas une preuve suffisante en soi : connectez-vous et ouvrez un modèle (template), ce qui sollicite la base de données. Une rotation de mot de passe sur ce module a été enregistrée comme réussie le 12-08-2026.

#### Pour aller plus loin {#explore-further-14}

- Observez la ligne de journal de redémarrage `[cloud-entrypoint] DATABASE_URL: loopback proxy TCP (127.0.0.1:5432)` avec `kubectl logs -n "$NS" deploy/"$SERVICE" -c "$APP" | head -40`.
- Essayez `postgres_extensions = ["not_a_real_ext"]` et lisez le journal du job d'extensions pour observer un échec clairement signalé.

#### Points de vigilance {#watch-out-for-14}

- **Redémarrage après une rotation.** Le pod en cours d'exécution conserve le mot de passe avec lequel il a démarré ; une fois l'ancien mot de passe désactivé, les nouvelles connexions à la base de données depuis ce pod peuvent échouer jusqu'à son redémarrage.
- **Ne modifiez pas `database_password_length` sur un déploiement en cours d'exécution.** Cela écrit un nouveau mot de passe dans Secret Manager alors que la base de données conserve l'ancien, et l'ancienne version du secret est détruite — les connexions à la base de données échouent jusqu'à ce que le job de configuration de la base de données soit réexécuté. La rotation (décrite ci-dessus) est la méthode prise en charge pour modifier le mot de passe.
- `application_database_name` / `application_database_user` ne changent rien ; la base de données et l'utilisateur sont toujours nommés d'après le service (`printenv DB_NAME` indique le nom réel).
- `database_type = "NONE"` nécessiterait également `enable_cloudsql_volume = false` (une règle de planification), et DocuSeal ne peut pas fonctionner sans PostgreSQL.
- Conservez `enable_cloudsql_volume = true` ici. Le point d'entrée attend le proxy sur `127.0.0.1` ; si le sidecar est désactivé, il bascule sur sa branche d'IP privée avec `sslmode=require`, configuration avec laquelle ce module GKE n'a pas été testé.

#### Rétablir {#revert-14}

`enable_postgres_extensions = false`, `postgres_extensions = []` (les extensions installées restent dans la base de données — sans conséquence), `enable_auto_password_rotation = false` (le job et le déclencheur sont supprimés ; le mot de passe actuel reste valide), les cinq variables `db_*_env_var_name` remises à `""`.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** planifier l'export de la base de données, effectuer une sauvegarde à la demande et restaurer un fichier de sauvegarde dans la base de données.

**Vous allez :** modifier le planning du CronJob de sauvegarde et la rétention · lancer un export immédiat et retrouver le fichier dans le bucket de sauvegarde · comprendre les prérequis d'une restauration.
**Durée :** 25 min · **Coût :** faible (stockage du bucket de sauvegarde) · **Prérequis / configuration externe :** aucun. DocuSeal ne fournit pas de dump d'exemple ; pour restaurer, vous devez d'abord importer le vôtre vers `gs://gcs-<SERVICE>-backups/`.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Planning Cron pour les sauvegardes automatisées de la base de données. (ex. : '0 2 * * *') |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde. (ex. : 7) |
| `enable_backup_import` | `false` | **Non** | Déclenche un job d'import unique de la base de données lors du déploiement. |
| `backup_source` | `"gcs"` | Oui | Laisser sur `gcs` : sur GKE, l'import lit uniquement le bucket de sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde. |
| `backup_uri` | `""` | **Non** | Non utilisé. L'import lit `backup_file`, un nom de fichier présent dans le bucket de sauvegardes. |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

Une restauration lit `backup_file`, un nom de fichier présent dans le bucket de sauvegardes.

#### Étape 2 — Appliquer {#step-2--apply-15}

**Update**. Le planning du CronJob et le paramètre de rétention du job de sauvegarde sont mis à jour. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Vérifié sur `App_GKE`*, qui fait appel au même code du module socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"            # a new timestamped export
```

Le CronJob d'export exécute son proxy de base de données en tant que conteneur ordinaire. Si `kubectl wait` expire alors que le fichier d'export se trouve déjà dans le bucket, consultez le pod du Job : le conteneur `cloud-sql-proxy` qui tourne encore en est la cause, et non un échec de l'export.

#### Étape 4 — Une restauration, si vous en avez besoin {#step-4--a-restore-if-you-need-one}

Une sauvegarde ne s'applique qu'à une base de données **vide** ; sur un site contenant déjà des données, l'import s'arrête et ne modifie rien. Par conséquent, effectuez un deuxième déploiement avec un autre `application_name` et `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom de fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis configurez `enable_backup_import = false`. Le dump contient les modèles, les soumissions et les paramètres de DocuSeal ; les fichiers de documents se trouvent sur le partage NFS et n'y figurent pas.

#### Aller plus loin {#explore-further-15}

- Téléchargez l'export que vous venez de créer (`gcloud storage cp gs://gcs-$SERVICE-backups/<file> .`) et examinez son contenu : c'est le dump que vous mettriez en œuvre avec `backup_file = "<file>"`.
- Essayez `enable_backup_import = true` avec `backup_file = ""` : le plan échoue.

#### Points de vigilance {#watch-out-for-15}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"* (« comporte déjà des tables, la sauvegarde n'a donc pas été restaurée »), et la mise à jour échoue. Définissez `enable_backup_import = false` et relancez la mise à jour.
- `backup_file` est un nom de fichier, pas un URI `gs://`.
- Supprimez votre Job manuel par la suite : `kubectl delete job lab-export-now -n "$NS"`.

#### Rétablir {#revert-15}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** exécuter vos propres scripts SQL, dans un ordre garanti, sur la base de données de l'application pendant le déploiement.

**Vous allez :** préparer deux scripts dont l'ordre d'exécution importe · les exécuter en tant qu'utilisateur de l'application · lire les logs du Job prouvant le bon ordre.
**Durée :** 20 min · **Coût :** négligeable · **Prérequis / configuration externe :** un bucket GCS que vous créez (étape 1). Le module accorde au compte de service de la charge de travail un accès en lecture à ce bucket.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés provenant d'un bucket GCS. |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL personnalisés. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin pour les scripts SQL dans le bucket GCS. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur root de la base de données. |

#### Étape 1 — Configurer {#step-1--configure-16}

Préparez deux scripts dans lesquels `02` échoue s'il s'exécute avant `01` :

```bash
export SQL_BUCKET="<your-bucket>"            # globally unique, e.g. $PROJECT-lab-sql
gcloud storage buckets create "gs://$SQL_BUCKET" --project="$PROJECT" --location="$REGION" --uniform-bucket-level-access
printf 'CREATE TABLE IF NOT EXISTS lab_order_check (id int);\n' > 01-create.sql
printf 'INSERT INTO lab_order_check VALUES (1);\n' > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://$SQL_BUCKET/sql/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "<your-bucket>"   # the bucket you just created
custom_sql_scripts_path     = "sql"             # every .sql under sql/ runs, sorted by name
custom_sql_scripts_use_root = false             # run as the app's own DB user
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Update** (avertissement sur `enable_custom_sql_scripts`). Une attribution IAM sur le bucket et le Job de scripts sont créés. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-16}

*Vérifié sur `App_GKE`*, qui fait appel au même code du module socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

#### Aller plus loin {#explore-further-16}

- Ajoutez `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) et modifiez un script quelconque de sorte que le Job soit recréé ; le compteur augmente à chaque exécution, car `02` n'est pas idempotent. Concevez de vrais scripts pour qu'ils puissent être exécutés plusieurs fois sans risque.
- L'utilisation de `custom_sql_scripts_use_root = true` et d'un script `CREATE EXTENSION IF NOT EXISTS pg_trgm;` montre dans quels cas le compte root est nécessaire.

#### Points de vigilance {#watch-out-for-16}

- Les scripts s'exécutent dans l'ordre alphabétique des **noms de fichiers** ; préfixez-les par `01-`, `02-`…
- Les scripts doivent exister avant la mise à jour ; si un préfixe est absent, le Job ne trouve rien.

#### Rétablir {#revert-16}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le bucket préparé (la tâche 6 le mentionne également) : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** diffuser l'application en HTTPS via l'équilibreur de charge mondial de l'API Gateway — avec un certificat `nip.io` zéro configuration ou votre propre domaine —, et contrôler son IP statique.

**Vous allez :** activer la Gateway avec `enable_custom_domain = true` et sans domaine · observer le certificat géré devenir ACTIVE et naviguer sur `https://<a-b-c-d>.nip.io` · voir la sonde de santé de la Gateway refléter votre sonde de vivacité · comprendre l'effet d'un renommage de l'IP statique.
**Durée :** 40 min (l'émission du certificat représente la majeure partie du temps) · **Coût :** un Application Load Balancer externe global et une IP statique globale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Balises réseau appliquées aux nœuds et pods GKE. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine lui-même les balises de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Provisionne un Ingress Kubernetes pour le routage de domaines personnalisés. |
| `application_domains` | `[]` | **Non** | Noms de domaine personnalisés pour l'Ingress. |
| `reserve_static_ip` | `true` | Oui | Provisionne une adresse IP externe statique globale pour l'équilibreur de charge. |
| `static_ip_name` | `""` | **Non** | Nom de l'adresse IP statique. Laissez vide pour une génération automatique. |

#### Étape 1 — Configurer {#step-1--configure-17}

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

Il s'agit des valeurs par défaut de DocuSeal, de sorte qu'il n'y a rien à appliquer lors d'un déploiement de base. Pour utiliser votre propre domaine, définissez `application_domains = ["sign.example.com"]` et, après l'apply, créez un enregistrement `A` pointant vers l'IP de la Gateway. Sur un nouveau site, le job `docuseal-prepare` enregistre l'adresse du site dans les paramètres de DocuSeal ; après l'ajout d'un domaine, vérifiez l'URL de l'application à cet endroit.

#### Étape 2 — Appliquer {#step-2--apply-17}

**Update** (avertissement : `enable_custom_domain` n'est pas update-safe). Attendez-vous à la création d'une IP globale `$SERVICE-gateway-ip`, d'une Gateway `$PREFIX-gateway`, d'une ressource HTTPRoute `$PREFIX-route`, de `HealthCheckPolicy`, de `GCPBackendPolicy` et d'objets Certificate Manager `$SERVICE-cert-nipio` / `$SERVICE-cert-map`. L'adresse `$SERVICE-lb-ip` régionale est **libérée** (la Gateway gère désormais l'adresse stable). Environ 10 minutes, puis jusqu'à une heure pour le certificat.

#### Étape 3 — Vérifier {#step-3--verify-17}

*Vérifié sur `App_GKE`*, qui fait appel au même code du module socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors liveness_probe
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /up

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/up"   # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"     # 302
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL $DOMAIN'   # https://<a-b-c-d>.nip.io <a-b-c-d>.nip.io
```

Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le trafic TLS pendant 5 à 15 minutes après avoir indiqué `PROGRAMMED`, et le certificat prend généralement 10 à 60 minutes. Ne cherchez pas à diagnostiquer le module pendant cette période.

#### Aller plus loin {#explore-further-17}

- **Confirmer l'absence de seconde porte d'entrée.** `kubectl get svc "$SERVICE" -n "$NS"` affiche désormais `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé sous la forme `ClusterIP`, de sorte qu'aucun trafic ne parvient directement aux pods en contournant IAP ou Cloud Armor. L'ancienne IP L4 est libérée lorsque vous activez la Gateway, et une nouvelle lui est attribuée si vous la désactivez à nouveau. `NodePort` n'est pas converti et ses ports de nœud ne se trouvent pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- La Gateway étant active, ajoutez `uptime_check_config = { enabled = true, path = "/" }` (lab 10) : la vérification sonde désormais `https://<a-b-c-d>.nip.io`.
- **Renommage de l'IP statique (non update-safe) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway (nouvelle IP, nouvel hôte `nip.io`, nouveau certificat). Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.

#### Points de vigilance {#watch-out-for-17}

- L'activation ou la désactivation de la Gateway modifie l'adresse publique : lorsqu'elle est activée, l'IP de l'équilibreur de charge régional est libérée ; lorsqu'elle est désactivée, une nouvelle IP régionale est réservée. Mettez à jour vos enregistrements DNS et vos favoris en conséquence.
- Utilisez la forme **avec tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec des points résout également l'adresse, mais n'a pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste à l'état `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-17}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
```

Il s'agit de la configuration par défaut du module, la Gateway reste donc en place. Définir `enable_custom_domain = false` à la place supprimerait la Gateway, le certificat et l'IP globale, et exposerait DocuSeal sur une adresse L4 régionale en HTTP non sécurisé. Supprimez tout enregistrement DNS que vous auriez créé.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes désignés, avant qu'un utilisateur n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la Gateway · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée aboutir.
**Durée :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (uniquement via la console — la création programmatique est obsolète) ; la passerelle active (la `enable_custom_domain = true` du lab 19 ou la `enable_cloud_armor = true` du lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les contrôles au moment du plan (plan-time guards) de l'étape 2 s'activent sans elle.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Modifiable sans recréer | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Active l'Identity-Aware Proxy pour l'authentification d'identité Google. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs autorisés à accéder via IAP. (ex. : ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés à accéder via IAP. |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth 2.0 pour le service backend IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_oauth_client_secret` | `""` | Oui | Secret client OAuth 2.0 pour IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_support_email` | `""` | Oui | E-mail de support affiché sur l'écran de consentement OAuth pour IAP. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → OAuth consent screen** (API et services → Écran de consentement OAuth) : configurez-le (type *Internal* (Interne) si votre projet se trouve dans une organisation, sinon *External* (Externe)), avec votre e-mail de support.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID** (API et services → Identifiants → Créer des identifiants → ID client OAuth), sélectionnez le type **Web application** (Application Web). Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
3. Copiez l'ID client et le secret.

#### Étape 2 — Configurer {#step-2--configure}

```hcl
enable_custom_domain    = true                       # Gateway with HTTPS (from Lab 19)
enable_cdn              = false                      # IAP and CDN are mutually exclusive
enable_iap              = true
iap_authorized_users    = ["user:<your-email>"]
iap_authorized_groups   = []
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
```

Essayez d'abord **sans** l'ID client ni le secret : le plan échoue avec le message *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* (Lorsque enable_iap est défini sur true, iap_oauth_client_id et iap_oauth_client_secret doivent tous deux être fournis. Sans identifiants, IAP est désactivé silencieusement et l'application est exposée sans authentification.) — ainsi que le contrôle associé pour une identité autorisée. Renseignez-les ensuite et effectuez un **Update** (Mise à jour). Comptez environ 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous arrivez sur la propre page de connexion de DocuSeal. Un utilisateur ne figurant pas sur la liste voit s'afficher une page d'accès refusé d'IAP.

#### Pour aller plus loin {#explore-further-18}

- IAP se place en amont des propres comptes de DocuSeal ; il ne connecte pas les utilisateurs à DocuSeal. Les signataires qui ouvrent un lien de signature reçu par e-mail doivent également passer par IAP, ce qui rend IAP adapté à un déploiement exclusivement interne.
- Essayez d'activer `enable_cdn = true` avec IAP activé : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."* (Cloud CDN et IAP ne peuvent pas être activés en même temps.)

#### Points de vigilance {#watch-out-for-18}

- IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est active, un service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de deuxième adresse (voir la section *Explore further* du lab 19) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière IAP — ne les combinez pas.
- Le rôle d'accès IAP est attribué au niveau du **projet**, il donne donc également accès aux autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisation vide est refusée au moment du plan plutôt que de bloquer l'accès à tout le monde.

#### Rétablir {#revert-18}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
```

`curl` vers `https://$HOST/` renvoie à nouveau le code 302 de DocuSeal. Supprimez le client OAuth dans la console si vous n'en avez plus besoin.

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor en amont de l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément le comportement de `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor (ce qui active la Gateway avec un certificat `nip.io` même sans le lab 19) · trouver la règle associée au service backend de la Gateway · voir les sondes d'injection SQL et XSS passer d'un code 200 à 403 · activer Cloud CDN hors bande.
**Durée :** 35 min (propagation des règles ~5-10 min) · **Coût :** une stratégie Cloud Armor (frais mensuels et par règle) et l'équilibreur de charge mondial (global load balancer) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Modifiable sans recréer | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Associe une règle de sécurité Cloud Armor au backend GKE Ingress. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR IP autorisées pour l'accès administratif. |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre règle `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune règle n'est associée. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur le backend GKE Ingress. |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Update** (Mise à jour) (avertissement : `enable_cloud_armor` ne peut pas être modifié sans recréer). Si la Gateway n'était pas déjà active (lab 19 annulé/revert), elle est créée maintenant avec un certificat `nip.io`, et l'IP de l'équilibreur de charge régional est libérée. Comptez environ 10 minutes, plus le temps d'obtention du certificat.

#### Étape 3 — Vérifier {#step-3--verify-19}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules.priority,rules.action,rules.description)"
# 100 allow (admin), 1000-1003 deny(403), 2000 rate_based_ban, 2147483647 allow

BS=$(gcloud compute backend-services list --project="$PROJECT" --global \
  --filter="securityPolicy~$SERVICE-waf-policy" --format="value(name)")
echo "Backend service: $BS"
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="yaml(securityPolicy,enableCDN)"
# securityPolicy: .../<SERVICE>-waf-policy   enableCDN: false

export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/?id=1%27%20OR%20%271%27=%271"
# normal 302 (DocuSeal's redirect); xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

Activez CDN vous-même (le module ne peut pas le faire), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-19}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/up"; done | sort | uniq -c`) — dès que la règle basée sur le débit se déclenche, les réponses passent au code `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors le code 302 de DocuSeal, car la priorité 100 vous autorise l'accès avant les règles du WAF.

#### Points de vigilance {#watch-out-for-19}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque ne signifie pas un échec.
- `cloud_armor_policy_name` ne permet pas de sélectionner une règle — seule la règle propre au module est systématiquement associée.
- Armor protège uniquement la Gateway. Une IP externe de niveau 4 (L4) restante sur le service (voir la section *Explore further* du lab 19) n'est pas protégée.
- Un paramètre CDN que vous ajoutez hors bande est géré par le contrôleur de passerelle (Gateway controller) de GKE, qui peut le réinitialiser lors de sa réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-19}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La règle est dissociée et supprimée. La Gateway reste en place, car `enable_custom_domain = true` est la valeur par défaut du module.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer les Cloud Audit Logs détaillés pour le projet et comprendre comment le module crée (ou, pour être franc, refuse de créer) un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Durée :** 15 min · **Coût :** volume Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. L'activation des journaux d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Applique les périmètres VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si défini sur Vrai, les violations VPC-SC sont enregistrées mais pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la règle Access Context Manager de VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active les Cloud Audit Logs détaillés pour tous les services GCP. |

#### Étape 1 — Configurer {#step-1--configure-19}

```hcl
enable_audit_logging = true
# Only in a bring-your-own project inside an organisation:
# enable_vpc_sc    = true
# vpc_sc_dry_run   = true
# admin_ip_ranges  = ["<your-ip>/32"]     # Group 21 field; required for VPC-SC
# organization_id  = "<your-org-id>"      # if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-19}

**Update** (avertissement sur `enable_audit_logging`). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-20}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"   # a pod start reads secrets; or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal de l'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre : le module indique ce qui s'est réellement passé plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-20}

- Dans **IAM et administration → Journaux d'audit**, consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violation avant même de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-20}

- Les configurations d'audit sont **globales au projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux du mode simulation (dry-run) peut perturber simultanément le téléchargement d'images, le proxy Cloud SQL et les lectures Secret Manager.

#### Rétablir {#revert-20}

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — contrôleur, pods, autoscaler, budget de perturbation et volumes :

   ```bash
   kubectl get deploy,sts,pods,hpa,pdb,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Mettre à l'échelle** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, la mise à l'échelle relève donc d'une modification de configuration et non d'un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le prochain apply). Le HPA ne réduit jamais la taille à moins de 1 réplica, `min_instance_count = 0` ne parque donc pas l'application ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; une nouvelle image est construite et les pods sont remplacés (Recreate pendant que NFS est monté, prévoyez donc une courte interruption).

4. **Redémarrer les pods** pour intégrer des secrets renouvelés ou une image republiée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # init jobs, db-export, your cron jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Relancer un job de configuration de base de données** (par exemple après un changement de mot de passe manuel) en le recréant à partir de sa définition :

   ```bash
   kubectl get job "$SERVICE-db-create" -n "$NS" -o json \
     | python3 -c "import json,sys; j=json.load(sys.stdin); m=j['metadata']; [m.pop(k,None) for k in ('uid','resourceVersion','creationTimestamp','managedFields','ownerReferences')]; m['name']+='-rerun'; s=j['spec']; s.pop('selector',None); s['template']['metadata'].get('labels',{}).pop('controller-uid',None); s['template']['metadata'].get('labels',{}).pop('batch.kubernetes.io/controller-uid',None); j.pop('status',None); print(json.dumps(j))" \
     | kubectl apply -f -
   kubectl logs -n "$NS" job/"$SERVICE"-db-create-rerun --all-containers | tail -5
   kubectl delete job "$SERVICE-db-create-rerun" -n "$NS"
   ```

7. **Inspecter la base de données** — l'instance partagée utilise une adresse IP privée, vérifiez-la donc du point de vue de l'application plutôt qu'en vous connectant depuis votre station de travail :

   ```bash
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20        # the sidecar's view of the instance
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --filter="name~^${APP}"   # named after the service
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # entrypoint lines, then the Rails log (RAILS_LOG_TO_STDOUT)
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="docuseal"` pour l'application uniquement, ou `severity>=ERROR` pour les échecs.

2. **Surveillance** — avec `support_users` défini (Lab 2), ouvrez **Surveillance (Monitoring) → Tableaux de bord → DocuSeal - GKE Dashboard**, et examinez **Alertes → Règles** (utilisation du processeur et de la mémoire, plus votre alerte du Lab 10) et **Tests de disponibilité (Uptime checks)** (Lab 10). La page **Kubernetes Engine → Charges de travail** affiche le processeur, la mémoire et le nombre de redémarrages par pod.

3. **Vue de l'équilibreur de charge** — une fois la passerelle (Gateway) active (Labs 19 à 21), **Services réseau → Équilibrage de charge** affiche le taux de requêtes, la latence et l'état des serveurs backend, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les types d'échec observés lors des tests de ce module, groupe par groupe, sur un projet en direct.

- **L'apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son état en empruntant l'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Les versions précédentes traitaient cela comme « pas de cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan** avec le message *"Cluster '...' was discovered ... but its status could not be read"* et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'attribution de l'emprunt d'identité ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod non prêt / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` est un **arrêt par la sonde (probe kill)**, et non une saturation de la mémoire (out-of-memory, qui signale `OOMKilled`). Vérifiez que le chemin de la sonde renvoie littéralement un code 200 au niveau du pod (Tâche 2, étape 1).
- **Le pod redémarre et le journal s'arrête après les lignes `cloud-entrypoint`, ou Rails signale une erreur de connexion à la base de données :** confirmez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Si le journal indique que le site n'a pas d'utilisateurs, le job `docuseal-prepare` n'a pas créé l'administrateur : lisez son journal et redéployez. Si la segmentation réseau est activée (Lab 6), vérifiez la règle Cloud SQL de la NetworkPolicy. Après une rotation de mot de passe, redémarrez les pods (Lab 16).
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` signale `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan plutôt que de s'interrompre silencieusement.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (Lab 8 ; augmentez le quota ou utilisez des suffixes de mémoire binaires ; le pod DocuSeal de 2 vCPU / 4 Gio est volumineux pour un quota serré), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota de processeur du projet — réduisez la taille des autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'adresse IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La passerelle (Gateway) renvoie 503 / 404 / pas de TLS :** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat. Si le problème persiste, testez le chemin de santé sur le pod — la vérification de santé de la passerelle nécessite un code littéral `200`, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'apporte aucune information utile ; fiez-vous à la réponse HTTP passant par l'équilibreur de charge.
- **Un paramètre a été « appliqué » mais rien n'a changé :** consultez la section *Watch out for* du lab — `stateful_fs_group` (uniquement à la création), `service_annotations`/`service_labels` (non modifié sur un Service existant), `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de conservation du registre (sans effet sur un socle), et les clés d'objet mal orthographiées (supprimées silencieusement).
- **La mise à jour du StatefulSet échoue avec l'erreur « Missing Resource Identity After Update » :** un bug du provider. Relancez **Update** sans modification ; lors des tests, la deuxième exécution a fonctionné dans les deux cas.
- **Échec de la construction ou de la mise en miroir de l'image :** consultez **Cloud Build → Historique** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / d'autorisation provenant de l'application :** le pod s'exécute en tant que compte de service (SA) Kubernetes lié par Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce SA `secretAccessor` (le module le fait pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône **Trash** (Corbeille) (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple suite à des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) : cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — la charge de travail Kubernetes et l'espace de noms, la base de données et l'utilisateur, les secrets Secret Manager, les buckets GCS, les jobs Kubernetes, la Gateway et les IP statiques, la règle Cloud Armor et les objets de surveillance. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne sont pas supprimées ici.

**Ce que les labs de fonctionnalités laissent derrière eux — supprimez-les vous-même :**

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées ou inutilisées coûtent peu. Détruisez les versions de clé dans **Security → Key Management** si nécessaire |
| Lab 18 | Votre bucket SQL préparé | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les chez votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lors de la suppression de la Gateway |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; politique de projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son équilibreur de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

---

### Notes propres à DocuSeal pour les tâches 3 à 6 {#docuseal-specific-notes-for-tasks-36}

- **Upgrades.** Définissez `application_version` sur un tag DocuSeal plus récent (Lab 3) ; le nouveau pod migre le schéma au démarrage. Il n'y a pas de job de migration séparé. Exportez d'abord la base de données (Lab 17) — les migrations ne vont que de l'avant. Avec NFS monté, le déploiement progressif est de type **Recreate**, attendez-vous donc à une courte interruption. Sur l'élément `latest` par défaut (la version testée `3.4.4`), un rebuild ne change pas la version.
- **Pod never becomes Ready.** Lisez les lignes `cloud-entrypoint` dans les logs. Sur GKE, le point d'entrée doit choisir la branche de bouclage (lo) (`DB_HOST=127.0.0.1`) ; si `enable_cloudsql_volume` a été désactivé, il bascule sur la branche IP privée à la place. Testez ensuite `/up` sur le pod (Task 2) — les sondes et la Gateway l'utilisent toutes les deux, sur le port 3000.
- **Gateway 503 while the pod is Ready.** Testez `/up` sur le pod (`kubectl port-forward`, Task 2). Si quelqu'un a pointé `liveness_probe.path` vers `/`, kubelet accepte son 302 et la Gateway non.
- **Documents disappear after a restart.** `enable_nfs` a été désactivé, `nfs_mount_path` s'est éloigné de `/data/docuseal`, ou `WORKDIR` a été surchargé (Labs 5 et 13).
- **Everyone is signed out after an update.** `SECRET_KEY_BASE` a changé. Ne le faites jamais pivoter.
- **Tear-down.** La suppression du déploiement supprime la base de données DocuSeal, `SECRET_KEY_BASE`, l'espace de noms et les buckets du module ; les documents sur le partage NFS disparaissent avec le répertoire de partage de l'application. Les documents signés peuvent être des enregistrements que vous devez conserver — exportez d'abord la base de données et copiez le partage.


## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL vers la documentation du module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. |
| `requires_services` | voir `variables.tf` | **Non** | Carte explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut des variables de Services_GCP actuelles. La plateforme lit cette carte (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent les noms des variables booléennes de Services_GCP en conservant une correspondance de 1:1. create_redis et create_filestore_nfs doivent rester à false pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Spécifie les services du module. |
| `credit_cost` | `175` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. Lorsqu'il est défini sur true, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur false pour autoriser un déploiement autonome avec des ressources prérequises intégrées. |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir un support technique pour ce module. Entrez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `container_build_config` | voir `variables.tf` | Oui | Dockerfile/Contexte pour les builds personnalisés. Non référencé — contrôlé par le module Common. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé pour créer les ressources. |
| `impersonation_service_account` | `""` | Oui | Compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell. |
| `network_name` | `""` | Oui | Nom du réseau VPC. Laissez vide pour une auto-détection. Non référencé dans ce module. |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Stratégie pour choisir le cluster cible. Non référencé dans ce module. |
| `quota_max_pods` | `""` | Oui | Nombre maximal de pods autorisés dans l'espace de noms. Non référencé dans ce module. |
| `quota_max_services` | `""` | Oui | Nombre maximal de services Kubernetes dans l'espace de noms. Non référencé dans ce module. |
| `quota_max_pvcs` | `""` | Oui | Nombre maximal de PVC dans l'espace de noms. Non référencé dans ce module. |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante. Laissez vide pour une auto-détection. Non référencé dans ce module. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour l'instance Cloud SQL intégrée. Non référencé dans ce module. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | CIDR pour le sous-réseau GKE intégré. Non référencé dans ce module. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour Binary Authorization. Non référencé dans ce module. |
| `backup_file` | `"backup.sql"` | Oui | Nom du fichier à importer, dans le bucket de sauvegardes. Lu uniquement lorsque `enable_backup_import = true`. |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les Secrets Kubernetes. Non référencé dans ce module. |
| `scripts_dir` | `""` | Oui | Chemin vers le répertoire des scripts. Dérivé de module.docuseal_app.path et transmis au module socle. |
| `elasticsearch_url` | `""` | Oui | Point de terminaison HTTP Elasticsearch pour la recherche en texte intégral de Docuseal. Définissez-le sur la sortie elasticsearch_endpoint provenant de Elasticsearch_GKE (par exemple, 'http://10.0.0.20:9200'). Laissez vide pour désactiver Elasticsearch. |
| `elasticsearch_username` | `""` | Oui | Nom d'utilisateur pour l'authentification Elasticsearch. Laissez vide lorsque xpack.security.enabled est à false. |
| `ingress_settings` | `"all"` | Oui | Paramètres d'entrée (Ingress). Non référencé — l'entrée GKE est gérée par enable_custom_domain. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Paramètre de sortie VPC (egress). Non référencé dans les modules GKE. |
| `display_name` | `"DocuSeal"` | Oui | Nom d'affichage lisible par l'homme. Non référencé dans ce module GKE. |
| `description` | voir `variables.tf` | Oui | Description de l'application. Non référencé dans ce module GKE. |
| `elasticsearch_password_secret` | `""` | Oui | ID de secret Secret Manager contenant le mot de passe Elasticsearch (émis en tant que elasticsearch_password_secret_id par le module Elasticsearch). Lorsqu'il est défini, injecté en tant que ELASTICSEARCH_PASSWORD et le socle accorde à la charge de travail le rôle secretAccessor sur le SA. Laissez vide pour un cluster non authentifié. |
| `cloud_sql_proxy_version` | `"2-alpine"` | Oui | Tag de l'image du proxy sidecar (mise en miroir dans Artifact Registry). |
| `gateway_backend_stage` | `"dev"` | Oui | Étape Cloud Deploy dont le Service est ciblé par la Gateway HTTPRoute. Une seule étape est desservie par la Gateway à la fois. La valeur par défaut 'dev' est l'étape que Terraform provisionne toujours lors du premier apply. Ignoré lorsque enable_cloud_deploy est à false. (par exemple, 'dev', 'staging', 'prod') |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend la fin du job de configuration de la base de données (db-create) avant d'avorter, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai d'attente global du build. Définissez-le au moins sur la durée d'exécution propre du job plus une marge. |
| `prereq_subnet_cidr_override` | `""` | **Non** | Remplacement du sous-réseau VPC intégré. Intégré uniquement. |
| `prereq_gke_pod_cidr_override` | `""` | **Non** | Remplacement de la plage de pods du cluster intégré. Intégré uniquement. |
| `prereq_gke_service_cidr_override` | `""` | **Non** | Remplacement de la plage de services du cluster intégré. Intégré uniquement ; les trois remplacements doivent être définis ensemble (vérification au moment du plan). |
| `service_port` | `80` | Oui | Port exposé sur le Service Kubernetes (le port auquel les clients se connectent). Par défaut à 80 pour les applications HTTP standard. Définissez-le pour qu'il corresponde au port natif de l'application lorsque les clients doivent se connecter sur ce port spécifique. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le Service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Représente la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc le configurer n'a aucun effet ici. Par défaut, une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | Plan de contrôle du cluster intégré `/28`. Intégré uniquement. |
| `job_active_deadline_seconds` | `3600` | Oui | Budget de temps réel pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non à partir du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, donc le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le Socle (Foundation) ; main.tf ne le transmet pas, donc la valeur par défaut propre à App_GKE s'applique — le même modèle inerte que job_execution_wait_timeout. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Identity | Acheminez les alertes de surveillance vers les équipes et ajoutez des libellés d'attribution des coûts sur chaque ressource, puis consultez le tableau de bord et les alertes qui s'affichent |
| Lab 3 — Application Identity | Renommez ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms des ressources, et comprenez quels champs d'identité sont immuables |
| Lab 4 — Runtime & Scaling | Dimensionnez et mettez à l'échelle la charge de travail avec le HPA, choisissez entre VPA et HPA, et redimensionnez un pod en cours d'exécution |
| Lab 5 — Environment Variables & Secrets | Injectez une configuration simple et des secrets Secret Manager dans le pod, et observez les valeurs ayant l'apparence d'identifiants migrées automatiquement vers un Secret Kubernetes |
| Lab 6 — GKE Backend & Cluster | Sécurisez l'espace de noms à l'aide d'une NetworkPolicy, ajustez les délais d'arrêt et de déploiement, et découvrez quelle stratégie impose le partage NFS |
| Lab 7 — StatefulSet / PVC | Convertissez la charge de travail en un StatefulSet avec un disque persistant par pod et **prouvez** la persistance avec un test écriture–redémarrage–lecture |
| Lab 8 — Resource Quota | Plafonnez la consommation de l'espace de noms avec un ResourceQuota dimensionné pour que les mises à jour glissantes continuent de fonctionner |
| Lab 9 — Reliability | Maintenez l'application disponible lors des mises à niveau des nœuds grâce à un PodDisruptionBudget et répartissez les réplicas sur plusieurs zones |
| Lab 10 — Observability | Ajustez les sondes de démarrage / de vivacité / de disponibilité (readiness) (qui pilotent également la vérification de santé de la Gateway), et ajoutez un test de disponibilité et une alerte personnalisée |
| Lab 11 — Workload Automation | Exécutez des Jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application joint via une URL injectée |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la politique ; étudiez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Vérifiez que le partage NFS se trouve là où DocuSeal écrit ses documents et prouvez qu'un fichier survit au remplacement d'un pod |
| Lab 14 — Cloud Storage | Provisionnez un bucket, montez-le dans le pod avec GCS Fuse, écrivez dedans depuis le pod et chiffrez-le avec CMEK |
| Lab 15 — Redis Cache | Voyez exactement quelles variables Redis le module injecterait, et pourquoi DocuSeal laisse Redis désactivé |
| Lab 16 — Database Backend | Ajoutez une extension PostgreSQL, exposez la connexion sous des noms supplémentaires et effectuez une rotation du mot de passe de la base de données de DocuSeal sans l'interrompre |
| Lab 17 — Backup & Maintenance | Planifiez le CronJob d'export de la base de données, exécutez une sauvegarde à la demande et découvrez ce qu'une restauration nécessite |
| Lab 18 — Custom SQL Scripts | Exécutez vos propres scripts SQL ordonnés depuis un bucket GCS vers la base de données de l'application |
| Lab 19 — Access & Networking | Placez l'application derrière l'équilibreur de charge Gateway API avec un certificat HTTPS `nip.io` sans configuration (ou votre propre domaine) et contrôlez son IP statique |
| Lab 20 — Identity-Aware Proxy | Exigez une connexion Google devant l'application avec IAP |
| Lab 21 — Cloud Armor & CDN | Associez un WAF Cloud Armor qui bloque les attaques SQLi/XSS et limite le taux de requêtes, et observez ce que `enable_cdn` fait et ne fait pas |
| Lab 22 — VPC Service Controls & Audit Logging | Activez l'journalisation d'audit du projet ; étudiez un périmètre VPC Service Controls en mode simulation (dry-run) |
