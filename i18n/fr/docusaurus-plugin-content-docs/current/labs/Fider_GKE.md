---
title: "Fider on GKE Autopilot — Lab Guide"
description: "Hands-on lab: deploy Fider on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Fider sur GKE Autopilot — Guide de lab {#fider-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Fider_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** parcours principal (tâches 1 à 2) environ 45 à 60 minutes, la plus grande partie consistant à attendre le premier déploiement et le certificat ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble des labs de bout en bout environ 8 à 9 heures.

Fider est une plateforme open source de retours et de vote de fonctionnalités : les utilisateurs publient des idées, votent et commentent, et vous priorisez selon la demande. C'est un unique binaire Go ; sa file d'attente de messages et ses jobs planifiés s'exécutent dans le même processus. Le module **Fider sur GKE Autopilot** l'exécute sous forme de Deployment Kubernetes sur le port 3000 derrière l'équilibreur de charge mondial Gateway API, adossé à Cloud SQL pour PostgreSQL 15 via un sidecar Cloud SQL Auth Proxy sur `127.0.0.1`. Fider conserve tout dans PostgreSQL — y compris les images téléchargées, qu'il stocke par défaut sous forme de blobs dans la base de données. Il s'agit d'une fine surcouche : les éléments spécifiques à Fider proviennent de la configuration partagée de l'application Fider — une image légère construite `FROM getfider/fider` dont le script de démarrage assemble `DATABASE_URL` à partir des variables de base de données de la plateforme, définit `BASE_URL` sur l'URL du service, exécute `./fider migrate` puis démarre `./fider` ; un `JWT_SECRET` généré dans Secret Manager ; des paramètres SMTP fictifs pour que Fider puisse démarrer sans serveur de messagerie ; un bucket `storage` ; un job `db-init` ; et un job `fider-first-admin` qui crée le site et son administrateur avant que le site ne soit public. Le module ne monte aucun partage NFS et n'utilise pas de Redis. Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient de la fondation App_GKE.

Ce lab concerne l'exploitation du **module GKE et de la plateforme Google Cloud**, et non les fonctionnalités de retours de Fider. Il s'agit de nombreux labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 et 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier (y compris la configuration initiale du site par Fider). Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes configurer → apply → vérifier → explorer → annuler.
- **Partie 3 — Exploiter, observer, dépannage, suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code de socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous saurez faire) | Durée | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Fider avec les valeurs par défaut, vous connecter en tant qu'administrateur créé par le module et trouver toutes les ressources créées | 35-50 min | Base de référence | Aucun |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et appliquer des libellés d'attribution des coûts à chaque ressource, puis consulter le tableau de bord et les alertes qui apparaissent | 15 min | Non (alerte/tableau de bord uniquement) | Aucun |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms des ressources, et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et apprendre quels paramètres d'exécution ne prennent effet qu'à la création | 30 min | Oui (plus de pods) | Aucun |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets Secret Manager dans le pod, et observer les valeurs d'aspect sensible automatiquement déplacées dans un Secret Kubernetes | 20 min | Négligeable | Aucun (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Verrouiller l'espace de noms avec une NetworkPolicy sans rompre la base de données de Fider ou le chemin de l'équilibreur de charge, et ajuster le délai de grâce, le délai d'expiration du déploiement et la stratégie | 25 min | Non | Service mesh / Multi-Cluster Services uniquement (optionnel) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en un StatefulSet avec un disque persistant par pod et **prouver** la persistance avec une opération écriture-redémarrage-lecture | 35 min | Oui (un disque de 10 Gio par pod) | Aucun |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner ce que l'espace de noms peut consommer avec un ResourceQuota dimensionné pour que les rolling updates fonctionnent toujours | 15 min | Non | Aucun |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Maintenir l'application disponible pendant les mises à niveau des nœuds avec un PodDisruptionBudget et répartir les réplicas sur plusieurs zones | 20 min | Oui (un second pod) | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes de démarrage / de vivacité / de disponibilité (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité (uptime check) ainsi qu'une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire joint par l'application via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Monter le partage NFS partagé, prouver que les fichiers survivent à un redémarrage et comprendre pourquoi Fider n'en a pas besoin | 20 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur d'application non root et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucun |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Découvrir quelles variables Redis le module injecterait et comment un mot de passe les modifie (Fider les ignore) | 15 min | Non | Aucun |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Installer une extension PostgreSQL, exposer la connexion sous des noms de variables d'environnement supplémentaires et faire pivoter le mot de passe de la base de données sans interrompre Fider | 40 min | Faible (job de rotation + déclencheur) | Aucun |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifier le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et voir quel fichier lit une restauration | 25 min | Faible (bucket de sauvegarde) | Aucun |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés à partir d'un bucket GCS sur la base de données de l'application | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspecter la Gateway, le certificat `nip.io` et la vérification de santé que la base de référence exécute déjà, déplacer Fider vers votre propre domaine et contrôler son IP statique | 40 min | Oui (équilibreur de charge mondial + IP) | Propre domaine optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google devant l'application avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Joindre un WAF Cloud Armor qui bloque les attaques SQLi/XSS et limite le taux, et voir ce que fait et ne fait pas `enable_cdn` | 35 min | Oui (politique Armor, équilibreur de charge) | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit du projet ; étudier un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de journaux) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Fider sur GKE Autopilot depuis la plateforme RAD, vous connecter en tant qu'administrateur
  créé par le module et localiser toutes les ressources Kubernetes et Google Cloud qu'il provisionne.
- Expliquer comment le module connecte Fider à PostgreSQL via le proxy sidecar et à son URL publique,
  et où Fider conserve ses données.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver
  que chaque modification a bien pris effet en relisant l'objet en direct.
- Reconnaître les paramètres que ce module affiche mais n'utilise pas.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les
  comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même
  au préalable : la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le
  provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que le `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et
  `gcloud auth application-default login` complétés.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet, afin de pouvoir
  lire le cluster, Secret Manager et Monitoring. `kubectl` requiert au moins **Développeur Kubernetes Engine**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tous les autres saisies — y compris chaque paramètre des labs de fonctionnalités ci-dessous — se modifient ensuite à l'aide du bouton **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="fider"              # application_name (Group 3) — change if you chose another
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
export WL="deploy/$SERVICE"                # Fider runs as a Deployment by default
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Exécutez à nouveau le bloc de noms dérivés après la tâche 1, une fois que l'espace de noms existe. Trois autres variables proviennent du déploiement en cours et sont définies dans la tâche 1 : `HOST` (le nom d'hôte HTTPS public), `URL` et
`DB_SECRET`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Modifiable sans risque (Update-safe) ou non.** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées propres au module. Un champ signalé comme modifiable sans risque peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** cet indicateur affiche un avertissement avant toute modification, car celle-ci peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non signalés sont en lecture seule — il s'agit d'une protection de la plateforme pour un déploiement en production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis continuez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel.
- **La validation au moment du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue lors de l'étape de **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en présentent délibérément un.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis faites **Revert** (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de l'origine d'un changement.
- **Vérifier en relisant la ressource déployée.** Chaque étape de vérification (Verify) lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'1TP4 point de terminaison (endpoint), ou une séquence écriture–redémarrage–lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres ont affiché un résultat positif (vert) sans rien modifier (c'est mentionné dans la section *Watch out for* de chaque lab). Une application réussie en vert ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

La base (baseline) correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer ; il est donc traité ici plutôt que dans son propre lab.

Ce que les valeurs par défaut vous apportent : un pod Fider (limites de 2 vCPU / 4 Go) géré par un HorizontalPodAutoscaler pouvant monter jusqu'à cinq ; un Deployment avec la stratégie **RollingUpdate** (aucun NFS n'est monté) ; un sidecar Cloud SQL Auth Proxy ; des sondes de démarrage, de vivacité et de disponibilité (readiness) HTTP sur `/_health` ; **aucun** partage NFS et **aucun** Redis ; une Gateway dotée d'une adresse IP globale réservée, d'un certificat géré par Google et d'un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`, `reserve_static_ip =
true`) ; un PodDisruptionBudget ; `JWT_SECRET` et le mot de passe de la base de données dans Secret Manager, synchronisés dans l'espace de noms ; ainsi que les buckets `gcs-<service>-data`, `gcs-<service>-storage` (ajoutés par la configuration de Fider) et `gcs-<service>-backups`. Fider n'utilise aucun de ces buckets.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Fider (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Configurez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, complétez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'inclus pas, puis compile l'image Fider
   avec Cloud Build (`application_version = "latest"` est associé à la base `getfider/fider:v0.42.0`, la version testée), crée les secrets, l'espace de noms, les
   Secrets Kubernetes synchronisés depuis Secret Manager et les buckets, exécute les jobs de base de données
   (le `db-create` du socle et le `db-init` de la configuration de Fider, qui attribue le rôle de propriétaire au
   schéma `public`), et crée le Deployment et la Gateway. Au démarrage, le point d'entrée (entrypoint) construit
   `DATABASE_URL` pour le proxy sur `127.0.0.1`, exécute `./fider migrate`, puis démarre Fider. Un premier
   déploiement prend environ **25 à 40 minutes**.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées
   > Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création
   > de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux
   > phases d'apply dans les journaux.

3. Lorsque le déploiement indique un succès, réexécutez le bloc de noms dérivés de la section **Prerequisites** afin
   que `NS`, `SERVICE` et `PREFIX` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à voir un Deployment `$SERVICE` avec un pod (`2/2` — Fider plus `cloud-sql-proxy`), un HPA
   `1/5`, des jobs de base de données terminés, un CronJob `$SERVICE-db-export` et une Gateway
   `${PREFIX}-gateway`. Un nombre `RESTARTS` de 1 sur un pod récent correspond à la course au démarrage (start-up race) décrite
   dans la section *What was tested*, et non à un dysfonctionnement.

4. Recherchez l'adresse publique et le secret de la base de données :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   echo "$URL  $DB_SECRET"
   ```

   La Gateway constitue le seul point d'entrée public : lorsqu'elle est activée, le service Fider est créé en tant
   qu'`ClusterIP` bien que `service_type` utilise par défaut `LoadBalancer`.

Paramètres du groupe 1 (affichés dans le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par ex. 'us-central1'). |
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP où les ressources sont déployées (par ex. 'my-project-123'). |
| `tenant_id` | `"demo"` | **Non** | Identifiant du locataire (tenant) utilisé pour nommer les ressources. Partagé par tous les modules déployés pour le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms séparé. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (par ex. prod, dev, t1) — la limite est imposée par la contrainte de 30 caractères maximum de l'ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Health.** `/_health` est le chemin des sondes de vivacité, de démarrage et de disponibilité ainsi que de la vérification de santé de la Gateway, qui nécessite un littéral `200` :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/_health"   # 200
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"          # the home page: the site exists, so no redirect to /signup
   ```

   *`/_health` a été observé dans la référence du 12-09-2026.*
   Lors de ce cycle, `/` a répondu `307` à `/signup`, car le module ne créait pas encore le site lui-même. Laissez les sondes sur `/_health` : la Gateway n'accepte pas de redirection.

   > Un certificat géré par Google et une Gateway flambant neufs peuvent prendre **5 à 15 minutes** après la fin du déploiement avant que HTTPS ne réponde, et le certificat jusqu'à une heure. En attendant, accédez au pod via un port-forward : `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`, puis
   > `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8080/_health`.

2. **Vérifier comment Fider a été câblé** (noms uniquement pour les secrets) :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
     'for v in DB_HOST DB_NAME GKE_SERVICE_URL EMAIL_SMTP_HOST; do echo "$v=$(printenv $v)"; done; printenv | cut -d= -f1 | grep -E "^(JWT_SECRET|DB_PASSWORD)$"'
   kubectl logs -n "$NS" "$WL" -c "$APP" | grep "cloud-entrypoint"
   ```

   Attendu : `DB_HOST=127.0.0.1` (le sidecar proxy), `GKE_SERVICE_URL` l'adresse `https://…nip.io`, `EMAIL_SMTP_HOST=localhost`, les deux noms de secrets présents, et dans les logs `DATABASE_URL: loopback proxy TCP (127.0.0.1:5432)`, une ligne `BASE_URL=https://…nip.io`, `Running database migrations: ./fider migrate` et le transfert à `./fider`. Fider construit ses liens et ses URL d'assets à partir de `BASE_URL` ; s'il désignait un hôte interne `*.svc.cluster.local`, les pages se chargeraient sans style car la Content-Security-Policy de Fider bloque les assets. C'est ce qui s'est produit dans une configuration précédente avec `service_type = "ClusterIP"` ; les valeurs par défaut (Gateway plus une IP statique réservée) l'évitent.

3. **Se connecter en tant qu'administrateur.** Vous ne créez pas le site. Le job `fider-first-admin` l'a fait pendant le déploiement, avant que le site ne soit public : il a nommé le site d'après `application_display_name` et a créé l'administrateur avec l'adresse dans `admin_email`. La page d'inscription publique est fermée — `/signup` mène à la page d'accueil — de sorte qu'un visiteur ne peut pas s'approprier le site. Un site qui a déjà des utilisateurs n'est pas modifié par le job.

   Fider n'a **pas de mots de passe** : il connecte les utilisateurs à l'aide d'un lien envoyé par e-mail. Le premier lien de l'administrateur est stocké dans Secret Manager ; la sortie `admin_sign_in_link_secret` nomme le secret.

   ```bash
   LINK_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~fider AND name~admin-sign-in-link" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$LINK_SECRET" --project="$PROJECT"; echo
   # prints a path: /signin/verify?k=…
   ```

   Ouvrez `$URL` suivi de ce chemin dans un navigateur.

   Le lien fonctionne une seule fois (Fider l'accepte à nouveau pendant cinq minutes après la première utilisation). Non utilisé, il expire au bout de sept jours. Pour rendre le même lien valide pour sept jours supplémentaires, le job `fider-first-admin` doit s'exécuter à nouveau. Sur GKE, il s'agit du Job Kubernetes `$SERVICE-fider-first-admin` (`kubectl get jobs -n "$NS"`).

   Un apply inchangé ne réexécute pas un Job terminé. Exécutez-en une copie (`NS` est l'espace de noms, qui porte le nom du service) :

   ```bash
   kubectl -n "$NS" get job "$NS-fider-first-admin" -o json \
     | jq 'del(.status, .metadata.uid, .metadata.resourceVersion, .metadata.creationTimestamp,
              .metadata.managedFields, .metadata.ownerReferences, .metadata.annotations,
              .spec.selector, .spec.template.metadata.labels)
           | .metadata.name += "-again"
           | .metadata.labels |= with_entries(select(.key | test("controller-uid|job-name") | not))' \
     | kubectl -n "$NS" create -f -
   kubectl -n "$NS" wait --for=condition=complete "job/$NS-fider-first-admin-again" --timeout=240s
   kubectl -n "$NS" delete job "$NS-fider-first-admin-again"
   ```

   La copie rend le même lien valide pour sept jours supplémentaires et ne modifie rien d'autre ; un administrateur qui est connecté reste connecté.

   **Le courrier n'est pas distribué avec les valeurs par défaut, et Fider a besoin de courrier.** L'hôte SMTP est un espace réservé (`localhost:25`), de sorte qu'aucun e-mail de connexion envoyé par Fider ne peut arriver. Chaque connexion après la première nécessite un serveur de messagerie fonctionnel, car Fider envoie chaque lien de connexion par e-mail. Configurez un vrai SMTP (Lab 5) avant de vous fier au site.

4. **Voir ce que la référence a provisionné :**

   ```bash
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud secrets list --project="$PROJECT" --filter="name~fider" --format="value(name)"
   ```

   Attendez-vous aux trois buckets listés dans la tâche 1, ainsi qu'à `secret-<tenant><hash>-fider-jwt-secret` et `secret-<tenant><hash>-fider-admin-sign-in-link` parmi les secrets. **Traitez `JWT_SECRET` comme permanent** : Fider signe les sessions et les liens de connexion avec celui-ci.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms, un Deployment et un bucket **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs devant obtenir l'accès au projet et aux alertes de surveillance. |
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

Cliquez sur **Update**. Attendez-vous à ce que les canaux de notification, deux règles d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour sur place** sur l'espace de noms, le Deployment, les objets de compte de service et les buckets. Rien n'est remplacé. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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

Attendu : les deux libellés présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `Fider - GKE Dashboard (…)` (le titre provient de `application_display_name`). Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/_health" >/dev/null; done`) pour voir les graphiques de requêtes et de CPU bouger.

#### Points de vigilance {#watch-out-for}

- Les libellés doivent être des clés/valeurs en minuscules (règles des libellés GCP). Un libellé invalide fait échouer l'apply sur la première ressource GCP qui le rejette.
- `support_users` sert uniquement aux alertes. L'accès à l'application est contrôlé par IAP (Lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

La rétrogradation (revert) supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance active).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, et savoir quel champ d'identité ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et une description et trouver où ils apparaissent · comprendre pourquoi `application_name` est fixe · voir ce que `application_version` fait sur un build personnalisé.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** `support_users` du Lab 2 permet l'existence du tableau de bord, qui est l'endroit où le nom d'affichage s'affiche.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"fider"` | **Non** | Identifiant interne de l'application. Doit être en minuscules (par ex. 'fider'). |
| `application_display_name` | `"Fider"` | Oui | Nom lisible par l'homme pour l'application (par ex. 'Fider Feedback Board'). |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'application (par ex. 'Fider feedback board on GKE Autopilot'). |
| `application_version` | `"latest"` | Oui | Version de Fider à exécuter, sous forme de tag exact de son image. 'latest' désigne la version testée 'v0.42.0', de sorte qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et appliquez. Un tag mobile tel que 'stable' suit chaque nouvelle version sans test et n'est pas recommandé. |
| `admin_email` | `"admin@example.com"` | **Non** | Adresse e-mail de l'administrateur du site. Fider n'a pas de mots de passe : les utilisateurs se connectent avec un lien envoyé par e-mail. Sur un site qui n'a pas d'utilisateur, le module crée cet administrateur et un premier lien de connexion (Secret Manager, sortie admin_sign_in_link_secret : ajoutez sa valeur à l'adresse du site ; il fonctionne une seule fois, dans les sept jours). Chaque connexion ultérieure nécessite un serveur de messagerie (par ex. 'you@example.com'). |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Fider (lab)"                       # shows up in the dashboard title
application_description  = "Fider feedback board - lab"          # recorded as the deployment's description
```

**Ce qu'elles font dans ce module.** `application_display_name` atteint le paramètre `display_name` de la configuration de Fider, qui devient le titre du tableau de bord Cloud Monitoring ; le tableau de bord n'existe qu'une fois la surveillance configurée (`support_users` du Lab 2, un test de disponibilité ou `alert_policies`). `application_version` est transmis au build de l'image en tant qu'argument `FIDER_VERSION` ; `latest` est associé à la version testée `v0.42.0`.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Seul le tableau de bord est mis à jour sur place ; aucun changement de charge de travail. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Fider (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

#### Pour aller plus loin {#explore-further-1}

- **Montée de version :** définissez `application_version` sur un tag exact publié pour `getfider/fider` (un tag manquant fait échouer le build). Surveillez **Cloud Build → History** pour un nouveau build, puis confirmez le nouveau tag : `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. Les pods utilisent `imagePullPolicy: Always` pour les images personnalisées, de sorte qu'une image reconstruite sous un tag réutilisé est tout de même récupérée.

#### Points de vigilance {#watch-out-for-1}

- Une montée de version reconstruit l'image — cela teste Cloud Build autant que le module. Si le build échoue, la charge de travail conserve l'image précédente.
- La référence utilise la stratégie **RollingUpdate** (pas de NFS), de sorte que le nouveau pod démarre à côté de l'ancien ; son démarrage exécute `./fider migrate` sur la base de données partagée avant de servir. Ne rétrogradez pas vers une version plus ancienne — les migrations de Fider ne vont que de l'avant.

#### Rétablir {#revert-1}

```hcl
application_display_name = "Fider"
application_description  = "Fider - Open-source feedback & feature-voting board"
application_version      = "latest"     # only if latest (v0.42.0) is not older than what you run
```

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** contrôler le nombre de pods en cours d'exécution et leur dimension, choisir entre mise à l'échelle automatique horizontale (HPA) et verticale (VPA), et découvrir quels paramètres d'exécution ne sont appliqués qu'à la création de la charge de travail.

**Vous allez :** augmenter le seuil minimal et maximal du HPA et observer l'apparition d'un deuxième pod · allonger le délai d'expiration (timeout) de l'équilibreur de charge · modifier la taille du pod et le voir remplacé · constater que le plan refuse un VPA dont le minimum est supérieur à 1.
**Durée :** 30 min · **Coût :** chaque pod supplémentaire est facturé pour ses demandes de CPU et de mémoire (Autopilot facture les demandes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Indique si la charge de travail Kubernetes est déployée. Définissez sur false pour provisionner uniquement l'infrastructure. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active l'autoscaling vertical des pods (VPA) pour ajuster automatiquement les demandes de CPU et de mémoire. |
| `container_image_source` | `"custom"` | **Non** | Détermine l'origine de l'image de conteneur ('prebuilt' ou 'custom'). |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods. (ex. : 1) |
| `max_instance_count` | `5` | Oui | Nombre maximal de réplicas de pods. (ex. : 5) |
| `container_image` | `""` | Oui | URI de l'image déployée sur GKE. Laissez vide pour utiliser l'image générée ou par défaut. |
| `container_port` | `3000` | Oui | Port TCP sur lequel Fider écoute à l'intérieur du conteneur. Fider écoute sur le port 3000. Sur GKE, la variable d'environnement PORT n'est PAS injectée automatiquement (contrairement à Cloud Run), donc le point d'entrée cloud exporte PORT=3000 — le conteneur et les sondes K8s DOIVENT par conséquent utiliser le port 3000, sous peine de pointer vers un port inactif et d'empêcher le pod d'atteindre l'état Ready, même si l'application est saine. |
| `container_resources` | voir `variables.tf` | Oui | Limites et demandes de CPU/mémoire pour le conteneur Fider. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pour la réponse d'un pod backend. (ex. : 300) |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP pour le backend du Service Kubernetes. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image du conteneur depuis son registre source vers Artifact Registry. Toujours activé pour Fider (image Docker Hub). |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un proxy d'authentification Cloud SQL en tant que sidecar pour les connexions PostgreSQL. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du socket Unix du proxy d'authentification Cloud SQL. (ex. : '/cloudsql') |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués à la ressource Service Kubernetes. |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
min_instance_count = 2          # HPA floor: a second pod starts
max_instance_count = 5          # HPA ceiling / cost cap
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
container_resources = {
  cpu_limit    = "1000m"        # the pod is replaced with this size (see Verify)
  memory_limit = "2Gi"
  cpu_request  = "500m"
  mem_request  = "1Gi"          # mem_request — a misspelt key is silently dropped
}
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Update**. Le HPA est mis à jour en place et met à l'échelle le Deployment à 2 pods en une ou deux minutes. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods, 2/2 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Attendu : le HPA affiche `2/5` et deux pods s'exécutent. Les colonnes de ressources affichent les tailles que vous avez définies (Autopilot peut arrondir une taille à une valeur autorisée) : les pods sont remplacés par la nouvelle taille. *Lu à partir du code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.*

#### Pour aller plus loin {#explore-further-2}

- **Démontrer la protection du plan :** définissez `enable_vertical_pod_autoscaling = true` pendant que `min_instance_count = 2`. La mise à jour échoue au stade du plan avec le message *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : l'application réussit, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` affiche **No resources found**.
- **Image préconstituée :** `container_image_source = "prebuilt"` avec un `container_image` vide provoque l'échec du plan — essayez pour voir le message. Une véritable image préconstituée doit écouter sur `container_port` et répondre au chemin de la sonde, sinon le déploiement n'atteint jamais l'état Ready.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` s'appliquent **uniquement lors de la création** sur un déploiement en cours d'exécution : apply vert, aucun diff, aucun changement.
- Sur Autopilot, vous payez pour les **demandes (requests)**. Si vous ne définissez pas les demandes, elles sont égales aux limites.
- `max_instance_count` multiplié par le nombre de connexions de base de données par pod doit rester inférieur à `max_connections` de Cloud SQL.
- Plusieurs pods Fider coexistent sans risque : ils ne partagent que PostgreSQL, et chaque pod lit la même `JWT_SECRET`, de sorte qu'une session émise par un pod est valide sur un autre. `session_affinity = "ClientIP"` (Lab 6) est une valeur par défaut ici, pas une exigence.
- `container_port` doit rester à 3000 : le point d'entrée exporte `PORT=3000` et les sondes ciblent ce port.

#### Rétablir {#revert-2}

```hcl
min_instance_count = 1
max_instance_count = 5
timeout_seconds    = 300
container_resources = { cpu_limit = "2000m", memory_limit = "4Gi" }
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

Le HPA revient à un seul pod.

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** transmettre de manière sécurisée la configuration et les secrets au pod (valeurs en clair sous forme de variables d'environnement, secrets Secret Manager via la synchronisation GKE Secret Manager, et valeurs en clair ayant l'apparence d'identifiants automatiquement retirées de la spécification du pod).

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement en clair · observer une valeur nommée comme un jeton se transformer en `secretKeyRef` · lire le calendrier de rotation.
**Durée :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques injectées dans le conteneur Fider. (ex. : &#123; NGINX_SERVER_NAME = "_" }) |
| `secret_environment_variables` | `{}` | Oui | Références Secret Manager injectées en tant que variables d'environnement. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Oui | Calendrier de rotation des secrets. (ex. : '2592000s' pour 30 jours) |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création ou la mise à jour d'un secret. (ex. : 30) |

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant provoque l'échec du déploiement). Éinglez le réplica sur votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Puis dans **Update** :

```hcl
environment_variables = {
  LAB_GROUP     = "5"                       # plain config, visible in the pod spec
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/_health"   # sentinel replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Update**. Le secret est ajouté au SecretSync, les Secrets Kubernetes sont mis à jour et le pod est redémarré (rolling update). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<a-b-c-d>.nip.io/_health / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/_health
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Un pod qui est `2/2 Running` constitue en soi une preuve ici : une variable `secretKeyRef` impossible à résoudre empêche un pod de démarrer.

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation entre Secret Manager et Kubernetes s'effectue environ toutes les **120 s**, de sorte qu'en 1 à 2 minutes environ, `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus **en cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom comportant un double souligné (`LAB__KEY`) et observez son rejet par la synchronisation.
- **Messagerie réelle pour Fider.** Remplacez les espaces réservés dans `environment_variables`
  (`EMAIL_SMTP_HOST`, `EMAIL_SMTP_PORT`, `EMAIL_NOREPLY`, ainsi que le nom d'utilisateur et les paramètres TLS exigés par votre
  version de Fider, et `EMAIL_NOEMAIL = "false"`, vers lequel le point d'entrée revient par défaut à
  `true`), et placez le mot de passe SMTP dans `secret_environment_variables`. Vos valeurs sont fusionnées après
  celles du module, elles ont donc la priorité. L'envoi de courriels réels n'a pas été testé dans les tests enregistrés.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exiger d'exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échouera.
- `secret_rotation_period` ne fait pivoter aucun secret — il programme uniquement des notifications.
- Les valeurs renouvelées atteignent le Secret Kubernetes en ~2 minutes mais n'atteignent le **pod** qu'au redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — Backend GKE et cluster (Groupe 6) {#lab-6--gke-backend--cluster-group-6}

> **Objectif :** isoler l'espace de noms Fider avec une NetworkPolicy et ajuster les délais d'arrêt et de déploiement, tout en maintenant le chemin du répartiteur de charge opérationnel.

**Vous allez :** activer la segmentation réseau ; prouver que Fider joint toujours Cloud SQL et que le chemin de la Gateway fonctionne toujours ; ajuster le délai de grâce et le délai d'expiration du déploiement.
**Durée :** 25 min · **Coût :** aucun · **Prérequis / configuration externe :** Multi-Cluster Services nécessite un fleet enregistré ; le service mesh nécessite Cloud Service Mesh — tous deux facultatifs et non requis pour ce lab.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Oui | Active Multi-Cluster Services (MCS) pour l'application. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **Non** | Active l'injection d'Istio service mesh pour l'espace de noms de l'application. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de Service Kubernetes. |
| `workload_type` | `null` | **Non** | Type de charge de travail Kubernetes. (par exemple, 'Deployment' ou 'StatefulSet') |
| `termination_grace_period_seconds` | `60` | Oui | Secondes pendant lesquelles Kubernetes attend après l'envoi de SIGTERM avant de terminer de force le conteneur. (par exemple, 60) |
| `enable_network_segmentation` | `false` | **Non** | Crée des ressources NetworkPolicy Kubernetes pour restreindre le trafic entre les pods. |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE. Laissez vide pour une découverte automatique. |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes pour l'application. Laissez vide pour une génération automatique. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site avec ses disques. Pour le déplacer, effectuez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `session_affinity` | `"ClientIP"` | Oui | Mode d'affinité de session pour le Service Kubernetes. |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes que Terraform attend pour que le déploiement Kubernetes se termine. (par exemple, 1800) |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de démarrer le nouveau). Laissez null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 60      # let in-flight requests finish
deployment_timeout               = 2400    # first boots and big images take time
session_affinity                 = "ClientIP"
service_type                     = "LoadBalancer"
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Crée une NetworkPolicy. 5 à 10 minutes. Pour prouver que la règle ne coupe pas l'accès à la base de données, redémarrez le pod ensuite (`kubectl rollout restart "$WL" -n "$NS"`) : son démarrage exécute `./fider migrate` via le proxy, donc un nouveau pod atteignant `Ready` prouve que Cloud SQL est toujours joignable.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code du module socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# The LB path still works, and a restarted pod migrated and became Ready
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/_health"                          # 200
kubectl rollout status "$WL" -n "$NS" --timeout=600s
kubectl logs -n "$NS" "$WL" -c "$APP" | grep -E "Running database migrations|Handing off"
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 60
```

La règle autorise le trafic à l'intérieur de l'espace de noms, depuis les plages du répartiteur de charge et des sondes de santé de Google, le DNS et l'IP privée de l'instance Cloud SQL (ainsi que le serveur NFS et Redis, que Fider n'utilise pas).

#### Pour aller plus loin {#explore-further-4}

- Démarrez un pod jetable dans un autre espace de noms et essayez d'atteindre Fider directement — cela devrait expirer (timeout) :
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/_health`.
- Lisez les règles de trafic sortant (egress) et notez que la règle Cloud SQL cible la véritable IP privée de l'instance.

#### Points de vigilance {#watch-out-for-4}

- `gke_cluster_name` et `namespace_name` ne sont pas sécurisés pour les mises à jour : les modifier relocalise l'application (et recrée la Gateway et son IP réservée). Si vous deviez les fixer, fixez-les aux valeurs dérivées que vous voyez aujourd'hui (`$CLUSTER`, `$NS`).
- `deployment_strategy` est transmis au module socle et prend effet, bien que sa description indique « Non référencé ». Laissé à `null`, il déduit `RollingUpdate` ici, car aucun NFS n'est monté, ce qui convient à Fider : deux pods se chevauchent brièvement sur la même base de données lors d'une mise à jour. Vérifiez le résultat avec `kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}'`.
- Activer `configure_service_mesh` ou `enable_multi_cluster_service` sans la fonctionnalité de plateforme sous-jacente fait échouer l'apply ou ne fait rien d'utile.

#### Rétablir {#revert-4}

`enable_network_segmentation = false`, `termination_grace_period_seconds = 60`, `deployment_timeout = 1800`.

---


---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** donner à chaque réplica son propre disque de blocs persistant en basculant la charge de travail vers un StatefulSet, et prouver que les données survit à un remplacement de pod.

**Vous allez :** convertir le Deployment en un StatefulSet avec un PVC HDD de 10 Gio · ajouter un Service sans tête (headless) · écrire un fichier marqueur, supprimer le pod, et relire le marqueur depuis le remplaçant.
**Durée :** 35 min · **Coût :** un disque persistant standard de 10 Gio par réplica (conservé jusqu'à ce que vous le supprimiez) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **Non** | Active les modèles de PVC dans la spécification du StatefulSet. Utilise par défaut la logique intégrée du module lorsqu'il est défini sur null. |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille de stockage pour chaque PVC du StatefulSet. (par exemple, '20Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **Non** | Chemin à l'intérieur du pod où le PVC par pod est monté. (par exemple, '/var/lib/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass pour les PVC du StatefulSet. (par exemple, 'standard-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un Service Kubernetes sans tête (headless) pour des entrées DNS stables. Utilise par défaut la logique intégrée du module lorsqu'il est défini sur null. |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre de création des pods dans le StatefulSet. Valeur par défaut 'OrderedReady' lorsqu'il est à null. |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet. Utilise par défaut la logique intégrée du module lorsqu'il est défini sur null. |
| `stateful_fs_group` | `0` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Définir à 0 pour laisser non défini. |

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
stateful_fs_group              = 1000            # Fider runs as root here; the fsGroup matters only for non-root images
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Le formulaire prévient : `workload_type` et `stateful_pvc_enabled` ne sont pas sécurisés pour les mises à jour. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une courte interruption. ~10 minutes. Ensuite :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `App_GKE`*, qui appelle le même code du module socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 1000
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/appdata   # a real block device

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/_health"   # still serving: 200
```

#### Pour aller plus loin {#explore-further-5}

- **Fider n'a pas besoin de ce disque.** Ses données, images téléchargées incluses, se trouvent dans PostgreSQL ; le fichier marqueur est la seule chose présente sur le PVC. Fider n'y écrirait que si vous configuriez également `BLOB_STORAGE = "fs"` et `BLOB_STORAGE_FS_PATH` (Lab 5) — sur un site existant, cela isole les images déjà présentes dans la base de données, ce qui ne fait donc pas partie de ce lab.
- Avec `enable_nfs = true`, essayez `stateful_pvc_mount_path = "/opt/fider/storage"` (le chemin NFS) : le plan échoue — *« A container cannot mount two volumes at one path. »*
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue ainsi que les compagnons de taille/chemin s'ils sont manquants.
- Augmentez `min_instance_count` à 2 : un second pod `$SERVICE-1` ne démarre qu'après que `-0` est Ready (`OrderedReady`) et obtient son **propre** PVC `data-$SERVICE-1` — le stockage par pod n'est pas du stockage partagé (utilisez NFS, Lab 13, pour cela).

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` ne s'applique qu'à la création sur un StatefulSet : le modifier ultérieurement applique un plan vert (apply) et ne change rien.
- Modifier `stateful_pvc_storage_class` ultérieurement n'affecte que les nouveaux PVC ; les disques existants conservent leur classe sans différence dans le plan.
- La classe par défaut `standard-rwo` utilise des SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ; passer l'échelle à zéro **conserve** les PVC.
- Une mise à jour de StatefulSet échoue parfois avec *« Missing Resource Identity After Update »* (un bug du provider). Le changement a généralement abouti : exécutez **Update** à nouveau sans modification ; l'opération se termine.

#### Rétablir {#revert-5}

```hcl
workload_type                  = null       # back to Deployment
stateful_pvc_enabled           = null
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/data"
stateful_pvc_storage_class     = "standard-rwo"
stateful_headless_service      = null
stateful_pod_management_policy = null
stateful_update_strategy       = null
stateful_fs_group              = 0
```

Le StatefulSet est remplacé par un Deployment (`export WL="deploy/$SERVICE"`). **Les PVC ne sont pas supprimés avec le StatefulSet** — supprimez-les pour éviter de payer : `kubectl delete pvc -n "$NS" -l app="$APP"` (ou `kubectl delete pvc data-$SERVICE-0 -n "$NS"`).

---

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** Plafonner la consommation totale de CPU, de mémoire et le nombre d'objets que l'espace de noms peut utiliser, avec un dimensionnement permettant aux déploiements continus (rollouts) normaux de passer.

**Vous allez :** créer un objet ResourceQuota avec une marge de sécurité · lire l'utilisation en direct par rapport à ce quota · constater que le plan (plan) rejette une valeur de mémoire sous forme de nombre entier brut.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée un ResourceQuota Kubernetes dans l'espace de noms de l'application. |
| `quota_cpu_requests` | `""` | Oui | Total des requêtes (requests) de CPU autorisées sur l'ensemble des pods de l'espace de noms. |
| `quota_cpu_limits` | `""` | Oui | Total des limites (limits) de CPU autorisées sur l'ensemble des pods de l'espace de noms. |
| `quota_memory_requests` | `""` | Oui | Total des requêtes de mémoire autorisées sur l'ensemble des pods (doit utiliser un suffixe binaire, ex. « 4Gi »). |
| `quota_memory_limits` | `""` | Oui | Total des limites de mémoire autorisées sur l'ensemble des pods (doit utiliser un suffixe binaire, ex. « 8Gi »). |

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_resource_quota = true
quota_cpu_requests    = "4"       # >= 2x what the app + sidecar + jobs request,
quota_cpu_limits      = "8"       # so a surge pod or a Job can still be admitted
quota_memory_requests = "8Gi"     # binary suffix: "8Gi", never "8"
quota_memory_limits   = "16Gi"
```

Les limites sur le nombre d'objets (`quota_max_pods`, `quota_max_services`, `quota_max_pvcs`) constituent le groupe 0 de ce module et ne sont pas transmises. Le pod de Fider demande par défaut 2 vCPU / 4 Gio (les requêtes sont égales aux limites lorsqu'elles ne sont pas définies), ces valeurs laissent donc de la marge pour un second pod lors d'une mise à jour continue (rolling update).

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.cpu, limits.memory
```

Attendu : `Used` indique que le ou les pods en cours d'exécution — l'application ainsi que le proxy sidecar — se trouvent largement en deçà de `Hard`.

#### Pour aller plus loin {#explore-further-6}

- Définir `quota_memory_requests = "8"` : le plan échoue lors de la validation des variables avant qu'aucun changement ne soit appliqué.
- Réduire le quota juste au-dessus de l'utilisation actuelle (ex. `quota_cpu_requests` égal à la valeur utilisée) et effectuer une modification de version ou `kubectl rollout restart "$WL" -n "$NS"`. Avec une stratégie RollingUpdate, le pod de surtension (surge pod) est refusé (`kubectl get events -n "$NS" | grep -i quota` affiche `exceeded quota`) ; c'est pourquoi le lab dimensionne le quota à environ deux fois l'état stable.

#### Points de vigilance {#watch-out-for-6}

- Le quota comptabilise **chaque** pod de l'espace de noms, y compris les jobs d'initialisation, le CronJob de sauvegarde et les services supplémentaires (Lab 11). Dimensionnez pour le pic, pas pour l'état stable.
- Un quota qui correspond exactement à l'ensemble en cours d'exécution bloque les mises à jour continues (deadlock).

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** Maintenir l'application en service malgré des perturbations volontaires telles que les mises à niveau des nœuds Autopilot, et répartir les réplicas sur plusieurs domaines de pannes.

**Vous allez :** exécuter deux réplicas avec un PDB qui autorise exactement une éviction · ajouter des contraintes de répartition topologique (topology spread constraints) et les observer sur la spécification du pod · découvrir quelles valeurs de PDB bloquent indéfiniment les drains de nœuds.
**Durée :** 20 min · **Coût :** un second pod · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Oui | Crée un PodDisruptionBudget Kubernetes pour limiter l'indisponibilité simultanée des pods. |
| `pdb_min_available` | `"1"` | Oui | Nombre minimal de pods disponibles lors de perturbations volontaires (ex. « 1 », « 50% »). |
| `enable_topology_spread` | `false` | Oui | Ajoute des TopologySpreadConstraints pour répartir uniformément les pods entre les zones. |
| `topology_spread_strict` | `false` | Oui | Si défini sur true, utilise 'DoNotSchedule' lorsque la contrainte ne peut pas être satisfaite (whenUnsatisfiable). |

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

**Update**. Le PDB est mis à jour, le modèle de pod intègre les contraintes de répartition (un rollout est déclenché), et le HPA effectue un passage à 2 réplicas. ~5 à 10 minutes. Sur un StatefulSet (si vous avez conservé le Lab 7), vous pourriez rencontrer l'erreur « Missing Resource Identity » du fournisseur — relancez **Update**.

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

#### Pour aller plus loin {#explore-further-7}

- Définir `pdb_min_available = "50%"` avec `min_instance_count = 1` : `ALLOWED DISRUPTIONS` équivaut à `0` — 50 % d'un réplica s'arrondit à un, de sorte qu'un seul pod ne peut jamais être évincé volontairement.
- Définir `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant tous les réplicas bloquerait définitivement les drains de nœuds.
- `topology_spread_strict = true` avec deux réplicas s'exécute généralement sans problème sur Autopilot ; si le nombre de réplicas dépasse celui des zones, surveillez l'apparition d'événements `FailedScheduling`.

#### Points de vigilance {#watch-out-for-7}

- Un PDB dont le minimum est égal au nombre de réplicas bloque chaque drain et chaque mise à niveau GKE. Conservez une marge.
- `pdb_min_available = "1"` sur un réplica unique autorise zéro perturbation ; c'est pourquoi le module ignore le PDB lorsque `max_instance_count` vaut 1.

#### Rétablir {#revert-7}

```hcl
min_instance_count     = 1
max_instance_count     = 5
pdb_min_available      = "1"
enable_topology_spread = false
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Ajuster les sondes qui déterminent le moment où un pod est démarré, vivant et prêt (ready), et ajouter une surveillance synthétique ainsi que par métriques.

**You will:** configurer les délais des sondes et les observer sur le pod en direct · créer un test de disponibilité (uptime check) ciblant l'hôte par défaut `nip.io` · ajouter une politique d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions de tests de disponibilité) · **Prérequis / configuration externe :** `support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness). |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup). |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité (uptime check). |
| `alert_policies` | voir `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Kubernetes pour Fider. Fider renvoie un code 200 non authentifié sur /_health et exécute automatiquement les migrations de schéma au démarrage. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Kubernetes pour Fider. Fider renvoie un code 200 non authentifié sur /_health. |

**Quels paramètres de sonde sont actifs ici.** Le wrapper transmet `startup_probe` et `liveness_probe` à la configuration de Fider, et le socle construit la sonde de démarrage du pod à partir du premier, ainsi que sa sonde de vivacité, sa sonde de disponibilité (readiness) et le HealthCheckPolicy de la passerelle (Gateway) à partir du second. Les deux utilisent par défaut le protocole HTTP sur le port `/_health` 3000, que Fider sert sans authentification. `health_check_config` et `startup_probe_config` figurent également dans ce formulaire et sont transmis, mais le socle ne les lit pas pour ce module — les modifier ne produit aucun effet.

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
startup_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/_health"
  initial_delay_seconds = 30
  timeout_seconds       = 4
  period_seconds        = 10
  failure_threshold     = 30      # ~5 min: every start runs ./fider migrate first
}
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/_health"   # must return a literal 200
  initial_delay_seconds = 20
  timeout_seconds       = 6
  period_seconds        = 20
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/_health"    # "/" answers 307, which an uptime check counts as a failure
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

**Update**. Le modèle de pod est modifié (déclenchement d'un rollout), un test de disponibilité et une politique d'alerte sont créés. ~5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: initialDelaySeconds 20, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
# startup:            initialDelaySeconds 30, timeoutSeconds 4, periodSeconds 10, failureThreshold 30

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /_health   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, la section **Monitoring → Uptime checks** indique que le test réussit depuis plusieurs régions.

#### Pour aller plus loin {#explore-further-8}

- Le site existe après le déploiement, de sorte que `/` peut répondre 200 aux visiteurs anonymes ; essayez `uptime_check_config.path = "/"` et comparez.
- Provoquez intentionnellement une panne de la sonde de vivacité (`path = "/nope"`) : l'application renvoie 404, le kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds`, et `kubectl get pods` montre la hausse des redémarrages. Rétablissez la situation sans tarder.

#### Points de vigilance {#watch-out-for-8}

- Un test de disponibilité n'est créé que si l'endpoint dispose d'un hôte public stable : un service LoadBalancer avec `reserve_static_ip = true` (sondé en tant que `<ip>.nip.io` via HTTP), un domaine personnalisé ou la passerelle avec `enable_custom_domain = true`. Sur une adresse IP éphémère ou un service ClusterIP, le test est ignoré silencieusement.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont supprimées sans générer d'erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- Un chemin de sonde qui renvoie 3xx ou 204 satisfait le kubelet mais fait échouer la vérification de santé de la passerelle (qui nécessite un code 200 littéral) lorsque vous atteindrez le Lab 19.

#### Rétablir {#revert-8}

```hcl
startup_probe       = { enabled = true, type = "HTTP", path = "/_health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 15, failure_threshold = 30 }
liveness_probe      = { enabled = true, type = "HTTP", path = "/_health", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }
uptime_check_config = { enabled = false, path = "/" }
alert_policies       = []
```

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** exécuter des jobs d'installation ponctuels dans un ordre contrôlé, un CronJob planifié et un service complémentaire (sibling) que l'application joint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'initialisation (avec un remplacement à l'identique du `db-init` par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un service complémentaire `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Kubernetes à exécuter avant le démarrage de l'application. IMPORTANT sur GKE : depends_on_jobs ordonne la **création** des jobs, et non leur **fin d'exécution**. execute_on_apply contrôle également si Terraform ATTEND la fin du job (wait_for_completion), et sa valeur par défaut est ici false, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe, plutôt qu'après la réussite de ce dernier — les deux pods s'exécutent alors en même temps. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas : les jobs d'initialisation s'y terminent avant la création du Service. |
| `cron_jobs` | `[]` | Oui | Tâches de cluster planifiées. |
| `additional_services` | `[]` | **Non** | Services GKE sidecar ou d'assistance déployés aux côtés de Fider. La suppression d'une entrée dotée d'un volume persistant (persistent_volume) entraîne la suppression de ce disque et de ses données. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
initialization_jobs = [
  {                                   # optional: replaces the built-in db-init with an equal job
    name             = "db-init"
    description      = "Creates the Fider PostgreSQL database and role (idempotent)"
    image            = "postgres:15-alpine"
    script_path      = "../Fider_Common/scripts/db-init.sh"   # resolved from the foundation's directory
    execute_on_apply = true
    timeout_seconds  = 600
    max_retries      = 3
  },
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

**Mise à jour**. Nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, et un déploiement progressif (rollout) de l'application (qui gagne `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. Environ 8 minutes.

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
kubectl run nginx-test -n "$NS" --rm -it --image=curlimages/curl --restart=Never -- \
  curl -s -o /dev/null -w '%{http_code}\n' "http://$SERVICE-nginx:80"        # 200
```

#### Explorer plus en détail {#explore-further-9}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` force Terraform à attendre la **fin d'exécution**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → chaîné → profond). Un cinquième niveau ou un cycle provoque l'échec du plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Les jobs que vous listez dans `initialization_jobs` s'exécutent **en parallèle** des éléments intégrés `db-init` et `fider-first-admin`. Un job portant le même nom **remplace** l'élément intégré, il doit donc effectuer la même tâche.
- Le schéma de Fider n'est pas créé par un job : chaque démarrage de pod exécute `./fider migrate`, aucun job n'a donc besoin de migrer Fider.
- L'image de Fider ne contient pas Python ; le service complémentaire est appelé à partir d'un pod jetable `curl` à la place.
- Les jobs ne sont recréés que lorsque leur définition ou le script monté change ; un apply sans modification laisse les jobs terminés tranquilles.
- Les pods complémentaires comptent pour une ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Revenir en arrière {#revert-9}

```hcl
initialization_jobs = []      # empty restores the Fider configuration's default db-init
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** activer Binary Authorization pour cette application, observer son fonctionnement, et comprendre comment sont configurés le pipeline Cloud Build déclenché par GitHub et le pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre de cluster ainsi que la politique du projet ; constater que la politique par défaut ne bloque rien ; parcourir les paramètres de CI/CD et de Cloud Deploy.
**Durée :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un jeton d'accès personnel GitHub (Personal Access Token, `repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur (trigger) Cloud Build pour un déploiement automatique depuis GitHub. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub. |
| `github_token` | `""` | Oui | Jeton d'accès personnel GitHub pour l'authentification Cloud Build. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée du déclencheur — branches, fichiers, etc. |
| `enable_cloud_deploy` | `false` | **Non** | Fasse basculer la CI/CD vers un pipeline Cloud Deploy géré. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Étapes du pipeline de promotion Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les vérifie et que la politique du projet exige des attestations. Ces deux éléments sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` correspond au groupe 0 de ce module et n'est pas transmis, la valeur par défaut du socle, `ALWAYS_ALLOW`, s'applique donc : toutes les images s'exécutent.

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour** (le formulaire prévient : modification non sécurisée). Attendez-vous à ce que l'attestateur, la note et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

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

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations **et** que le cluster vérifie les images. Ces deux éléments sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et s'appliquent ensuite à chaque pod du cluster.

#### Guide d'utilisation de la CI/CD (en lecture seule, sauf si vous disposez d'un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un jeton, vous définiriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, envoyez un commit (push) et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par étape ; les promotions vers `prod` attendent une approbation.

#### Explorer plus en détail {#explore-further-10}

- Lisez le champ `defaultAdmissionRule` de la politique exportée et notez que son durcissement (`REQUIRE_ATTESTATION`, `ALWAYS_DENY`) n'est pas disponible depuis le formulaire de ce module ; cela bloquerait toutes les charges de travail du projet.

#### Points de vigilance {#watch-out-for-10}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur de CI/CD est refusé au moment du plan — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms par étape.

#### Revenir en arrière {#revert-10}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Monter le partage NFS partagé, prouver que les fichiers survit au remplacement d'un pod et comprendre pourquoi Fider n'en tire aucun avantage.

**Vous allez :** activer le partage sur un chemin de lab · écrire, redémarrer, lire · confirmer que Fider n'y écrit rien.
**Temps :** 20 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Monte le volume NFS partagé dans le conteneur. Laissez à FALSE. Fider stocke les pièces jointes dans POSTGRES par défaut et ce module ne le bascule jamais en mode système de fichiers, de sorte que le partage ne reçoit rien. Confirmé en direct le 2026-09-12 : le partage est bien réel et monté (10.0.0.2:/share/fider-gkedemo1a2b3c4d, nfs4, 9,8 Go sur /opt/fider/storage) et VIDE, tandis que le conteneur ne possède AUCUNE variable BLOB_STORAGE. Le mode système de fichiers de Fider existe mais est piloté par BLOB_STORAGE et BLOB_STORAGE_FS_PATH (tous deux présents dans les chaînes du binaire livré, mais AUCUN n'est défini par ce module). Fider revient donc à son comportement par défaut qui consiste à stocker les objets binaires (blobs) dans POSTGRES, ce que confirment ses propres migrations au démarrage (create_blob_table.sql, migrate_to_blobs.sql, attachments.sql ont tous été exécutés). Résolu délibérément en désactivant le point de montage plutôt qu'en configurant BLOB_STORAGE=fs : Postgres est déjà provisionné et sauvegardé par la plateforme, le comportement par défaut de Fider est sql, les pièces jointes sur un tableau de suggestions sont de petite taille, et basculer un déploiement EXISTANT en mode système de fichiers rendrait inaccessible chaque objet binaire déjà présent dans la base de données. La désactivation supprime également une dépendance dure au démarrage : le montage NFS est établi avant l'exécution du point d'entrée, ce qui fait qu'un serveur NFS inaccessible ou à court de capacité ferait échouer le conteneur au démarrage sans aucun bénéfice. |
| `nfs_mount_path` | `"/opt/fider/storage"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté, lorsque enable_nfs est activé. N'a de sens que si BLOB_STORAGE=fs et BLOB_STORAGE_FS_PATH sont ÉGALEMENT définis via environment_variables — ce module ne définit ni l'un ni l'autre, donc par défaut rien n'est écrit ici. Confirmé en direct le 2026-09-12 : le partage est bien réel et monté (10.0.0.2:/share/fider-gkedemo1a2b3c4d, nfs4, 9,8 Go sur /opt/fider/storage) et VIDE, tandis que le conteneur ne possède AUCUNE variable BLOB_STORAGE. Le mode système de fichiers de Fider existe mais est piloté par BLOB_STORAGE et BLOB_STORAGE_FS_PATH (tous deux présents dans les chaînes du binaire livré, mais AUCUN n'est défini par ce module). Fider revient donc à son comportement par défaut qui consiste à stocker les objets binaires (blobs) dans POSTGRES, ce que confirment ses propres migrations au démarrage (create_blob_table.sql, migrate_to_blobs.sql, attachments.sql ont tous été exécutés). |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une machine virtuelle GCE NFS existante. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la machine virtuelle GCE NFS intégrée (inline). (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs      = true
nfs_mount_path  = "/srv/shared"        # a lab path; Fider never writes here
nfs_volume_name = "lab-nfs-vol"
```

**Pourquoi la configuration de référence a cette option désactivée.** Fider stocke les images téléchargées sous forme de blobs dans PostgreSQL à moins que `BLOB_STORAGE` (et, pour le système de fichiers, `BLOB_STORAGE_FS_PATH`) ne soient définis, et ce module ne définit ni l'un ni l'autre. Le test du 2026-09-12 a constaté que le partage était monté sur `/opt/fider/storage` et **vide**, puis l'a désactivé ; cela a supprimé un volume, un point de montage ainsi que les jobs de configuration et de nettoyage NFS du socle.

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour**. Le modèle de pod change ; avec NFS monté, la stratégie inférée devient **Recreate**, de sorte que l'ancien pod s'arrête avant que le nouveau ne démarre. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

# Fider itself wrote nothing to the share
kubectl exec -n "$NS" "$WL" -c "$APP" -- ls -A /srv/shared              # only marker.txt
kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'   # Recreate
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

#### Pour aller plus loin {#explore-further-11}

- Créez une publication dans Fider, puis listez à nouveau le partage : il ne contient toujours que votre marqueur — la publication se trouve dans PostgreSQL.
- Après le retour arrière, la stratégie inférée redevient `RollingUpdate` — vérifiez `.spec.strategy.type`.

#### Points de vigilance {#watch-out-for-11}

- Montez le partage là où l'application **écrit réellement**. Un montage sur un mauvais chemin vous donne un partage sain et vide tandis que les données restent sur le disque éphémère du pod — seule une séquence écriture–redémarrage–lecture le prouve.
- Les stockages basés sur des verrous (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; utilisez plutôt un disque par pod (Lab 7) pour ces cas-là.

#### Rétablir {#revert-11}

```hcl
enable_nfs      = false
nfs_mount_path  = "/opt/fider/storage"
nfs_volume_name = "nfs-data-volume"
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) du serveur NFS.

---


---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** Provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur applicatif non-root et le chiffrer avec une clé gérée par le client.

**Vous allez :** créer un bucket `assets` avec le versionnement activé · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Temps :** 30 min · **Coût :** faible (stockage dans un bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | voir `variables.tf` | **Non** | Configurations des buckets Cloud Storage. |
| `gcs_volumes` | `[]` | **Non** | Volumes GCS Fuse montés via CSI dans le conteneur. |
| `manage_storage_kms_iam` | `false` | **Non** | Lorsque défini sur true, active le chiffrement CMEK sur les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Lorsque défini sur true, active le chiffrement CMEK sur le dépôt Artifact Registry. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé en mode intégré (inline). Dans un déploiement basé sur un socle, Services_GCP fournit un registre Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur de 30 jours définie par Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images peuvent être supprimées d'Artifact Registry. (ex. : 30)  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé en mode intégré (inline). Dans un déploiement basé sur un socle, Services_GCP fournit un registre Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur de 30 jours définie par Services_GCP. |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },            # keep the module's default bucket
  { name_suffix = "assets", versioning_enabled = true },   # -> gs://gcs-<SERVICE>-assets
]
gcs_volumes = [{
  name       = "assets"                # matches name_suffix, so bucket_name is derived
  mount_path = "/srv/gcs"
  readonly   = false
  # mount_options REPLACES the defaults, so restate them. Fider runs as root here
  # (the wrapper image sets USER root), so no uid/gid options are needed
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne sont pas de type update-safe). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le conteneur d'accompagnement (sidecar) Fuse. Environ 8 minutes.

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

L'écriture doit atteindre le **bucket**, et non pas seulement réussir dans le conteneur — la dernière commande le prouve.

#### Pour aller plus loin {#explore-further-12}

- `id` dans le pod indique `uid=0(root)`, ce qui explique pourquoi l'écriture fonctionne sans options de propriété. Une image non-root nécessiterait les options `uid=<N>`, `gid=<N>`, `file-mode` et `dir-mode` correspondant au processus qui écrit — le pilote GKE Fuse ne configure pas de propriétaire accessible en écriture par défaut.
- Fider ne lit jamais ce bucket ; il s'agit d'une démonstration du mécanisme.
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache de statistiques (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` n'est **pas** update-safe et `force_destroy` a pour valeur par défaut `true` : supprimer une entrée entraîne la suppression du bucket **avec son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` ainsi que les durées de vie (TTL) du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé gère sa propre politique.
- Un chemin de montage GCS ne doit pas être identique au chemin de montage PVC (vérification au moment de la planification).

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = [{ name_suffix = "data" }]   # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

---


---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** pointer l'application vers un serveur Redis et comprendre exactement quelles variables le module injecte, avec et sans mot de passe.

**Vous allez :** modifier le port Redis · définir `redis_auth` et observer `REDIS_URL` disparaître et `REDIS_AUTH` apparaître en tant que secret.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun. Fider n'utilise pas Redis, ce lab se contente donc d'inspecter la configuration injectée ; avec `redis_host` vide, le module utilise l'adresse IP de la VM du serveur NFS partagé, qui exécute Redis.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | Oui | Active Redis. Fider fonctionne uniquement avec Postgres et ne consommez pas Redis ; laissez sur false. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis. Laissez vide pour utiliser l'IP du serveur NFS. |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis (par ex. « 6379 »). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification du serveur Redis. Laissez vide si aucun n'est requis. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc la construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true
redis_port   = "6380"                      # visible change in the pod env
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Le secret explicit-secrets est mis à jour et le pod fait l'objet d'un retour arrière (roll). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

Comparez avec la ligne de base (`enable_redis = false`), où aucune variable `REDIS_*` n'existe. Avec `enable_redis = true` et sans mot de passe, `REDIS_URL=redis://<nfs-ip>:6379` serait présent et `REDIS_AUTH` absent. Fider n'en lit aucun.

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = false` : toutes les variables `REDIS_*` disparaissent. C'est le paramètre approprié pour Fider, et c'est la valeur par défaut.
- Pointez `redis_host` vers l'adresse IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`) pour utiliser un Redis managé.

#### Points de vigilance {#watch-out-for-13}

- Une application qui lit `REDIS_URL` doit la construire elle-même une fois que `redis_auth` est défini, car le module cesse de composer une URL afin d'éviter d'y inclure le mot de passe.
- Pointer `redis_host` vers une adresse inexistante se déploie sans erreur et ne provoque d'échec qu'au sein de l'application. Lorsque la segmentation du réseau (lab 6) est activée, la NetworkPolicy autorise le trafic sortant vers l'hôte Redis configuré.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
redis_port   = "6379"
redis_auth   = ""
```

---


---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** étendre la base de données PostgreSQL de Fider avec une extension, exposer sa connexion sous des noms de variables d'environnement supplémentaires, et effectuer une rotation de son mot de passe sans perturber Fider.

**Vous allez :** installer `pg_trgm` ; ajouter des alias `FIDER_DB_*` ; activer la rotation automatique et exécuter une rotation de bout en bout.
**Durée :** 40 min · **Coût :** faible (un job Cloud Run et un déclencheur Eventarc pour la rotation) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL. Fider nécessite PostgreSQL 15+ (par ex. « POSTGRES_15 »). |
| `application_database_name` | `"fider"` | Oui | Nom de la base de données PostgreSQL pour Fider (par ex. « fider »). REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles dérivent le nom réel de la base de données uniquement à partir du NOM DU SERVICE (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservé pour des raisons de compatibilité et INERTE : le modifier ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"fider"` | Oui | Utilisateur PostgreSQL pour Fider (par ex. « fider »). REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles dérivent l'utilisateur réel uniquement à partir du NOM DU SERVICE (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé pour des raisons de compatibilité et INERTE : le modifier ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Plage valide : 16 à 64 (par ex. 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données conserve l'ancienne, et l'ancienne version est détruite, ce qui rend tout retour arrière impossible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Il ne s'agit PAS du même comportement que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de la longueur ne comporte aucune étape de propagation. Définissez-la une seule fois, lors du premier déploiement. |
| `enable_postgres_extensions` | `false` | Oui | Active l'installation d'extensions PostgreSQL après le provisionnement. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer. |
| `enable_mysql_plugins` | `false` | Oui | Active les plugins MySQL. Non utilisé par Fider (PostgreSQL uniquement). |
| `mysql_plugins` | `[]` | Oui | Plugins MySQL. Non utilisé par Fider. |
| `enable_auto_password_rotation` | `false` | Oui | Active la rotation automatique du mot de passe de l'utilisateur de la base de données. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après la rotation du mot de passe avant de redémarrer les pods GKE (par ex. 90). |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le mot de passe de la base de données. |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'utilisateur de la base de données. |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le port de la base de données. |

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_postgres_extensions     = true
postgres_extensions            = ["pg_trgm"]   # a demonstration: Fider needs no extension
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
db_host_env_var_name           = "FIDER_DB_HOST_ALIAS"
db_port_env_var_name           = "FIDER_DB_PORT_ALIAS"
db_user_env_var_name           = "FIDER_DB_USER_ALIAS"
db_password_env_var_name       = "FIDER_DB_PASSWORD_ALIAS"
db_name_env_var_name           = "FIDER_DB_NAME_ALIAS"
```

Fider lit une variable `DATABASE_URL`, que le point d'entrée compose au démarrage à partir de `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_NAME` et `DB_PASSWORD` ; les alias ne concernent que d'autres éléments que vous exécutez dans le pod. `database_type` doit rester sur PostgreSQL — une vérification au moment du plan rejette les moteurs MySQL.

#### Étape 2 — Appliquer {#step-2--apply-14}

Crée le job des extensions, le job de rotation `<service>-pw-rotator`, le déclencheur Eventarc `<service>-pw-rot-trigger`, et redéploie Fider avec les variables d'environnement d'alias. 8 à 15 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Extensions: the Fider image has no psql, so read the extensions job's log
kubectl logs -n "$NS" job/"$SERVICE"-db-extensions --all-containers | tail -20
# Aliases equal the standard variables
kubectl exec -n "$NS" deploy/"$SERVICE" -c "$APP" -- sh -c 'echo "$DB_HOST=$FIDER_DB_HOST_ALIAS $DB_NAME=$FIDER_DB_NAME_ALIAS $DB_USER=$FIDER_DB_USER_ALIAS"'
# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

Exécutez maintenant une rotation de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version, the old one DISABLED

# The Kubernetes Secret follows within ~2 minutes; compare fingerprints, not values
sleep 150
for s in $(kubectl get secret -n "$NS" -o name); do
  kubectl get "$s" -n "$NS" -o jsonpath='{.data.DB_PASSWORD}' 2>/dev/null | base64 -d | sha256sum | sed "s|-|$s|"; done | grep -v e3b0c442
gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT" | sha256sum

# Restart Fider so it reads the new password, then check it reconnects
kubectl rollout restart deploy/"$SERVICE" -n "$NS" && kubectl rollout status deploy/"$SERVICE" -n "$NS" --timeout=900s
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/_health"                          # 200
```

Le point d'entrée reconstruit `DATABASE_URL` à partir de `DB_PASSWORD` à chaque démarrage et exécute `./fider migrate` avant de traiter les requêtes, si bien qu'un pod redémarré atteignant `Ready` prouve qu'il s'est connecté avec le mot de passe mis en rotation. Connectez-vous et ouvrez également un message/post.

#### Pour aller plus loin {#explore-further-14}

- Observez les lignes de journal de redémarrage `DATABASE_URL: loopback proxy TCP (127.0.0.1:5432)` et `Running database migrations: ./fider migrate` avec `kubectl logs -n "$NS" deploy/"$SERVICE" -c "$APP" | head -40`.
- Testez `postgres_extensions = ["not_a_real_ext"]` et lisez le journal du job d'extensions pour voir un échec signalé clairement.

#### Points de vigilance {#watch-out-for-14}

- **Redémarrage après une rotation.** Le pod en cours d'exécution conserve le mot de passe avec lequel il a démarré ; une fois l'ancien mot de passe désactivé, de nouvelles connexions à la base de données provenant de ce pod peuvent échouer jusqu'à son redémarrage.
- **Ne modifiez pas `database_password_length` sur un déploiement en cours d'exécution.** Cela écrit un nouveau mot de passe dans Secret Manager tandis que la base de données conserve l'ancien, et l'ancienne version du secret est détruite — les connexions à la base de données échouent jusqu'à ce que le job de configuration de la base de données soit réexécuté. La rotation (décrite ci-dessus) est la méthode prise en charge pour modifier le mot de passe.
- `application_database_name` / `application_database_user` ne modifient rien ; la base de données et l'utilisateur sont toujours nommés d'après le service (`printenv DB_NAME` indique le vrai nom). Les deux valeurs parviennent à la configuration de Fider, dont le point d'entrée utilise `fider` uniquement si `DB_NAME`/`DB_USER` sont absents.
- `database_type = "NONE"` nécessiterait également `enable_cloudsql_volume = false` (une règle applicable au moment du plan), et Fider ne peut pas fonctionner sans PostgreSQL — tout ce qu'il stocke s'y trouve.

#### Rétablir {#revert-14}

`enable_postgres_extensions = false`, `postgres_extensions = []` (l'extension installée demeure dans la base de données — sans conséquence), `enable_auto_password_rotation = false` (le job et le déclencheur sont supprimés ; le mot de passe actuel reste valide), les cinq variables `db_*_env_var_name` reviennent à `""`.

---


---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** planifier l'exportation de la base de données, effectuer une sauvegarde à la demande et restaurer un fichier de sauvegarde dans la base de données.

**Vous allez :** modifier le planning et la rétention du CronJob de sauvegarde · lancer un export immédiat et trouver le fichier dans le bucket de sauvegarde · apprendre quel fichier une restauration lit.
**Temps :** 25 min · **Coût :** faible (stockage du bucket de sauvegarde) · **Prérequis / configuration externe :** aucun. Une restauration nécessite un dump préparé par vos soins dans `gs://gcs-<SERVICE>-backups/` ; Fider ne fournit aucun exemple de dump.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'il fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Planning Cron pour les sauvegardes automatisées de la base de données (ex. '0 2 * * *'). |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde (ex. 7). |
| `enable_backup_import` | `false` | **Non** | Déclenche un job unique d'import de base de données lors du déploiement. |
| `backup_source` | `"gcs"` | Oui | Laisser sur `gcs` : sur GKE, l'import lit uniquement le bucket de sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde. |
| `backup_uri` | `""` | **Non** | Non utilisé. L'import lit `backup_file`, un nom de fichier dans le bucket de sauvegardes. |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

**Restauration (lue à partir du code, non exécutée sur ce module).** Une sauvegarde ne s'applique qu'à une base de données **vide** ; sur un site qui contient des données, l'import s'arrête et ne modifie rien. Effectuez donc un second déploiement avec d'autres `application_name` et `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom de fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis configurez `enable_backup_import = false`. Les images importées de Fider se trouvent également dans la base de données.

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mise à jour**. Le planning du CronJob et le paramètre de rétention du job de sauvegarde sont mis à jour. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"            # a new timestamped export
```

#### Étape 4 — Désactiver l'import {#step-4--switch-the-import-off}

Si vous aviez activé l'import, désactivez-le à nouveau :

```hcl
enable_backup_import = false
```

#### Pour aller plus loin {#explore-further-15}

- Téléchargez l'export que vous venez de réaliser (`gcloud storage cp gs://gcs-$SERVICE-backups/<file> .`) et examinez son contenu : les paramètres du site, les utilisateurs, les publications, les votes et la table des objets (blob) contenant les images téléchargées s'y trouvent tous. Pour le restaurer, copiez-le vers `gs://gcs-$SERVICE-backups/backup.sql`.

#### Points de vigilance {#watch-out-for-15}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"* (contient déjà … tables, la sauvegarde n'a donc pas été restaurée) et la mise à jour échoue. Définissez `enable_backup_import = false` et mettez à jour à nouveau.
- Supprimez votre Job manuel ensuite : `kubectl delete job lab-export-now -n "$NS"`.

#### Annuler {#revert-15}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---


---

### Lab 18 — Scripts SQL personnalisés (Group 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** exécuter vos propres scripts SQL, dans un ordre garanti, sur la base de données de l'application pendant le déploiement.

**Vous allez :** préparer deux scripts dont l'ordre importe · les exécuter en tant qu'utilisateur de l'application · lire les logs du job prouvant l'ordre d'exécution.
**Temps :** 20 min · **Coût :** négligeable · **Prérequis / configuration externe :** un bucket GCS que vous créez (Étape 1). Le module accorde au compte de service de la charge de travail un accès en lecture à ce bucket.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'il fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés à partir d'un bucket GCS. |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL personnalisés. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin pour les scripts SQL dans le bucket GCS. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur racine de la base de données. |

#### Étape 1 — Configurer {#step-1--configure-16}

Préparez deux scripts où `02` échoue s'il s'exécute avant `01` :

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

**Mise à jour** (avertissement sur `enable_custom_sql_scripts`). Une attribution IAM sur le bucket et le job de scripts sont créés. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-16}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

#### Pour aller plus loin {#explore-further-16}

- Ajoutez `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) et modifiez un script quelconque afin que le job soit recréé ; le compteur augmente à chaque exécution car `02` n'est pas idempotent — concevez de vrais scripts pour qu'ils puissent être réexécutés sans risque.
- `custom_sql_scripts_use_root = true` et un script `CREATE EXTENSION IF NOT EXISTS pg_trgm;` montrent dans quels cas le compte root est nécessaire.

#### Points de vigilance {#watch-out-for-16}

- Les scripts s'exécutent dans l'ordre alphabétique des **noms de fichiers** ; préfixez-les par `01-`, `02-`…
- Les scripts doivent exister avant la mise à jour ; un préfixe manquant fait en sorte que le job ne trouve rien.

#### Annuler {#revert-16}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le bucket préparé (la Tâche 6 le liste également) : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Accès et mise en réseau (Group 19) {#lab-19--access--networking-group-19}

> **Objectif :** diffuser l'application en HTTPS via le répartiteur de charge mondial (global load balancer) de l'API Gateway — avec un certificat `nip.io` sans configuration ou votre propre domaine — et contrôler son IP statique.

**Vous allez :** consulter le Gateway déjà déployé par le socle (`enable_custom_domain = true`, sans domaine) · vérifier le certificat géré et consulter `https://<a-b-c-d>.nip.io` · constater que la sonde de santé du Gateway reflète la sonde de vivacité · passer à votre propre domaine · comprendre l'effet du renommage de l'IP statique.
**Temps :** 40 min (l'émission du certificat représente la majeure partie) · **Coût :** un équilibreur de charge d'application externe mondial et une IP statique mondiale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'il fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Tags réseau appliqués aux nœuds et pods GKE. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les tags de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Provisionne un Ingress Kubernetes pour le routage de domaines personnalisés. |
| `application_domains` | `[]` | **Non** | Noms de domaine personnalisés pour l'Ingress. |
| `reserve_static_ip` | `true` | Oui | Provisionne une IP externe statique mondiale pour l'équilibreur de charge. |
| `static_ip_name` | `""` | **Non** | Nom de l'adresse IP statique. Laisser vide pour une génération automatique. |

#### Étape 1 — Configurer {#step-1--configure-17}

Le socle dispose déjà de ces valeurs, le chemin `nip.io` ne nécessite donc aucune mise à jour — passez directement à l'étape 3 :

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

Pour utiliser votre propre domaine à la place, définissez `application_domains = ["feedback.example.com"]` et, après l'apply, créez un enregistrement `A` pointant vers l'IP du Gateway. Vérifiez ensuite l'élément `GKE_SERVICE_URL` du pod : Fider construit les liens et les URL des ressources à partir de `BASE_URL`, que le point d'entrée y copie. S'il ne mentionne pas votre domaine, configurez également `environment_variables = { BASE_URL = "https://feedback.example.com" }` (Lab 5) — un `BASE_URL` désignant un autre hôte que celui consulté par les utilisateurs laissera les pages sans style. Le chemin du domaine n'a pas été testé dans le test réutilisé.

#### Étape 2 — Appliquer {#step-2--apply-17}

Uniquement pour la variante avec domaine personnalisé : **Update**, ~10 minutes, puis jusqu'une heure pour le certificat (il reste `PROVISIONING` tant que le DNS ne pointe pas vers le Gateway). Le socle a déjà créé l'IP mondiale `$SERVICE-gateway-ip`, le Gateway `$PREFIX-gateway`, le HTTPRoute `$PREFIX-route`, un `HealthCheckPolicy`, un `GCPBackendPolicy`, ainsi que les objets Certificate Manager `$SERVICE-cert-nipio` / `$SERVICE-cert-map`.

#### Étape 3 — Vérifier {#step-3--verify-17}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors liveness_probe
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /_health

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/_health"   # 200
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"   # the home page: the site exists, so no redirect to /signup
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'   # https://<a-b-c-d>.nip.io
```

Un nouveau Gateway peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et l'obtention du certificat prend généralement 10 à 60 minutes. Ne diagnostiquez pas le module pendant cette période.

#### Pour aller plus loin {#explore-further-17}

- **Confirmer qu'il n'y a pas de deuxième entrée.** `kubectl get svc "$SERVICE" -n "$NS"` affiche désormais `ClusterIP` avec `EXTERNAL-IP <none>` : lorsque le Gateway est actif, un paramètre `LoadBalancer` est créé sous la forme `ClusterIP`, de sorte que rien n'atteint les pods contournant IAP ou Cloud Armor. L'ancienne IP L4 est libérée lorsque vous activez le Gateway, et une nouvelle lui est attribuée si vous le désactivez à nouveau. `NodePort` n'est pas converti et ses ports de nœud ne se trouvent pas derrière le Gateway — évitez-le avec IAP ou Cloud Armor.
- Le Gateway étant actif, ajoutez `uptime_check_config = { enabled = true, path = "/_health" }` (Lab 10) : le test sonde `https://<a-b-c-d>.nip.io`.
- **Renommage de l'IP statique (non update-safe) :** `static_ip_name = "lab-gke-ip"` réadresse le Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat et nouveau `GKE_SERVICE_URL`, de sorte que l'élément `BASE_URL` de Fider suit lors du redémarrage du pod. Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Configurez `network_tags = ["lab-tag", "nfsserver"]` et vérifiez que rien ne change (`kubectl get nodes -o wide` ne montre aucun nouveau tag, NFS est toujours monté).

#### Points de vigilance {#watch-out-for-17}

- Désactiver le Gateway (`enable_custom_domain = false`, avec Cloud Armor et IAP également désactivés) modifie l'adresse publique en une IP de LoadBalancer régionale. `GKE_SERVICE_URL`, et avec lui l'élément `BASE_URL` de Fider, devient alors une adresse `http://` sur cette IP — vérifiez-la dans le pod avant de vous y fier. Mettez à jour les enregistrements DNS et les favoris en conséquence.
- Utilisez la forme **avec tiret** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points se résout également mais ne possède pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP du Gateway.

#### Annuler {#revert-17}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

Ce sont les valeurs par défaut : le Gateway est conservé. Si vous avez utilisé votre propre domaine, le supprimer de `application_domains` ramène le certificat à l'hôte `nip.io` ; supprimez tout enregistrement DNS ainsi que toute surcharge `BASE_URL` que vous auriez créée.

---


---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** exiger une connexion Google, limitée à des utilisateurs ou des groupes désignés, avant d'accéder à l'application.

**Ce que vous allez faire :** créer un client OAuth · activer l'IAP sur le backend du Gateway · observer une requête anonyme redirigée vers la connexion Google et la réussite d'une session de navigateur autorisée.
**Durée :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement, la création programmatique est dépréciée) ; le Gateway actif (celui de la base de référence de `enable_custom_domain = true`) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les vérifications au moment du plan de l'étape 2 s'activent sans elle.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Active l'Identity-Aware Proxy pour l'authentification des identités Google. |
| `iap_authorized_users` | `[]` | Yes | Utilisateurs autorisés à accéder via l'IAP (par ex. ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Yes | Groupes Google autorisés à accéder via l'IAP. |
| `iap_oauth_client_id` | `""` | Yes | ID client OAuth 2.0 pour le service backend IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_oauth_client_secret` | `""` | Yes | Secret client OAuth 2.0 pour l'IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_support_email` | `""` | Yes | Adresse e-mail du support affichée sur l'écran de consentement OAuth pour l'IAP. Non affichée dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs et services → Écran de consentement OAuth** : configurez-le (type *Interne* si votre projet est dans une organisation, sinon *Externe*), avec votre adresse e-mail de support.
2. **APIs et services → Identifiants → Créer des identifiants → ID client OAuth**, type **Application Web**. Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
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
iap_support_email       = "<your-email>"
```

Essayez d'abord **sans** l'ID client/secret : le plan échoue avec le message *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* — ainsi que la vérification associée pour une identité autorisée. Renseignez-les ensuite et faites **Update** (mettre à jour). Environ 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

*Vérifié sur `App_GKE`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/_health"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion, vous accédez à Fider. Un utilisateur ne figurant pas sur la liste voit s'afficher une page d'accès refusé par l'IAP.

#### Pour aller plus loin {#explore-further-18}

- Essayez `enable_cdn = true` avec l'IAP activé : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."*

#### Points de vigilance {#watch-out-for-18}

- L'IAP est une connexion Google placée devant Fider ; la propre connexion de Fider s'applique toujours derrière.
- L'IAP protège uniquement le chemin du **Gateway**. Lorsque le Gateway est actif, un service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de seconde adresse (voir le lab 19 *Explore further*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière l'IAP — ne les combinez pas.
- Le rôle d'accès à l'IAP est accordé au niveau du **projet**, il ouvre donc également d'autres applications protégées par l'IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisation vide est refusée au moment du plan plutôt que de bloquer l'accès à tout le monde.

#### Rétablir {#revert-18}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` vers `https://$HOST/_health` renvoie à nouveau 200. Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

---


---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le taux des clients, et observer précisément ce que fait `enable_cdn` sur GKE.

**Ce que vous allez faire :** activer Cloud Armor (ce qui active le Gateway avec un certificat `nip.io` même sans le lab 19) · trouver la politique associée au service backend du Gateway · observer les sondes SQLi/XSS passer de 200 à 403 · activer le CDN hors bande.
**Durée :** 35 min (propagation des règles ~5–10 min) · **Coût :** une politique Cloud Armor (frais mensuels et par règle) et l'équilibreur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Associe une politique de sécurité Cloud Armor au backend GKE Ingress. |
| `admin_ip_ranges` | `[]` | Yes | Plages CIDR IP autorisées pour l'accès administratif. |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Yes | **Non appliqué.** Lorsque Armor est actif, le module crée et associe toujours son propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune politique n'est associée. |
| `enable_cdn` | `false` | Yes | Active Cloud CDN sur le backend GKE Ingress. |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Update** (avertissement : `enable_cloud_armor` n'est pas sécurisé pour les mises à jour). Le Gateway de la base de référence est réutilisé ; la politique est créée et associée à son service backend. Environ 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-19}

*Vérifié sur `App_GKE`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/_health"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/_health?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/_health?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

Activez le CDN vous-même (le module ne le peut pas), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-19}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/_health"; done | sort | uniq -c`) — dès que la règle basée sur le débit se déclenche, les réponses basculent vers `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles du WAF.

#### Points de vigilance {#watch-out-for-19}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre au module est toujours associée.
- Armor protège uniquement le Gateway. Une adresse IP L4 externe restante sur le service (lab 19 *Explore further*) n'est pas protégée.
- Un paramètre CDN que vous ajoutez hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors de la réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-19}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La politique est dissociée et supprimée ; le Gateway reste, car `enable_custom_domain = true` constitue la base de référence.

---

<!-- translated-from: docs/labs/Fider_GKE.md @ ce7fdd13 sha256:224fc6dfdeb2 -->

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module crée — ou refuse honnêtement de créer — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé ou non.
**Durée :** 15 min · **Coût :** volume Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien en externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Applique les périmètres VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si défini sur vrai (true), les violations VPC-SC sont journalisées mais pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la stratégie Access Context Manager VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP. |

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

**Mise à jour** (avertissement sur `enable_audit_logging`). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-20}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

curl -s "$URL/_health" >/dev/null       # generate traffic, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-20}

- Dans **IAM et administration → Journaux d'audit** (IAM & Admin → Audit Logs), consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violations avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-20}

- Les configurations d'audit sont **globales au projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux du mode simulation (dry-run) peut perturber simultanément les tirages d'images, le proxy Cloud SQL et les lectures Secret Manager.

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

2. **Mettre à l'échelle** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, de sorte que la mise à l'échelle est une modification de configuration, et non un `kubectl scale` manuel (une modification manuelle est remplacée par le HPA ou le apply suivant). Le HPA ne réduit jamais la taille en dessous de 1 réplica, donc `min_instance_count = 0` ne parque pas l'application ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; une nouvelle image est compilée (build) et les pods sont remplacés lors d'une mise à jour continue (rolling update, aucun NFS n'est monté), chaque nouveau pod exécutant `./fider migrate` avant de traiter du trafic.

4. **Redémarrer les pods** pour prendre en compte des secrets pivotés ou une image repoussée :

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

6. **Relancer un job de configuration de base de données** (par exemple après un changement manuel de mot de passe) en le recréant à partir de sa définition :

   ```bash
   kubectl get job "$SERVICE-db-create" -n "$NS" -o json \
     | python3 -c "import json,sys; j=json.load(sys.stdin); m=j['metadata']; [m.pop(k,None) for k in ('uid','resourceVersion','creationTimestamp','managedFields','ownerReferences')]; m['name']+='-rerun'; s=j['spec']; s.pop('selector',None); s['template']['metadata'].get('labels',{}).pop('controller-uid',None); s['template']['metadata'].get('labels',{}).pop('batch.kubernetes.io/controller-uid',None); j.pop('status',None); print(json.dumps(j))" \
     | kubectl apply -f -
   kubectl logs -n "$NS" job/"$SERVICE"-db-create-rerun --all-containers | tail -5
   kubectl delete job "$SERVICE-db-create-rerun" -n "$NS"
   ```

7. **Inspecter la base de données** — l'instance partagée utilise une adresse IP privée et l'image Fider ne contient pas `psql`, utilisez donc **Cloud SQL → votre instance → Studio Cloud SQL** (Cloud SQL Studio) : connectez-vous à la base de données `$SERVICE` en tant qu'utilisateur `$SERVICE` avec le mot de passe provenant de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`. Les tables de Fider résident dans le schéma `public`. Vérifiez l'instance elle-même avec :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Fider's request and error log
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="fider"` pour l'application seule, ou `severity>=ERROR` pour les échecs.

2. **Surveillance (Monitoring)** — avec `support_users` configuré (Lab 2), ouvrez **Surveillance (Monitoring) → Tableaux de bord (Dashboards) → Fider - GKE Dashboard**, et examinez **Alertes (Alerting) → Stratégies (Policies)** (utilisation du processeur et de la mémoire, plus votre alerte du Lab 10) ainsi que les **Tests de disponibilité (Uptime checks)** (Lab 10). La page **Kubernetes Engine → Charges de travail (Workloads)** affiche le processeur, la mémoire et les nombres de redémarrages par pod.

3. **Vue de l'équilibreur de charge** — une fois la passerelle (Gateway) active (Labs 19–21), **Services réseau (Network services) → Équilibrage de charge (Load balancing)** affiche le taux de requêtes, la latence et l'intégrité du backend, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance observés lorsque ce module a été testé groupe par groupe sur un projet en direct.

- **Le apply a réussi mais il n'y a pas de charge de travail (aucun espace de noms, aucun pod).** Le module découvre le cluster et lit son état en empruntant l'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Les anciennes versions considéraient cela comme « aucun cluster » et ignoraient chaque ressource Kubernetes tout en signalant un succès. Le module **provoque désormais l'échec du plan** avec le message *"Cluster '…' was discovered … but its status could not be read"* (Le cluster « … » a été découvert… mais son état n'a pas pu être lu) et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'attribution de l'emprunt d'identité, ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` est un **arrêt par la sonde**, et non une saturation de la mémoire (out-of-memory, qui signale `OOMKilled`). Vérifiez que le chemin de la sonde renvoie un code 200 littéral au niveau du pod (Tâche 2, étape 1).
- **Fider se quitte (exits) après `Running database migrations` :** un redémarrage sur un pod neuf correspond à la course au démarrage du proxy et se résout de lui-même. S'il continue d'échouer, vérifiez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Si la segmentation réseau est activée (Lab 6), vérifiez la règle Cloud SQL de la NetworkPolicy. Après une rotation de mot de passe, redémarrez les pods (Lab 16).
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` signale `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux provoque l'échec du plan plutôt que de ne pas s'exécuter silencieusement.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (Lab 8 ; augmentez le quota ou utilisez des suffixes de mémoire binaires), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota de processeur du projet — réduisez d'autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'adresse IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La passerelle (Gateway) renvoie 503 / 404 / pas de TLS :** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du pod — la vérification d'intégrité de la passerelle nécessite un `200` littéral, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` indiquant `EMPTY` n'apporte aucune information utile ; fiez-vous à la réponse HTTP via l'équilibreur de charge (LB).
- **Un paramètre a été "appliqué" mais rien n'a changé :** consultez la section *Watch out for* (Attention à) du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (création uniquement), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (sans effet sur un socle), et les clés d'objet mal orthographiées (ignorées silencieusement).
- **La mise à jour du StatefulSet échoue avec l'erreur "Missing Resource Identity After Update" :** un bug du fournisseur. Réexécutez **Update** sans modification ; lors des tests, la deuxième exécution est allée au bout dans les deux cas.
- **La compilation d'image ou la mise en miroir a échoué :** consultez **Cloud Build → Historique (History)** ; la charge de travail conserve son image précédente.
- **403 / erreurs de permission de l'application :** le pod s'exécute en tant que compte de service Kubernetes (SA) lié par Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce SA `secretAccessor` (le module le fait pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* (Pièges de configuration) du guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments** (déploiements), ouvrez le déploiement et cliquez sur l'icône **Trash** (Corbeille) (**Delete** (Supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** (Supprimer)) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — la charge de travail Kubernetes
et l'espace de noms, la base de données et l'utilisateur, les secrets Secret Manager, les buckets GCS,
les jobs Kubernetes, la passerelle (Gateway) et les IP statiques, la règle Cloud Armor et les objets de surveillance. Les ressources appartenant à **Services_GCP**
(le VPC, le cluster GKE, le Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne
sont pas supprimées ici.

**Ce que les labs de fonctionnalités laissent derrière eux — supprimez-les vous-même :**

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant de supprimer | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées ou inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** (Sécurité → Gestion des clés) si nécessaire |
| Lab 18 | Votre bucket SQL intermédiaire | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les chez votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** (API et services → Identifiants) |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lors de la suppression de la passerelle (Gateway) |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; politique du projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son équilibreur de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

---

### Notes propres à Fider pour les tâches 3 à 6 {#fider-specific-notes-for-tasks-36}

- **Mises à niveau.** Définissez `application_version` sur un tag `getfider/fider` plus récent (Lab 3) ; chaque nouveau pod exécute
  `./fider migrate` avant de servir. Il n'y a pas de job de migration séparé. Exportez d'abord la base de données
  (Lab 17) — les migrations ne s'exécutent que vers l'avant.
- **`RESTARTS 1` sur un pod neuf.** `./fider migrate` peut démarrer avant que le sidecar proxy Cloud SQL
  n'écoute, échouer avec l'erreur *connection refused* et réussir lors du redémarrage automatique. Observé lors du
  test du 2026-09-12 ; sans conséquence, sauf si le nombre d'occurrences continue d'augmenter.
- **Passerelle 503 alors que le pod est Ready.** Testez `/_health` au niveau du pod (`kubectl port-forward`,
  tâche 2). Si quelqu'un a pointé `liveness_probe.path` vers `/`, kubelet accepte le `307` et la
  passerelle (Gateway) ne le fait pas.
- **Les pages se chargent sans style, ou les liens pointent vers le mauvais hôte.** `BASE_URL` (provenant de `GKE_SERVICE_URL`)
  ne correspond pas à l'adresse que les utilisateurs parcourent ; vérifiez-la dans le journal de démarrage et définissez `BASE_URL` dans
  `environment_variables` pour un domaine personnalisé (Lab 19).
- **Personne ne reçoit les e-mails de Fider, donc personne ne peut se connecter.** Fider connecte les utilisateurs à l'aide d'un lien envoyé
  par e-mail. Les paramètres SMTP sont des espaces réservés (`localhost:25`) ; définissez de vrais
  paramètres avec `environment_variables` et `secret_environment_variables` (Lab 5), et définissez
  `EMAIL_NOEMAIL = "false"` explicitement, car le point d'entrée définit par défaut `true`.
- **Ne pivotez jamais `JWT_SECRET`.** Une nouvelle valeur déconnecte tout le monde et invalide les liens de connexion en attente.
- **Démantèlement (tear-down).** La suppression du déploiement supprime la base de données Fider — les messages, votes, utilisateurs et images téléchargées
  y résident tous — ainsi que `JWT_SECRET`. Exportez d'abord (Lab 17) si vous avez besoin du contenu.


## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Ceux-ci ne sont jamais affichés sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL de la documentation du module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. |
| `requires_services` | voir `variables.tf` | **Non** | Mappage explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit ce mappage (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux (false) pour le chemin de déploiement automatisé : la VM NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Spécifie les services du module. |
| `credit_cost` | `175` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde des crédits avant le déploiement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. Lorsqu'il est vrai (true), le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources préalables intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Entrez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `container_build_config` | voir `variables.tf` | Oui | Dockerfile / Contexte pour les builds personnalisés. Non référencé — contrôlé par le module Common. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé pour créer les ressources. |
| `impersonation_service_account` | `""` | Oui | Compte de service dont il faut emprunter l'identité lors de l'appel des API GCP depuis des scripts shell. |
| `network_name` | `""` | Oui | Nom du réseau VPC. Laissez vide pour une découverte automatique. Non référencé dans ce module. |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Stratégie pour choisir le cluster cible. Non référencé dans ce module. |
| `quota_max_pods` | `""` | Oui | Nombre maximal de pods autorisés dans l'espace de noms. Non référencé dans ce module. |
| `quota_max_services` | `""` | Oui | Nombre maximal de Services Kubernetes dans l'espace de noms. Non référencé dans ce module. |
| `quota_max_pvcs` | `""` | Oui | Nombre maximal de PVC dans l'espace de noms. Non référencé dans ce module. |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante. Laissez vide pour une découverte automatique. Non référencé dans ce module. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour l'instance Cloud SQL intégrée (inline). Non référencé dans ce module. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | CIDR pour le sous-réseau GKE intégré (inline). Non référencé dans ce module. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour Binary Authorization. Non référencé dans ce module. |
| `backup_file` | `"backup.sql"` | Oui | Nom du fichier à importer, dans le bucket de sauvegardes. Lu uniquement lorsque `enable_backup_import = true`. |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les Secrets Kubernetes. Non référencé dans ce module. |
| `scripts_dir` | `""` | Oui | Chemin d'accès au répertoire des scripts. Dérivé de module.fider_app.path et transmis au module socle (foundation). |
| `elasticsearch_url` | `""` | Oui | Point de terminaison HTTP Elasticsearch pour la recherche en texte intégral Fider. Définissez sur la sortie elasticsearch_endpoint provenant de Elasticsearch_GKE (par exemple, 'http://10.0.0.20:9200'). Laissez vide pour désactiver Elasticsearch. |
| `elasticsearch_username` | `""` | Oui | Nom d'utilisateur pour l'authentification Elasticsearch. Laissez vide lorsque xpack.security.enabled est faux (false). |
| `ingress_settings` | `"all"` | Oui | Paramètres d'entrée (ingress). Non référencé — l'ingress GKE est géré par enable_custom_domain. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Paramètre de sortie (egress) VPC. Non référencé dans les modules GKE. |
| `display_name` | `"Fider"` | Oui | Nom d'affichage lisible par l'homme. Non référencé dans ce module GKE. |
| `description` | voir `variables.tf` | Oui | Description de l'application. Non référencé dans ce module GKE. |
| `elasticsearch_password_secret` | `""` | Oui | ID de secret Secret Manager contenant le mot de passe Elasticsearch (émis en tant que elasticsearch_password_secret_id par le module Elasticsearch). Lorsqu'il est défini, injecté en tant que ELASTICSEARCH_PASSWORD et le socle (foundation) accorde à la charge de travail le rôle secretAccessor pour le SA. Laissez vide pour un cluster non authentifié. |
| `cloud_sql_proxy_version` | `"2-alpine"` | Oui | Tag de l'image du sidecar proxy (mis en miroir dans Artifact Registry). |
| `gateway_backend_stage` | `"dev"` | Oui | Étape Cloud Deploy dont le Service est ciblé par le HTTPRoute de la passerelle (Gateway). Une seule étape est desservie par la passerelle à la fois. La valeur par défaut 'dev' est l'étape que Terraform configure toujours lors du premier apply. Ignoré lorsque enable_cloud_deploy est faux (false). (par exemple, 'dev', 'staging', 'prod') |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job de configuration de la base de données (db-create) se termine avant d'avorter, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de se suspendre jusqu'au délai d'expiration global du build. Définissez-le au moins sur la durée d'exécution propre du job plus une marge. |
| `prereq_subnet_cidr_override` | `""` | **Non** | Remplacement du sous-réseau VPC intégré (inline). Intégré (inline) uniquement. |
| `prereq_gke_pod_cidr_override` | `""` | **Non** | Remplacement de la plage de pods du cluster intégré (inline). Intégré (inline) uniquement. |
| `prereq_gke_service_cidr_override` | `""` | **Non** | Remplacement de la plage de services du cluster intégré (inline). Intégré (inline) uniquement ; les trois remplacements doivent être définis ensemble (vérification au moment du plan). |
| `service_port` | `80` | Oui | Port exposé sur le Service Kubernetes (le port auquel les clients se connectent). Par défaut à 80 pour les applications HTTP standard. Définissez pour correspondre au port natif de l'application lorsque les clients doivent se connecter sur ce port spécifique. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le Service Kubernetes, pour une charge de travail qui gère plusieurs protocoles sur le même pod. Représente la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc sa modification n'a aucun effet ici. Par défaut à une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré (inline). Intégré (inline) uniquement. |
| `job_active_deadline_seconds` | `3600` | Oui | Budget de temps réel pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non à partir du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster se réduit à zéro, de sorte que le premier job après une période d'inactivité attend qu'un nœud soit approvisionné, et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le Socle (Foundation) ; main.tf ne le transmet pas, donc la valeur par défaut propre à App_GKE s'applique — le même motif inerte que job_execution_wait_timeout. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Acheminer les alertes de surveillance vers des personnes et étiqueter chaque ressource avec des libellés d'attribution des coûts, puis consulter le tableau de bord et les alertes générées |
| Lab 3 — Identité d'application | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms des ressources, et comprendre quels champs d'identité sont immuables |
| Lab 4 — Exécution et mise à l'échelle | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et apprendre quels paramètres d'exécution ne prennent effet qu'à la création |
| Lab 5 — Variables d'environnement et secrets | Injecter de la configuration en clair et des secrets Secret Manager dans le pod, et observer les valeurs ayant l'apparence de justificatifs d'identité déplacées automatiquement dans un Secret Kubernetes |
| Lab 6 — Backend GKE et cluster | Verrouiller l'espace de noms avec une NetworkPolicy sans casser la base de données de Fider ni le chemin du répartiteur de charge, et ajuster la période de grâce, le délai d'expiration du déploiement et la stratégie |
| Lab 7 — StatefulSet / PVC | Convertir la charge de travail en StatefulSet avec un disque persistant par pod et **prouver** la persistance avec un cycle écriture-redémarrage-lecture |
| Lab 8 — Quota de ressources | Plafonner la consommation de l'espace de noms avec un ResourceQuota dimensionné pour que les mises à jour progressives fonctionnent toujours |
| Lab 9 — Fiabilité | Maintenir l'application disponible pendant les mises à niveau de nœuds avec un PodDisruptionBudget et répartir les réplicas entre les zones |
| Lab 10 — Observabilité | Ajuster les sondes de démarrage, de vivacité et de disponibilité (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité ainsi qu'une alerte personnalisée |
| Lab 11 — Automatisation des charges de travail | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application atteint via une URL injectée |
| Lab 12 — CI/CD | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — Stockage NFS | Monter le partage NFS partagé, prouver que les fichiers survivent à un redémarrage, et voir pourquoi Fider n'en a pas besoin |
| Lab 14 — Cloud Storage | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur d'application non-root et le chiffrer avec CMEK |
| Lab 15 — Cache Redis | Voir quelles variables Redis le module injecterait et comment un mot de passe les modifie (Fider les ignore) |
| Lab 16 — Backend de base de données | Installer une extension PostgreSQL, exposer la connexion sous des noms de variables d'environnement supplémentaires et faire pivoter le mot de passe de la base de données sans casser Fider |
| Lab 17 — Sauvegarde et maintenance | Planifier le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et voir quel fichier une restauration lit |
| Lab 18 — Scripts SQL personnalisés | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données de l'application |
| Lab 19 — Accès et réseau | Inspecter la Gateway, le certificat `nip.io` et la vérification de santé que le socle exécute déjà, déplacer Fider vers votre propre domaine et contrôler son IP statique |
| Lab 20 — Proxy conscient de l'identité (IAP) | Exiger une connexion Google devant l'application avec IAP |
| Lab 21 — Cloud Armor et CDN | Attacher un WAF Cloud Armor qui bloque les injections SQL et XSS ainsi que le trafic abusif (rate-limiting), et voir ce que `enable_cdn` fait et ne fait pas |
| Lab 22 — VPC Service Controls et journaux d'audit | Activer la journalisation d'audit du projet ; examiner un périmètre VPC Service Controls en mode simulation (dry-run) |
