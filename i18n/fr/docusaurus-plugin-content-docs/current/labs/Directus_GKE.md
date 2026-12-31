---
title: "Directus sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer Directus sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Directus_GKE.md @ ce7fdd13 sha256:4902c812597a -->

# Directus sur GKE Autopilot — Guide de lab {#directus-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Directus_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** chemin principal (Tâches 1 à 2) environ 45 à 60 minutes, la plus grande partie étant consacrée à l'attente du premier déploiement et du certificat de la Gateway ; chaque lab de fonctionnalité prend 15 à 40 minutes ; l'ensemble des labs de bout en bout prend environ 9 à 10 heures.

Directus est une plateforme de données open-source qui fournit une API REST et GraphQL ainsi qu'un Studio d'administration sans code au-dessus d'une base de données SQL. Le module **Directus sur GKE Autopilot** le déploie sous forme de Deployment Kubernetes sur le cluster GKE Autopilot partagé, adossé à Cloud SQL pour PostgreSQL via un sidecar Cloud SQL Auth Proxy, avec les fichiers téléversés dans un bucket Cloud Storage `uploads` (via le propre pilote de stockage GCS de Directus, et non un montage), le cache Redis sur le serveur NFS partagé, et une Gateway avec un certificat géré par Google sur un nom d'hôte `nip.io` en façade. Il s'agit d'une fine surcouche : les éléments spécifiques à Directus (une image personnalisée construite à partir de `directus/directus`, son script de démarrage qui exécute `directus bootstrap`, le job `db-init` et les secrets `KEY`, `SECRET` et du mot de passe administrateur) proviennent de la configuration de l'application Directus partagée, et tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_GKE.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités de modélisation de données de Directus. C'est de nombreux labs en un : tout le monde déploie et vérifie un socle de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 à 2).** Déployer un socle de référence avec les valeurs par défaut et le vérifier, y compris la première connexion au Studio Directus. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après le socle, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son temps, son coût et ses prérequis, puis vous guide à travers les étapes : configurer → apply → vérifier → explorer → annuler.
- **Partie 3 — Exploiter, observer, dépannage, supprimer (Tâches 3 à 6).**

### Ce qui a été testé, et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code du socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *Vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu du lab {#lab-menu}

| Lab | Groupe | Objectif (ce que vous saurez faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Directus avec les valeurs par défaut, se connecter au Studio et identifier chaque ressource créée | 35–45 min | Socle | Aucune |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et apposer des libellés d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes générés | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms des ressources, et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et comprendre quels paramètres d'exécution ne prennent effet qu'à la création | 30 min | Oui (plus de pods) | Aucune |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets Secret Manager dans le pod, et voir les valeurs ayant l'apparence de secrets être automatiquement déplacées dans un Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Configurer le Service Kubernetes (ports, affinité), la stratégie de déploiement et le délai de grâce, et verrouiller l'espace de noms avec une NetworkPolicy sans perturber le trafic | 30 min | Non | Le maillage de services nécessite ASM (non disponible dans les projets gérés par RAD) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en un StatefulSet avec un disque persistant par pod et **prouver** la persistance avec un test écriture-redémarrage-lecture | 35 min | Oui (un disque de 10 Go par pod) | Aucune |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner la consommation de l'espace de noms avec un ResourceQuota dimensionné pour que les mises à jour progressives continuent de fonctionner | 15 min | Non | Aucune |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Maintenir l'application disponible pendant les mises à niveau des nœuds grâce à un PodDisruptionBudget et répartir les réplicas entre les zones | 20 min | Oui (un deuxième pod) | Aucune |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes de démarrage, de vivacité et de disponibilité (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité (uptime check) ainsi qu'une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucune |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application joint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucune |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Déplacer le montage NFS partagé, prouver que les fichiers survivaient à un redémarrage, et comprendre pourquoi le NFS fournit également Redis | 20 min | Non | Aucune |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur d'application non root, et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucune |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Pointer l'application vers un hôte/port Redis et voir comment la définition d'un mot de passe modifie ce qui est injecté | 15 min | Non | Aucune |
| [Lab 16](#lab-16--database-configuration-group-16) | 16 | Créer des alias pour les variables de connexion à la base de données pour les applications aux noms non standard et exécuter une rotation réelle des mots de passe sans interruption | 40 min | Faible (job de rotation) | Aucune |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifier le CronJob d'exportation de la base de données, exécuter une sauvegarde à la demande et voir ce qu'une restauration nécessite | 25 min | Faible (bucket de sauvegarde) | Aucune |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données de l'application | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Placer l'application derrière l'équilibreur de charge Gateway API avec un certificat HTTPS `nip.io` sans configuration (ou votre propre domaine) et contrôler son IP statique | 40 min | Oui (équilibreur de charge global + IP) | Propre domaine optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google en amont de l'application avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les attaques SQLi/XSS et limite le débit, et observer ce que fait et ne fait pas `enable_cdn` | 35 min | Oui (politique Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'enregistrement des audits du projet ; examiner un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Directus depuis la plateforme RAD, vous connecter au Studio et localiser toutes les ressources qu'il provisionne dans le cluster et le projet.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a bien pris effet en consultant la charge de travail déployée, le job, le bucket, le secret ou la politique.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Filestore, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que l'élément `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` terminés.
- Le rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet, afin de pouvoir lire le cluster, Cloud SQL, Secret Manager et Surveillance. `kubectl` nécessite au moins le rôle **Développeur Kubernetes Engine**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres — y compris chaque paramètre des labs de fonctionnalités ci-dessous — sont modifiés ultérieurement à l'aide de **Mettre à jour** (Update) sur la page du déploiement après avoir coché **Activer le mode avancé** (Enable advanced mode), qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables de shell une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="directus"           # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

# Derived names. The module names everything after the SERVICE NAME:
#   service_name = application_name + tenant_id + an 8-character hash
# and, unless you set namespace_name, the namespace has the same name.
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"                       # Deployment / Service / job prefix
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, PDB, NetworkPolicy)
export WL="deploy/$SERVICE"                # becomes sts/$SERVICE in Lab 7
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Trois autres variables proviennent du déploiement en cours et sont définies dans les Tâches 1 et 2 : `HOST` (le nom d'hôte HTTPS public), `URL` et `ADMIN_PW`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour.** Ouvrez le déploiement depuis la page **Déploiements** (Deployments), cliquez sur **Mettre à jour** (Update), cochez **Activer le mode avancé** (Enable advanced mode) pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plans) et applique le module sur le même déploiement. Les snippets HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Sécurité des mises à jour (Update-safe) ou non.** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** tirée des métadonnées du module. Un champ marqué comme update-safe peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce drapeau affiche un avertissement avant que vous ne le modifiez, car la modification peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Appliquer la mise à jour sécurisée** (Enforce Update Safe), les champs non marqués sont en lecture seule — c'est la plateforme qui protège un déploiement de production, il ne s'agit pas d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis continuez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel (bring-your-own project).
- **La validation au moment du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue lors du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en présentent délibérément un.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis effectuez un **Retour arrière** (Revert) (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile d'identifier quelle modification a causé quoi.
- **Vérifier en relisant la ressource déployée.** Chaque étape de vérification lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un élément `curl` de l'endpoint, ou une séquence écriture–redémarrage–lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres se sont appliqués avec succès (en vert) sans rien modifier (ils sont signalés dans la section *Attention à* de chaque lab). Une application réussie (en vert) ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

Le socle (baseline) correspond aux valeurs par défaut du module. Le Groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc abordé ici plutôt que dans son propre lab.

Ce que les valeurs par défaut vous apportent : un pod Directus (2 vCPU / 2 GiB) mis à l'échelle automatiquement de 1 à 3 pods par un HPA ; un Deployment doté de la stratégie de mise à jour `Recreate` (parce que NFS est monté) ; une Gateway avec une adresse IP globale réservée, un certificat géré par Google et un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; une base de données PostgreSQL et un utilisateur nommés d'après le service ; la mise en cache Redis sur le serveur NFS ; les secrets `KEY`, `SECRET`, admin-password et database-password dans Secret Manager ; les buckets `gcs-<service>-uploads`, `gcs-<service>-data` et `gcs-<service>-backups` ; un CronJob nocturne d'export de base de données ; et un PodDisruptionBudget.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Directus (GKE)** depuis la liste des **Modules de la plateforme** (Platform Modules), et choisissez **Formulaire de configuration** (Configuration Form) sous *Comment souhaitez-vous configurer ce déploiement ?* (How would you like to configure this deployment ? ; le formulaire s'ouvre sur l'**Assistant conversationnel** [Conversational Assistant] si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id` et laissez tout le reste à sa valeur par défaut. Si un Directus s'exécute déjà sur le même tenant dans ce projet, définissez `application_name` (Groupe 3) sur une autre valeur, telle que `directus-lab`, et mettez à jour `APP` dans vos variables de shell pour qu'elles correspondent. Cliquez sur **Déployer le module** (Deploy Module), examinez le coût estimé dans la boîte de dialogue **Confirmation du déploiement** (Deployment Confirmation) et cliquez sur **Soumettre** (Submit) (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirmer** [Confirm]). La page d'état du déploiement s'ouvre avec les journaux (logs) en temps réel.

2. La plateforme déploie Services_GCP en premier si le projet ne l'inclus pas, puis compile l'image Directus avec Cloud Build, crée les secrets, l'espace de noms, les Secret Kubernetes synchronisés depuis Secret Manager et les buckets, et exécute les jobs ponctuels dans l'ordre : `nfs-setup` et `db-create` du socle, puis `db-init` de Directus. Enfin, elle crée le Deployment, dont le script de démarrage exécute `directus bootstrap` (schéma et premier utilisateur administrateur), ainsi que la Gateway. Un premier déploiement prend environ **25 à 40 minutes**.

   > Sur un cluster tout neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les journaux.

3. Lorsque le déploiement indique un succès, réexécutez le bloc de variables de shell de la section **Prerequisites** afin que `NS`, `SERVICE` et `PREFIX` soient renseignées, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à trouver un Deployment `$SERVICE` avec un pod dont tous les conteneurs sont Prêts (Ready), les jobs terminés `…-nfs-setup`, `…-db-create` et `…-db-init`, un CronJob `…-db-export` et une Gateway `${PREFIX}-gateway`.

4. Trouvez l'adresse publique. Les **Sorties** (Outputs) du déploiement affichent `service_url` ; vous pouvez également la déduire de l'adresse de la Gateway :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   La Gateway constitue le seul point d'entrée public : lorsqu'elle est activée, le service Directus est créé en tant que `ClusterIP` même si `service_type` utilise par défaut `LoadBalancer`, afin que rien ne puisse contourner IAP (Lab 20) ou Cloud Armor (Lab 21).

Paramètres du Groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'il fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées. Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **Non** | Identifiant du tenant utilisé pour nommer les ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms séparé. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (ex. prod, dev, t1) — la limite est fixée par la contrainte de GCP limitant à 30 caractères l'ID de compte de service. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par ex. 'us-central1'). Utilisée comme valeur de repli lorsque la découverte du réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Santé.** `/server/ping` est public et répond par `pong` dès que Directus est opérationnel. C'est
   également le chemin des sondes de vivacité et de disponibilité (readiness), ainsi que du test de disponibilité (health check) de la Gateway,
   qui nécessite un `200` littéral :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/server/ping"     # expect: 200
   ```

   > Un certificat géré par Google et une Gateway flambant neufs peuvent nécessiter **5 à 15 minutes** après
   > la fin du déploiement avant que le protocole HTTPS ne réponde, et jusqu'à une heure pour le certificat. En attendant,
   > accédez au pod via un port-forward : `kubectl port-forward -n "$NS" svc/"$SERVICE" 8055:80`, puis
   > `curl -s http://localhost:8055/server/ping`.

2. **Connexion.** Le module crée le premier administrateur lors du premier démarrage : e-mail
   **`admin@example.com`** (défini par le `ADMIN_EMAIL` du module), mot de passe récupéré dans Secret Manager.
   Se connecter via l'API prouve également que la base de données fonctionne, car la connexion lit la table des utilisateurs :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~directus-admin-password" --format="value(name)" --limit=1)
   export ADMIN_PW=$(gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT")
   dx_token() {
     curl -s "$URL/auth/login" -H 'Content-Type: application/json' \
       -d "{\"email\":\"admin@example.com\",\"password\":\"$ADMIN_PW\"}" \
       | python3 -c 'import json,sys; print(json.load(sys.stdin)["data"]["access_token"])'
   }
   dx_token >/dev/null && echo "login OK: the database answered"
   ```

   Ouvrez ensuite `$URL/admin` dans un navigateur et connectez-vous avec les mêmes identifiants. Modifiez l'e-mail
   et le mot de passe dans **User Directory** après la première connexion.

3. **Vérifiez ce que le socle a provisionné.** Exécutez chaque commande et associez-la à la description de la tâche 1 :

   ```bash
   # Workload, autoscaler, disruption budget, update strategy
   kubectl get deploy,hpa,pdb -n "$NS"
   kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'   # Recreate

   # Containers in the pod: Directus plus the Cloud SQL Auth Proxy
   kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'

   # What Directus was told (no secret values)
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
     'for v in DB_CLIENT DB_HOST DB_NAME DB_USER PUBLIC_URL STORAGE_LOCATIONS STORAGE_GCS_BUCKET CACHE_STORE REDIS_HOST NFS_SERVER_IP; do echo "$v=$(printenv $v)"; done'

   # Buckets and secrets
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE} OR name~directus" --format="value(name)"
   ```

   Attendu : `DB_CLIENT=pg`, `DB_HOST=127.0.0.1` (le sidecar proxy), `DB_NAME` et `DB_USER`
   égaux au nom du service avec des traits d'union remplacés par des underscores (et non `directus`), `PUBLIC_URL` = votre
   URL `https://<a-b-c-d>.nip.io` (Directus construit les liens d'e-mail et d'OAuth à partir de celle-ci),
   `STORAGE_LOCATIONS=gcs` avec `STORAGE_GCS_BUCKET=gcs-$SERVICE-uploads`, `CACHE_STORE=redis`,
   et `REDIS_HOST` égal à `NFS_SERVER_IP`.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms, un Deployment et un compartiment (bucket) **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès IAM au projet et ajoutés en tant que destinataires pour les alertes de surveillance et les notifications. (par ex., ['admin@example.com', 'ops@example.com']) |
| `resource_labels` | `{}` | Oui | Libellés fusionnés avec les libellés de chaque ressource (aux côtés des libellés `application`, `deployment`, `tenant`, `managed-by`, `module` propres au module). |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que des canaux de notification, deux règles d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour en place** sur les objets espace de noms, Deployment, compte de service et compartiments. Rien n'est remplacé. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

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

Attendu : les deux libellés présents sur les trois éléments ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `… - GKE Dashboard (…)` pour ce service. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/server/ping" >/dev/null; done`) pour voir les graphiques de requêtes et de CPU bouger.

#### Points de vigilance {#watch-out-for}

- Les clés et valeurs des libellés doivent être en minuscules (règles des libellés GCP). Un libellé invalide provoque l'échec du apply sur la première ressource GCP qui le rejette.
- `support_users` sert uniquement aux alertes. L'accès à l'application est contrôlé par IAP (Lab 20) et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

La restauration (revert) supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance active).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, et savoir quel champ d'identité ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et une description et trouver où ils s'affichent · comprendre pourquoi `application_name` est fixe · voir ce que fait `application_version` sur un build personnalisé.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** Le `support_users` du Lab 2 crée le tableau de bord, qui est l'endroit où le nom d'affichage apparaît.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"directus"` | **Non** | Nom d'application utilisé dans le nommage des ressources. Doit commencer par une lettre et ne contenir que des lettres minuscules, des chiffres et des traits d'union (1 à 20 caractères). (par ex., "gkeapp") |
| `application_display_name` | `"Directus CMS"` | Oui | Nom d'application lisible par l'humain à des fins d'affichage. (par ex., "GKE Application") |
| `application_version` | `"latest"` | Oui | Version de Directus à installer. `latest` installe la version avec laquelle ce module a été testé (`11.17.4`). L'ancienne valeur enregistrée `11.1.0` fait de même. Vous pouvez également saisir une version exacte de Directus 10 ou 11 ; avec Redis activé, il doit s'agir de `11.17.0` ou d'une version ultérieure. Directus 12 n'est pas accepté. Elle possède une [licence différente](https://github.com/directus/directus/blob/main/license) et [sans clé de licence](https://directus.com/docs/releases/breaking-changes/version-12), elle désactive l'authentification unique (SSO) et les règles de permission personnalisées. |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif du déploiement Directus. Remplit le champ de description de la charge de travail GKE et la documentation de la plateforme. (par ex., 'Directus - Open Source Headless CMS and Backend-as-a-Service') |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Lab GKE App"                       # shows up in the dashboard title
application_description  = "App_GKE lab deployment"            # documentation only
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Seul le tableau de bord est mis à jour en place ; aucune modification de la charge de travail. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab GKE App"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

#### Pour aller plus loin {#explore-further-1}

- **Montée de version :** définissez `application_version = "1.0.1"`. Surveillez **Cloud Build → History** pour voir un nouveau build, puis confirmez le nouveau tag : `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. Les pods utilisent `imagePullPolicy: Always` pour les images personnalisées, de sorte qu'une image reconstruite sous un tag réutilisé est tout de même récupérée.

#### Points de vigilance {#watch-out-for-1}

- Une montée de version reconstruit l'image — cela teste Cloud Build autant que le module. Si le build échoue, la charge de travail conserve l'image précédente.
- Le socle utilise la stratégie **Recreate** (NFS est monté), ce qui fait qu'un déploiement de version entraîne une brève interruption pendant que l'ancien pod s'arrête avant que le nouveau ne démarre.

#### Rétablir {#revert-1}

```hcl
application_display_name = "Directus CMS"
application_description  = "Directus CMS on GKE Autopilot"
application_version      = "11.17.4"    # only if you bumped it; triggers another build
```

---

**Nom de la description dans Directus.** Ce module l'appelle `description` (le `application_description` du socle) ; le wrapper le transmet directement, de sorte que les étapes ci-dessus s'appliquent sans modification avec ce nom.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** Maîtriser le nombre de réplicas et leur dimensionnement, choisir entre autoscaling horizontal (HPA) et vertical (VPA), et comprendre quels paramètres d'exécution ne s'appliquent qu'à la création de la charge de travail.

**Vous allez :** augmenter les seuils minimal et maximal du HPA et observer l'apparition d'un second réplica · allonger le délai d'expiration de l'équilibreur de charge · modifier la taille du pod et constater son remplacement · voir le plan refuser le VPA avec un minimum supérieur à 1.
**Temps :** 30 min · **Coût :** chaque réplica supplémentaire est facturé selon ses requêtes CPU/mémoire demandées (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Définit sur true pour déployer l'infrastructure de l'application. Si false, seules les ressources partagées (secrets, stockage, IAM) sont créées sans déployer la charge de travail GKE proprement dite. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active l'autoscaling vertical (VPA). Lorsqu'il est activé, le HPA basé sur le CPU/la mémoire est désactivé pour éviter les conflits. Le VPA optimise automatiquement les requêtes de ressources. (ex. : false) |
| `min_instance_count` | `0` | Oui | Nombre minimal de réplicas de pods (0-1000). Définissez sur 0 pour un passage à zéro en cas d'inactivité (économique). |
| `max_instance_count` | `3` | Oui | HPA `maxReplicas` ; définit également le plafond de coût. Doit être supérieur ou égal au minimum (vérification au moment du plan). |
| `container_port` | `8055` | Oui | Port sur lequel le écoute le conteneur ; le Service le cible. Doit correspondre à l'application (le gunicorn de l'exemple écoute sur le port 8080). |
| `timeout_seconds` | `300` | Oui | Délai d'attente de la requête en secondes (0-3600). Durée maximale autorisée pour une requête. (ex. : 300) |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Utilisez 'http1' pour le HTTP/1.1 standard (par défaut pour la plupart des applications), ou 'h2c' pour du HTTP/2 en clair (requis pour les services gRPC). |
| `enable_image_mirroring` | `true` | Oui | Active la mise en miroir des images de conteneurs vers Artifact Registry. Lorsqu'elle est activée, l'image est récupérée depuis la source et poussée vers l'Artifact Registry du projet. Requis pour certaines applications afin de garantir la stabilité et la disponibilité. (ex. : true) Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le module décide si l'image est copiée. |
| `enable_cloudsql_volume` | `true` | Oui | Active le sidecar Cloud SQL Auth Proxy pour les connexions à la base de données. Lorsqu'il est activé, le Cloud SQL Auth Proxy s'exécute en tant que conteneur sidecar, permettant les connexions via localhost. (ex. : true) |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin de montage pour la socket Unix Cloud SQL (ex. : '/cloudsql'). Utilisé uniquement lorsque enable_cloudsql_volume est à true. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. À utiliser pour une configuration avancée de GKE ou de l'équilibreur de charge non exposée en tant d'attribut Terraform de premier niveau. (ex. : &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Oui | Étiquettes personnalisées appliquées spécifiquement à la ressource Service Kubernetes. Celles-ci s'ajoutent à resource_labels et peuvent être utilisées pour l'attribution des coûts au niveau du service ou le regroupement opérationnel. (ex. : &#123; category = "production", tier = "frontend" }) |
| `cpu_limit` | `"2000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur Directus. Spécifiée en milli-unités (ex. : '1000m' = 1 vCPU) ou en nombres entiers (ex. : '2'). Les opérations de l'API Directus et la transformation d'assets bénéficient d'au moins 1 vCPU. (ex. : '1000m', '2000m') |
| `memory_limit` | `"2Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur Directus. Spécifiée en Mi ou Gi (ex. : '512Mi', '2Gi'). Directus requiert au moins 512Mi ; 2Gi ou plus sont recommandés pour les déploiements comportant des fichiers d'assets ou de nombreux utilisateurs d'API simultanés. (ex. : '1Gi', '2Gi') |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
min_instance_count = 2          # HPA floor: a second pod starts
max_instance_count = 5          # HPA ceiling / cost cap
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
cpu_limit          = "1000m"      # the pod is replaced with this size (see Verify)
memory_limit       = "1Gi"
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Update**. Le HPA est mis à jour sur place et redimensionne le Deployment à 2 réplicas en une ou deux minutes. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods, 2/2 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Attendu : le HPA indique `2/5` et deux réplicas s'exécutent. Les colonnes de ressources affichent les tailles que vous avez définies (Autopilot peut arrondir une taille à une valeur qu'il autorise) : les pods sont remplacés par la nouvelle taille. *Lisez à partir du code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.*

#### Pour aller plus loin {#explore-further-2}

- **Prouver la protection du plan :** définissez `enable_vertical_pod_autoscaling = true` alors que `min_instance_count = 2`. La mise à jour échoue au stade du plan avec le message *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : cela s'applique, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` affiche **No resources found**.
- **Image précompilée :** `container_image_source = "prebuilt"` avec un `container_image` vide fait échouer le plan — essayez-le pour voir le message. Une véritable image précompilée doit écouter sur `container_port` et répondre au chemin de la sonde, sous quoi le déploiement ne devient jamais Ready.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` ne s'appliquent **qu'à la création** sur un déploiement en cours d'exécution : apply vert, aucun diff, aucun changement.
- Dimensionnez Directus avec `cpu_limit` et `memory_limit`. Le module socle extrait les ressources du pod de la configuration de l'application Directus, construite à partir de ces deux paramètres ; la variable `container_resources` de ce module est masquée dans le formulaire et n'est pas utilisée.
- Maintenez `memory_limit` à 512Mi ou plus ; Directus ne démarre pas de manière fiable en deçà.
- Sur Autopilot, vous payez pour les **requêtes**. Si vous ne définissez pas les requêtes, elles deviennent égales aux limites.
- `max_instance_count` × les connexions à la base de données par réplica doit rester inférieur à la limite `max_connections` de Cloud SQL.

#### Rétablir {#revert-2}

```hcl
min_instance_count = 0
max_instance_count = 3
timeout_seconds    = 300
cpu_limit          = "2000m"
memory_limit       = "2Gi"
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

Le HPA redimensionne l'application à un seul réplica.

---

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Transmettre des configurations et des secrets au pod en toute sécurité — des valeurs en clair sous forme de variables d'environnement, des secrets Secret Manager via la synchronisation GKE Secret Manager, et des valeurs en clair ressemblant à des identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement en clair · observer une valeur nommée comme un jeton se transformer en un `secretKeyRef` · lire le calendrier de rotation.
**Temps :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques pour l'application sous forme de paires clé-valeur (ex. : &#123;APP_ENV='production', LOG_LEVEL='info'}). |
| `secret_environment_variables` | `{}` | Oui | Variables d'environnement provenant de Secret Manager. Associe le nom de la variable d'environnement au nom du secret Secret Manager (ex. : &#123;API_KEY='my-api-key-secret'}). |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Oui | Calendrier de rotation des secrets. Configure les notifications Pub/Sub. (ex. : '2592000s' pour 30 jours, '7776000s' pour 90 jours) |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création ou la mise à jour d'un secret avant l'exécution des étapes dépendantes. |

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant fait échouer le déploiement). Éinglez le réplica à votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Puis dans **Update** :

```hcl
environment_variables = {
  LAB_GROUP     = "5"                       # plain config, visible in the pod spec
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/server/ping"   # sentinel replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Update**. Le secret est ajouté au SecretSync, les Secrets Kubernetes sont mis à jour et le pod est redémarré (roll). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<a-b-c-d>.nip.io/server/ping / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/server/ping
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Un pod qui est `2/2 Running` constitue ici une preuve en soi : un `secretKeyRef` impossible à résoudre empêche un pod de démarrer.

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation entre Secret Manager et Kubernetes s'effectue toutes les **120 s** environ, de sorte qu'en 1 à 2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom comportant un double souligné (`LAB__KEY`) et observez le rejet de la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exiger avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait tourner aucun secret — il programme uniquement des notifications.
- Les valeurs mises en rotation atteignent le Secret Kubernetes en ~2 minutes mais n'atteignent le **pod** qu'au redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — Configuration du backend GKE (Groupe 6) {#lab-6--gke-backend-config-group-6}

> **Objectif :** Définir la manière dont la charge de travail est exposée dans le cluster et dont elle se déploie, et isoler l'espace de noms (namespace) avec une NetworkPolicy sans couper le trafic réel.

**Vous allez :** ajouter un second port de Service · basculer l'affinité de session · définir le délai de grâce et le délai d'expiration du déploiement · activer la segmentation réseau et prouver que l'application continue de servir et d'atteindre sa base de données et Redis.
**Durée :** 30 min · **Coût :** aucun · **Prérequis / configuration externe :** le service mesh nécessite Cloud Service Mesh sur le cluster et n'est pas disponible dans les projets gérés par RAD ; les CIDR `prereq_*` s'appliquent uniquement à un cluster intégré (et non au chemin du socle de ce lab).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `configure_service_mesh` | `false` | **Non** | Active l'injection du service mesh Istio pour l'espace de noms de l'application. Lorsque cette option est définie sur true, le module ajoute le label 'istio-injection: enabled' à l'espace de noms, ce qui amène Istio à injecter un sidecar Envoy dans chaque pod. Nécessite l'installation de Cloud Service Mesh ou d'Anthos Service Mesh sur le cluster. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de Service Kubernetes : 'ClusterIP' (interne uniquement), 'LoadBalancer' (accès externe) ou 'NodePort'. 'ClusterIP' seul ne rend pas le site interne : définissez également enable_custom_domain sur false, et laissez enable_cdn et enable_cloud_armor désactivés. (ex. : 'ClusterIP' ou 'LoadBalancer') |
| `workload_type` | `"Deployment"` | **Non** | Type de charge de travail Kubernetes : 'Deployment' (sans état) ou 'StatefulSet' (avec état). (ex. : 'Deployment' ou 'StatefulSet') |
| `termination_grace_period_seconds` | `30` | Oui | Délai de grâce SIGTERM → SIGKILL (0–3600). |
| `enable_network_segmentation` | `false` | **Non** | Active les NetworkPolicies Kubernetes pour la micro-segmentation, en restreignant le trafic de pod à pod au sein du même espace de noms. (ex. : false) |
| `gke_cluster_name` | `""` | **Non** | Cluster cible ; vide = découvrir le cluster Services_GCP. |
| `namespace_name` | `""` | **Non** | Espace de noms explicite ; vide = `SERVICE`. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car cela supprimerait le site ainsi que ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez-y une sauvegarde. |
| `session_affinity` | `"ClientIP"` | Oui | `ClientIP` (persistant par IP client) ou `None`. |
| `deployment_timeout` | `1800` | Oui | Durée pendant laquelle l'apply attend la fin du déploiement. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (aucun temps d'arrêt, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant d'en démarrer un nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
extra_service_ports = [{
  name        = "metrics"     # must be unique among the Service's ports
  port        = 9090          # TCP only: one L4 LB cannot mix TCP and UDP
  target_port = 8055          # Directus has a single port
  protocol    = "TCP"
}]
session_affinity                 = "None"   # spread requests across pods
termination_grace_period_seconds = 45
deployment_timeout               = 1800
enable_network_segmentation      = true
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Update**. Le Service est mis à jour en place, une NetworkPolicy est créée et la modification du modèle de pod déclenche un déploiement. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{range .spec.ports[*]}{.name} {.port}->{.targetPort}/{.protocol}{"\n"}{end}{.spec.sessionAffinity}{"\n"}'
# http 80->8055/TCP, metrics 9090->8055/TCP, None

kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 45 Recreate

# The policy did not cut anything off: external traffic, the DB and Redis still work
curl -s "$URL/server/ping"; echo                                    # pong (through the Gateway)
dx_token >/dev/null && echo "login OK: the database answered"
kubectl port-forward -n "$NS" svc/"$SERVICE" 9090:9090 >/dev/null & sleep 3
curl -s http://localhost:9090/server/ping; echo; kill %1             # pong via the extra port
kubectl exec -n "$NS" "$WL" -c "$APP" -- node -e \
  "require('net').connect(+process.env.REDIS_PORT, process.env.REDIS_HOST).on('connect',()=>{console.log('redis reachable');process.exit(0)}).on('error',e=>{console.log(e.message);process.exit(1)})"
```

Le port supplémentaire est atteint via un port-forward car, avec la Gateway activée, le Service est `ClusterIP`. La NetworkPolicy autorise explicitement l'équilibreur de charge et les plages de sondes de santé (health-check), le trafic client sur le port du conteneur (un équilibreur de charge L4 préserve l'adresse IP du client), le DNS, HTTPS vers les API Google, ainsi que le trafic sortant (egress) vers l'IP privée réelle de Cloud SQL et vers l'hôte Redis.

#### Pour aller plus loin {#explore-further-4}

- Définissez `deployment_strategy = "RollingUpdate"` et effectuez une montée de version : deux pods se chevauchent brièvement. Avec NFS monté, c'est exactement la situation que le mode `Recreate` déduit évite.
- Avec la Gateway désactivée (Lab 19), `service_type = "ClusterIP"` supprime entièrement l'IP externe — utile pour les applications internes uniquement ; atteignez-la avec `kubectl port-forward -n "$NS" svc/"$SERVICE" 8055:80`.
- `namespace_name = "lab-shared"` (sur un déploiement frais) place l'application dans un espace de noms que vous nommez ; `NS` et `SERVICE` diffèrent alors.

#### Points de vigilance {#watch-out-for-4}

- N'activez la segmentation qu'après avoir cartographié le trafic réel de l'application. Le module couvre la base de données, Redis, le DNS, les API Google et le LB ; tout le reste (une API tierce sur un port autre que 443, un autre espace de noms) est bloqué.
- `extra_service_ports` doit rester exclusivement TCP sur un Service LoadBalancer — mélanger l'UDP bloque définitivement le Service.
- `configure_service_mesh = true` dans un projet géré par RAD échoue lors de l'apply avec `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Rétablir {#revert-4}

```hcl
extra_service_ports              = []
session_affinity                 = "ClientIP"
termination_grace_period_seconds = 30
enable_network_segmentation      = false
```

---


---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** Attribuer à chaque réplica son propre disque de blocs persistant en faisant basculer la charge de travail vers un StatefulSet, et prouver que les données survivent au remplacement d'un pod.

**Vous allez :** convertir le Deployment en un StatefulSet avec un PVC HDD de 10 Gio · ajouter un Service sans tête (headless) · écrire un fichier marqueur, supprimer le pod et relire le marqueur à partir du pod de remplacement.
**Durée :** 35 min · **Coût :** un disque persistant standard de 10 Gio par réplica (conservé jusqu'à ce que vous le supprimiez) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `false` | **Non** | Active la revendication de volume persistant (Persistent Volume Claim) pour le StatefulSet. Utilisé uniquement lorsque workload_type est défini sur 'StatefulSet'. (ex. : false) |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille du PVC, ex. `"10Gi"` — requis lorsqu'il est activé (vérification au moment du plan). |
| `stateful_pvc_mount_path` | `"/data"` | **Non** | Emplacement de montage du PVC — requis lorsqu'il est activé ; doit différer de `nfs_mount_path` et de tout montage GCS (vérification au moment du plan). |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes utilisée pour provisionner les PVC du StatefulSet. Détermine le type de disque et le mode d'accès. Laissez à null pour utiliser la StorageClass par défaut du cluster. Pour GKE Autopilot, 'standard-rwo' (Balanced PD, ReadWriteOnce) est la valeur par défaut. (ex. : 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `true` | **Non** | Crée un service sans tête (headless) pour le StatefulSet afin de permettre des identités réseau stables. (ex. : true) |
| `stateful_pod_management_policy` | `"OrderedReady"` | Oui | `OrderedReady` ou `Parallel`. |
| `stateful_update_strategy` | `"RollingUpdate"` | Oui | `RollingUpdate` ou `OnDelete`. |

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
stateful_fs_group              = 1000            # Directus runs as the node user (uid 1000)
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Le formulaire prévient : `workload_type` et `stateful_pvc_enabled` ne sont pas update-safe. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une courte interruption. ~10 minutes. Ensuite :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 1000
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/appdata /mnt/nfs   # a real block device + the NFS share

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s "$URL/server/ping"; echo                 # still serving
```

#### Pour aller plus loin {#explore-further-5}

- Essayez `stateful_pvc_mount_path = "/mnt/nfs"` (le chemin NFS) : le plan échoue — *"A container cannot mount two volumes at one path."*
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue de même que les compagnons de taille/chemin s'ils sont manquants.
- Augmentez `min_instance_count` à 2 : un second pod `$SERVICE-1` ne démarre qu'après que `-0` soit Ready (`OrderedReady`) et obtient **son propre** PVC `data-$SERVICE-1` — le stockage par pod n'est pas un stockage partagé (utilisez NFS, Lab 13, pour cela).

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` s'applique uniquement lors de la création sur un StatefulSet : le modifier ultérieurement apparaît comme vert (apply réussi) mais ne change rien.
- Modifier `stateful_pvc_storage_class` ultérieurement n'affecte que les nouveaux PVC ; les disques existants conservent leur classe sans différence dans le plan.
- La classe par défaut utilise des SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ; réduire l'échelle à zéro (scaling to zero) **conserve** les PVC.
- Une mise à jour de StatefulSet échoue parfois avec l'erreur *"Missing Resource Identity After Update"* (un bug du provider). Le changement a généralement bien eu lieu : relancez **Update** sans modification ; l'opération se termine.

#### Rétablir {#revert-5}

```hcl
workload_type                  = "Deployment"       # back to Deployment
stateful_pvc_enabled           = false
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/data"
stateful_pvc_storage_class     = "standard-rwo"
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
stateful_fs_group              = 0
```

Le StatefulSet est remplacé par un Deployment (`export WL="deploy/$SERVICE"`). **Les PVC ne sont pas supprimés avec le StatefulSet** — supprimez-les pour cesser de payer : `kubectl delete pvc -n "$NS" -l app="$APP"` (ou `kubectl delete pvc data-$SERVICE-0 -n "$NS"`).

---

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** Plafonner la quantité totale de CPU, de mémoire et le nombre d'objets que l'espace de noms peut utiliser, avec une taille permettant aux déploiements normaux de passer sans encombre.

**Vous allez :** créer une ResourceQuota avec une marge de sécurité · lire l'utilisation en direct par rapport à celle-ci · voir le plan rejeter une valeur de mémoire sous forme d'entier brut.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucune.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée une ressource Kubernetes ResourceQuota dans l'espace de noms de l'application, limitant le total du CPU, de la mémoire et le nombre d'objets que l'application peut consommer. Empêche une charge de travail unique de monopoliser les ressources du cluster dans les environnements partagés. Non référencée — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_cpu_requests` | `""` | Oui | Requêtes de CPU totales autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota de requêtes CPU. Utilisé uniquement lorsque enable_resource_quota est défini sur true. Accepte la notation des quantités de CPU Kubernetes (par ex. « 4 », « 4000m »). Non référencée — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_cpu_limits` | `""` | Oui | Limites de CPU totales autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota de limites CPU. Utilisé uniquement lorsque enable_resource_quota est défini sur true. Doit être supérieur ou égal à quota_cpu_requests (par ex. « 8 », « 8000m »). Non référencée — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_memory_requests` | `""` | Oui | Requêtes de mémoire totales autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota de requêtes de mémoire. Utilisé uniquement lorsque enable_resource_quota est défini sur true. Accepte la notation des quantités de mémoire Kubernetes (par ex. « 4Gi », « 8192Mi »). Non référencée — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_memory_limits` | `""` | Oui | Limites de mémoire totales autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota de limites de mémoire. Utilisé uniquement lorsque enable_resource_quota est défini sur true. Doit être supérieur ou égal à quota_memory_requests (par ex. « 8Gi », « 16384Mi »). Non référencée — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pods` | `""` | Oui | Nombre maximal de pods autorisés dans l'espace de noms. Laissez vide pour ne pas appliquer de quota de nombre de pods. Utilisé uniquement lorsque enable_resource_quota est défini sur true (par ex. « 20 »). Non référencée — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_services` | `""` | Oui | Nombre maximal de Services Kubernetes autorisés dans l'espace de noms. Laissez vide pour ne pas appliquer de quota de nombre de services. Utilisé uniquement lorsque enable_resource_quota est défini sur true (par ex. « 10 »). Non référencée — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pvcs` | `""` | Oui | Nombre maximal de PersistentVolumeClaims autorisés dans l'espace de noms. Laissez vide pour ne pas appliquer de quota de nombre de PVC. Utilisé uniquement lorsque enable_resource_quota est défini sur true et que workload_type est défini sur « StatefulSet » (par ex. « 5 »). Non référencée — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_resource_quota = true
quota_cpu_requests    = "4"       # >= 2x what the app + sidecar + jobs request,
quota_cpu_limits      = "8"       # so a surge pod or a Job can still be admitted
quota_memory_requests = "8Gi"     # binary suffix: "8Gi", never "8"
quota_memory_limits   = "16Gi"
quota_max_pods        = "20"
quota_max_services    = "10"
quota_max_pvcs        = "5"
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Attendu : `Used` affiche le ou les pods en cours d'exécution — l'application et le sidecar proxy — bien en dessous de `Hard`.

#### Pour aller plus loin {#explore-further-6}

- Définissez `quota_memory_requests = "8"` : le plan échoue lors de la validation des variables avant qu'aucun changement ne soit effectué.
- Réduisez le quota juste au-dessus de l'utilisation actuelle (par ex. `quota_cpu_requests` égal à la valeur utilisée) et effectuez une mise à jour de version ou un `kubectl rollout restart "$WL" -n "$NS"`. Avec une stratégie RollingUpdate, le pod de surtension est refusé (`kubectl get events -n "$NS" | grep -i quota` affiche `exceeded quota`) ; c'est pourquoi le lab dimensionne le quota à environ deux fois l'état stable.

#### Points de vigilance {#watch-out-for-6}

- Le quota compte **chaque** pod de l'espace de noms, y compris les jobs d'initialisation, le CronJob de sauvegarde et les services supplémentaires (Lab 11). Dimensionnez pour le pic, pas pour l'état stable.
- Un quota qui correspond exactement à l'ensemble en cours d'exécution bloque les rollings updates (mises à jour par roulement).

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** Maintenir le service de l'application malgré les perturbations volontaires telles que les mises à niveau des nœuds Autopilot, et répartir les réplicas sur plusieurs domaines de pannes.

**Vous allez :** exécuter deux réplicas avec un PDB qui autorise exactement une éviction · ajouter des contraintes de répartition topologique (topology spread constraints) et les observer sur la spécification du pod · découvrir quelles valeurs de PDB bloquent les drainages indéfiniment.
**Durée :** 20 min · **Coût :** un deuxième pod · **Prérequis / configuration externe :** aucune.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Oui | Crée le PDB `<PREFIX>-pdb`. Ignoré automatiquement lorsque `max_instance_count` est 1. |
| `pdb_min_available` | `"1"` | Oui | Nombre ou pourcentage qui doit rester actif. Un nombre doit être strictement inférieur à `max_instance_count` (vérification au moment du plan). |
| `enable_topology_spread` | `false` | Oui | Ajoute des contraintes de zone et de nœud `topologySpreadConstraints` à la spécification du pod. |
| `topology_spread_strict` | `false` | Oui | `true` = `DoNotSchedule` (les pods peuvent rester en attente / Pending) ; `false` = `ScheduleAnyway`. |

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

**Update**. Le PDB est mis à jour, le modèle de pod intègre les contraintes de répartition (un rollout), et le HPA passe l'échelle à 2. ~5–10 minutes. Sur un StatefulSet (si vous avez conservé le Lab 7), vous risquez de voir l'erreur « Missing Resource Identity » du provider — relancez **Update**.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

#### Pour aller plus loin {#explore-further-7}

- Définissez `pdb_min_available = "50%"` avec `min_instance_count = 1` : `ALLOWED DISRUPTIONS` vaut `0` — 50 % d'un réplica s'arrondit à un, de sorte qu'un seul pod ne peut jamais être évincé volontairement.
- Définissez `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant chaque réplica bloquerait définitivement les drainages de nœuds.
- `topology_spread_strict = true` avec deux réplicas se planifie généralement toujours sur Autopilot ; avec plus de réplicas que de zones, surveillez les événements `FailedScheduling`.

#### Points de vigilance {#watch-out-for-7}

- Un PDB dont le minimum est égal au nombre de réplicas bloque chaque drainage et mise à niveau GKE. Conservez une marge.
- `pdb_min_available = "1"` sur un réplica unique autorise zéro perturbation ; c'est pourquoi le module ignore le PDB lorsque `max_instance_count` est 1.

#### Rétablir {#revert-7}

```hcl
min_instance_count     = 0
max_instance_count     = 3
pdb_min_available      = "1"
enable_topology_spread = false
```

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** ajuster les sondes qui déterminent quand un pod est démarré, vivant et prêt, et ajouter une surveillance synthétique et basée sur les métriques.

**Vous allez :** configurer les delays des sondes et les observer sur le pod en direct · créer un test de disponibilité (uptime check) ciblant l'hôte `nip.io` par défaut · ajouter une règle d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions des tests de disponibilité) · **Prérequis / configuration externe :** la ressource `support_users` du lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Non utilisé sur ce module : les sondes de vivacité et de disponibilité, ainsi que la sonde de santé de la Gateway qui les reflète, proviennent de l_1 (liveness_probe), que la configuration de l'application Directus transmet au socle. Modifier cette valeur ne change rien sur le pod. Configurez plutôt l_1 (liveness_probe). |
| `startup_probe_config` | voir `variables.tf` | Oui | Non utilisé sur ce module : la sonde de démarrage provient de startup_probe, que la configuration de l'application Directus transmet au socle. Modifier cette valeur ne change rien sur le pod. Configurez plutôt startup_probe à la place. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité (uptime check). Surveille la disponibilité du service et envoie des alertes en cas d'échec. Exemple : &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Kubernetes, qui détermine quand le conteneur Directus est prêt à recevoir du trafic après son démarrage. Kubernetes n'acheminera pas de requêtes vers le pod tant que cette sonde n'aura pas réussi. L'endpoint '/server/ping' renvoie 200 lorsque Directus a terminé ses migrations de base de données et accepte les requêtes de l'API. Exemple : &#123; enabled = true, type = "HTTP", path = "/server/ping", initial_delay_seconds = 0, timeout_seconds = 10, period_seconds = 30, failure_threshold = 10 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Kubernetes, qui vérifie périodiquement si le conteneur Directus en cours d'exécution est sain. Si la sonde échoue failure_threshold fois consécutives, Kubernetes redémarre le conteneur. L'endpoint '/server/ping' confirme que Directus et sa connexion à la base de données sont opérationnels. Exemple : &#123; enabled = true, type = "HTTP", path = "/server/ping", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |

#### Étape 1 — Configurer {#step-1--configure-8}

**Sur Directus, les sondes sont `startup_probe` et `liveness_probe`.** Le socle récupère
la sonde de démarrage, les sondes de vivacité et de disponibilité, ainsi que la sonde de santé de la Gateway qui les reflète,
à partir de la configuration de l'application Directus, que ce module construit à partir de ces deux variables.
`startup_probe_config` et `health_check_config` apparaissent dans le formulaire mais ne modifient rien ici.

```hcl
startup_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/server/ping"
  initial_delay_seconds = 5
  timeout_seconds       = 4
  period_seconds        = 8
  failure_threshold     = 12      # up to ~100 s for a slow start
}
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/server/ping"   # public, and returns a literal 200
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

**Mise à jour**. Le modèle de pod change (un rollout), un test de disponibilité et une règle d'alerte sont créés. ~5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: initialDelaySeconds 20, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
# startup:            initialDelaySeconds 5,  timeoutSeconds 4, periodSeconds 8,  failureThreshold 12

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, l'écran **Monitoring → Uptime checks** montre le test réussi depuis plusieurs régions.

#### Pour aller plus loin {#explore-further-8}

- Remplacez `uptime_check_config.path` par `/server/ping` et comparez : cela fonctionne, mais un chemin purement sondé s'avère moins rigoureux qu'une page qui lit la base de données, telle que `/admin`.
- Attribuez à `health_check_config` un chemin différent et relancez un apply : les sondes du pod ne changent pas. C'est la variable inerte décrite ci-dessus.
- Provoquez intentionnellement une panne de la sonde de vivacité (`path = "/nope"`) : l'application renvoie 404, le kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds`, et `kubectl get pods` indique une augmentation des redémarrages. Rétablissez la configuration rapidement.

#### Points de vigilance {#watch-out-for-8}

- Un test de disponibilité n'est créé que lorsque l'endpoint dispose d'un hôte public stable. La configuration de base de Directus en possède un (l'hôte `nip.io` de la Gateway). Lorsque la Gateway est désactivée, elle nécessite un Service LoadBalancer avec `reserve_static_ip = true` ; sur une IP éphémère ou un service ClusterIP, le test est ignoré silencieusement.
- Maintenez les sondes sur un chemin public. Un chemin Directus authentifié répond par 401 ou 403, le kubelet redémarre le pod et la Gateway marque le backend comme non sain.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- Un chemin de sonde qui renvoie du 3xx ou du 204 satisfait le kubelet mais fait échouer la sonde de santé de la Gateway (qui nécessite un code 200 littéral) lorsque vous atteignez le lab 19.

#### Rétablir {#revert-8}

```hcl
startup_probe = { enabled = true, type = "HTTP", path = "/server/ping", initial_delay_seconds = 0,
                  timeout_seconds = 10, period_seconds = 30, failure_threshold = 10 }
liveness_probe = { enabled = true, type = "HTTP", path = "/server/ping", initial_delay_seconds = 60,
                   timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }
uptime_check_config  = { enabled = false, path = "/" }
alert_policies       = []
```

---

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** exécuter des Jobs d'initialisation ponctuels dans un ordre contrôlé, un CronJob planifié, et un service compagnon que l'application joint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'init (avec un remplacement équivalent du job `db-init` par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un service compagnon `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs d'init. Jobs K8s à exécuter avant l'application. Exemple : [&#123; name = "db-setup", description = "", image = null, command = ["sh", "init.sh"], args = [], env_vars = &#123;}, secret_env_vars = &#123;}, cpu_limit = "1000m", memory_limit = "512Mi", timeout_seconds = 600, max_retries = 1, task_count = 1, execution_mode = "TASK", mount_nfs = false, mount_gcs_volumes = [], depends_on_jobs = [], execute_on_apply = false, script_path = null }]. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND la fin du job (wait_for_completion), et sa valeur par défaut ici est false, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe plutôt qu'après la réussite de ce dernier — les deux pods s'exécutent alors en même temps. Mesuré : un job de base effectuant une pause de 45s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les jobs d'init s'y terminent avant la création du Service. |
| `cron_jobs` | `[]` | Oui | Jobs planifiés (cron) exécutés dans le cluster selon une programmation récurrente. |
| `additional_services` | `[]` | **Non** | Services compagnons supplémentaires déployés aux côtés de l'application. La suppression d'une entrée dotée d'un volume persistant entraîne la suppression de ce disque et de ses données. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
initialization_jobs = [
  {                                   # optional: replaces the built-in db-init with an equal job
    name             = "db-init"
    image            = "postgres:15-alpine"
    command          = ["/bin/sh", "/scripts/script.sh"]
    script_path      = "scripts/db-init.sh"
    execute_on_apply = true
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

**Mise à jour**. De nouveaux Jobs, un CronJob, un Deployment + Service pour `nginx`, ainsi qu'un rollout de l'application (qui intègre `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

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
kubectl exec -n "$NS" "$WL" -c "$APP" -- node -e \
  "fetch(process.env.NGINX_URL).then(async r=>console.log(r.status,(await r.text()).slice(0,40)))"
# 200 <!DOCTYPE html>...
```

#### Pour aller plus loin {#explore-further-9}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son champ `args` pour que le Job soit recréé). Les deux Jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` contraint Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs mal positionnés.
- Définissez `suspend = true` sur le CronJob et vérifiez que `kubectl get cronjob` indique `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Les jobs que vous listez dans `initialization_jobs` s'exécutent **en parallèle** du job intégré `db-init`. Un job portant le même nom **remplace** le job intégré et doit donc accomplir le même travail.
- Les jobs ne sont recréés que si leur définition ou le script monté change ; un apply sans modification laisse les Jobs terminés tranquilles.
- Les pods compagnons sont pris en compte dans le ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod.
- Supprimez les Jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = [{
  name             = "db-init"
  image            = "postgres:15-alpine"
  command          = ["/bin/sh", "/scripts/script.sh"]
  script_path      = "scripts/db-init.sh"
  execute_on_apply = true
}]
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** Activer l'autorisation binaire (Binary Authorization) pour cette application, observer ce qu'elle fait et ne fait pas, et comprendre la configuration du pipeline Cloud Build déclenché par GitHub et du pipeline de promotion Cloud Deploy.

**Vous allez :** activer l'autorisation binaire et consulter le paramètre du cluster ainsi que la règle du projet · constater que la règle par défaut ne bloque rien · parcourir les paramètres de CI/CD et de Cloud Deploy.
**Temps :** 20 min pour l'autorisation binaire ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un jeton d'accès personnel GitHub (GitHub Personal Access Token, `repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. L'autorisation binaire ne nécessite rien en externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Modifiable sans recréer | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active le déclencheur Cloud Build automatisé pour la CI/CD. Lorsque cette option est activée, les pushs sur la branche main déclenchent automatiquement le build et le déploiement de votre application. (ex. : false) |
| `github_repository_url` | `""` | Oui | URL du dépôt GitHub pour la CI/CD automatisée (ex. : 'https://github.com/username/repo'). Requis lors de l'utilisation de déclencheurs Cloud Build pour des déploiements automatisés. |
| `github_token` | `""` | Oui | Jeton d'accès personnel GitHub (PAT). Requis lorsque enable_cicd_trigger est défini sur true. Pour le générer : https://github.com/settings/tokens -&gt; Generate new token (classic). Portées (scopes) : repo, admin:repo_hook, workflow, read:user, user:email, read:org. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub. Pour le trouver, rendez-vous sur https://github.com/settings/installations -&gt; Configure Google Cloud Build -&gt; Copier l'ID depuis l'URL (ex. : .../installations/12345678). |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration du déclencheur Cloud Build pour le pipeline CI/CD automatisé. Configure les motifs de branches, les fichiers inclus/ignorés et les paramètres de build. Exemple : &#123; branch_pattern = "^main$", included_files = [], ignored_files = [], trigger_name = null, description = "Déclencheur de build et de déploiement automatisé", substitutions = &#123; } }. |
| `enable_cloud_deploy` | `false` | **Non** | Active Google Cloud Deploy pour un pipeline de promotion géré Dev → Staging → Prod. Lorsque cette option est activée, Cloud Build crée une release Cloud Deploy (déployant automatiquement en dev) au lieu de déployer directement sur GKE. La promotion vers staging et prod s'effectue via la console Cloud ou la commande 'gcloud deploy releases promote'. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes du pipeline Cloud Deploy. Chaque étape définit une cible d'espace de noms GKE et des contrôles de promotion facultatifs. Les noms des étapes deviennent des noms de profils Skaffold et doivent être uniques. Valeur par défaut : dev → staging → prod (prod nécessite une approbation). Exemple : [&#123; name = "value", target_name = "value", namespace = "value", cluster = "value", project_id = "value", region = "value", require_approval = false, auto_promote = false }]. Supprimer une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour l'autorisation binaire. Cela ne bloque rien en soi : la règle par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les vérifie et que la règle du projet exige des attestations. Ces deux éléments sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | `ALWAYS_ALLOW`, `REQUIRE_ATTESTATION`, `ALWAYS_DENY`. |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true
binauthz_evaluation_mode    = "ALWAYS_ALLOW"   # every image runs; nothing is blocked
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update** (le formulaire avertit qu'il n'est pas modifiable sans recréer). Attendez-vous à ce que l'attestateur, la note et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La règle du projet reste inchangée. ~5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la règle par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la règle du projet exige des attestations **et** que le cluster vérifie les images. Ces deux éléments sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et s'appliquent ensuite à chaque pod du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un jeton, vous configureriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, effectuez un push d'un commit, et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par étape ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-10}

- Une règle exigeant des attestations (`REQUIRE_ATTESTATION`, définie dans `Services_GCP`) refuse toute image qui n'a pas été signée par chaque attestor de la règle, y compris lors des retours arrière. `Services_GCP` possède son propre attestateur, l'image de cette application est donc refusée tant que celui-ci ne l'a pas signée également. À tester uniquement dans un projet jetable, et consultez `kubectl get events -n "$NS"` pour les refus liés à `image policy webhook`.

#### Points de vigilance {#watch-out-for-10}

- La règle d'autorisation binaire est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur de CI/CD est refusé lors du plan — les releases proviennent exclusivement du pipeline.
- Avec Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms propres à chaque étape.

#### Rétablir {#revert-10}

```hcl
binauthz_evaluation_mode    = "ALWAYS_ALLOW"
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Monter le partage NFS partagé sur lequel l'écriture de l'application s'effectue, prouver que les fichiers survivent au remplacement d'un pod, et comprendre que la VM NFS fournit également Redis.

**Çous allez :** déplacer le point de montage vers un nouveau chemin et un nouveau nom de volume · écrire, redémarrer, lire · comparer `NFS_SERVER_IP` et `REDIS_HOST` · définir le délai d'expiration du job.
**Temps :** 20 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Modifiable sans recréer | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `true` | **Non** | Monte le serveur NFS partagé dans le pod Directus à l'emplacement nfs_mount_path. Directus ne conserve PAS ses fichiers à cet endroit : les chargements (uploads) vont vers le bucket gcs-&lt;service>-uploads du module via le pilote de stockage GCS de Directus (STORAGE_LOCATIONS = gcs). Gardez cette option activée tant que enable_redis est défini sur true et que redis_host est vide, car le cache Redis utilisé par Directus s'exécute sur le même serveur NFS ; un partage vide est attendu. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin de montage dans le conteneur. Ne doit pas être égal à `stateful_pvc_mount_path` (vérification lors du plan). |
| `nfs_instance_name` | `""` | **Non** | Utiliser une VM NFS spécifique au lieu d'en découvrir une. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour une VM NFS intégrée (déploiements autonomes uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs                  = true
nfs_mount_path              = "/srv/shared"        # where this app should write shared files
nfs_volume_name             = "lab-nfs-vol"
job_active_deadline_seconds = 1800
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Update**. Le modèle de pod change et le pod est recréé (stratégie Recreate). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

# NFS also carries Redis
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # equal
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

#### Pour aller plus loin {#explore-further-11}

- Définir `enable_nfs = false` alors que `enable_redis = true` est actif et qu'aucun `redis_host` n'est spécifié : le plan échoue, car l'hôte Redis par défaut **est** le serveur NFS. Des valeurs `NFS_SERVER_IP` et `REDIS_HOST` égales signifient que le NFS joue un rôle critique même si le partage est vide.
- Avec `enable_nfs = false` (et Redis désactivé ou pointant ailleurs), la stratégie inférée devient `RollingUpdate` — vérifiez `.spec.strategy.type`.

#### Points de vigilance {#watch-out-for-11}

- Montez le partage là où l'application **écrit réellement**. Un montage au mauvais chemin vous donne un partage sain et vide tandis que les données restent sur le disque éphémère du pod — seule une séquence écriture–redémarrage–lecture le prouve.
- Les magasins basés sur des verrous (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; utilisez plutôt un disque par pod (Lab 7) pour ceux-ci.

#### Rétablir {#revert-11}

```hcl
nfs_mount_path              = "/mnt/nfs"
nfs_volume_name             = "nfs-data-volume"
job_active_deadline_seconds = 3600
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur d'application non root et le chiffrer avec une clé gérée par le client.

**Vous allez :** créer un bucket `assets` avec versionnage · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Temps :** 30 min · **Coût :** faible (stockage de bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Commutateur principal pour les buckets dans `storage_buckets`. |
| `storage_buckets` | voir `variables.tf` | **Non** | Buckets Cloud Storage à provisionner pour l'application — chaque entrée définit un suffixe de nom, un emplacement, une classe de stockage, le versionnage et les contrôles d'accès. |
| `gcs_volumes` | `[]` | **Non** | Volumes GCS Fuse. Monte des buckets GCS via CSI. Exemple : [&#123; name = "gcs-pvc", bucket_name = "my-bucket", mount_path = "/data", readonly = false, mount_options = "value" }]. |
| `manage_storage_kms_iam` | `false` | **Non** | Crée (ou réutilise) un trousseau de clés KMS et `storage-key`, accorde l'accès à l'agent de service GCS et définit CMEK comme clé par défaut des buckets. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Crée une clé Artifact Registry ; elle n'est appliquée qu'au registre créé par ce module lui-même, ce qu'il ne fait pas sur un socle Services_GCP. |
| `max_images_to_retain` | `7` | Oui | Protection contre la suppression d'images — uniquement pour un registre créé par le module ; aucun effet sur le registre partagé Services_GCP. |
| `delete_untagged_images` | `true` | Oui | Même portée que ci-dessus. |
| `image_retention_days` | `30` | Oui | Même portée que ci-dessus. |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
create_cloud_storage = true
storage_buckets = [{
  name_suffix        = "assets"        # -> gs://gcs-<SERVICE>-assets
  versioning_enabled = true
}]
gcs_volumes = [{
  name       = "assets"                # matches name_suffix, so bucket_name is derived
  mount_path = "/srv/gcs"
  readonly   = false
  # mount_options REPLACES the defaults, so restate them; uid/gid make the mount
  # writable by Directus's non-root user (node, uid 1000)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=1000", "gid=1000", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne sont pas compatibles avec la mise à jour). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le conteneur secondaire Fuse. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket**, et pas seulement réussir dans le conteneur — la dernière commande le prouve.

#### Pour aller plus loin {#explore-further-12}

- Supprimez les options `uid`/`gid`/mode et réécrivez. Sur un Deployment, le montage appartient alors à root et le processus Directus uid-1000 obtient généralement `Permission denied` — le pilote GCS Fuse ne définit pas par défaut un propriétaire inscriptible pour les utilisateurs non root. (Sur un StatefulSet avec `stateful_fs_group` défini, le fsGroup le rend inscriptible par le groupe à la place — c'est ainsi que cela fonctionnait lors des tests.)
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) et le paramètre `gcs-$SERVICE-uploads` de Directus sont créés indépendamment de `storage_buckets`.
- **Où Directus conserve les fichiers téléchargés.** Pas sur ce point de montage : avec `STORAGE_LOCATIONS = gcs`, Directus écrit les téléchargements directement sur `gcs-$SERVICE-uploads` via son propre pilote GCS. Pour prouver qu'un téléchargement survit au remplacement d'un pod :

  ```bash
  TOKEN=$(dx_token); echo "lab upload $(date -u)" > lab.txt
  FILE_ID=$(curl -s "$URL/files" -H "Authorization: Bearer $TOKEN" -F "file=@lab.txt" \
    | python3 -c 'import json,sys; print(json.load(sys.stdin)["data"]["id"])')
  gcloud storage ls "gs://gcs-$SERVICE-uploads/"                 # the object is there
  kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
  curl -s "$URL/assets/$FILE_ID" -H "Authorization: Bearer $(dx_token)"   # the same text
  ```

  Récupérez un nouveau jeton après le redémarrage ; un jeton expiré ou vide renvoie *You don't have permission*, ce qui ressemble à une perte de données alors que ce n'en est pas une.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` n'est **pas** compatible avec la mise à jour et `force_destroy` a pour valeur par défaut `true` : supprimer une entrée supprime le bucket **avec son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé possède sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage PVC (vérification au moment du plan).

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = [{ name_suffix = "data", location = "" }]   # DELETES gs://gcs-<SERVICE>-assets
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

---


---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** voir comment le cache de Directus atteint Redis, quelles variables le module injecte et l'effet de leur modification.

**Vous allez :** lire la configuration de connexion Redis avec laquelle Directus démarre · prouver que le pod atteint Redis · définir `redis_auth` et voir `REDIS_URL` disparaître et `REDIS_AUTH` apparaître sous forme de secret.
**Temps :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

**Comment Directus l'utilise.** Avec `enable_redis = true`, le module définit `CACHE_ENABLED = true` et `CACHE_STORE = redis`, et Directus se connecte en utilisant les éléments `REDIS_HOST` et `REDIS_PORT` injectés par le socle : le serveur NFS, qui fait également tourner Redis. **Ne modifiez pas `redis_port` ou `redis_host` à moins qu'un serveur Redis n'y écoute réellement** : Directus ne peut alors plus joindre son cache, la sonde de santé (startup probe) échoue avec une erreur ioredis `connect ETIMEDOUT` et le nouveau pod ne devient jamais prêt.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_redis` | `true` | **Non** | Active Redis comme backend de cache et de session pour Directus. Lorsqu'il est défini sur true et qu'aucun redis_host n'est fourni, le module utilise par défaut l'IP du serveur NFS comme hôte Redis. Recommandé pour les déploiements Directus de production afin d'améliorer les temps de réponse de l'API et de prendre en charge les extensions de mise en cache. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis utilisé par Directus pour la mise en cache et le stockage des sessions. Laissez vide pour utiliser par défaut l'IP du serveur NFS lorsque enable_redis est à true. Remplacez-le par un hôte Redis externe tel qu'une instance Cloud Memorystore. (ex. : '10.0.0.5', 'redis.example.internal') |
| `redis_port` | `"6379"` | Oui | Port TCP sur lequel le serveur Redis est à l'écoute. Doit correspondre au port configuré sur l'instance Redis. Directus l'utilise pour se connecter pour les opérations de cache et de session. (ex. : '6379') |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements en production utilisant Memorystore avec l'authentification activée (AUTH), définissez ceci sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux (logs), mais une copie peut être stockée dans l'état Terraform ; restreignez donc l'accès à l'état. La définition d'une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://host:port) ; dès qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |

#### Étape 1 — Configurer {#step-1--configure-13}

Commencez par prouver que la configuration de base fonctionne :

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo CACHE_STORE=$CACHE_STORE REDIS_HOST=$REDIS_HOST REDIS_PORT=$REDIS_PORT NFS_SERVER_IP=$NFS_SERVER_IP'
kubectl exec -n "$NS" "$WL" -c "$APP" -- node -e \
  "require('net').connect(+process.env.REDIS_PORT, process.env.REDIS_HOST).on('connect',()=>{console.log('redis reachable');process.exit(0)}).on('error',e=>{console.log(e.message);process.exit(1)})"
```

Définissez ensuite un mot de passe et observez l'évolution des variables injectées :

```hcl
enable_redis = true
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Le secret explicit-secrets est mis à jour et le pod est redémarré (rolling update). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6379
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

Comparez avec la configuration de base, où `REDIS_URL=redis://<nfs-ip>:6379` était présent et `REDIS_AUTH` absent. Directus continue de fonctionner : il lit `REDIS_HOST` et `REDIS_PORT`, et non `REDIS_AUTH`, et le Redis du serveur NFS n'a pas de mot de passe. Pour utiliser un Redis protégé par mot de passe, définissez également `redis_host` ; le module construit alors une chaîne de connexion complète, incluant le mot de passe, dans un secret Directus `REDIS`.

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = false` : toutes les variables `REDIS_*` et `CACHE_STORE` disparaissent, et Directus se replie sur un cache en mémoire par pod. C'est acceptable avec un seul réplica ; avec plusieurs, une modification de schéma effectuée via un pod peut ne pas apparaître sur un autre tant que son cache n'a pas expiré.
- Pointez `redis_host` vers l'adresse IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`) pour utiliser un Redis managé.

#### Points de vigilance {#watch-out-for-13}

- Une application qui lit `REDIS_URL` doit le construire elle-même une fois que `redis_auth` est défini, car le module cesse de composer une URL plutôt que d'y intégrer le mot de passe.
- Pointer `redis_host` vers une adresse inexistante se déploie correctement et n'échoue qu'à l'intérieur de l'application. Lorsque la segmentation réseau (Lab 6) est activée, la NetworkPolicy autorise l'accès sortant (egress) vers l'hôte Redis configuré.

#### Rétablir {#revert-13}

```hcl
redis_auth = ""
```

---


---

### Lab 16 — Configuration de la base de données (Groupe 16) {#lab-16--database-configuration-group-16}

> **Objectif :** Adapter la connexion à la base de données aux noms de variables attendus par une application, comprendre quels paramètres de base de données sont inertes ou dangereux, et exécuter une véritable rotation de mot de passe.

**Vous allez :** ajouter des variables d'environnement d'alias pour l'hôte, l'utilisateur, le nom, le port et le mot de passe · confirmer que `db_name`/`db_user` ne renomment rien · activer la rotation automatique des mots de passe, la déclencher et confirmer que l'application se reconnecte.
**Durée :** 40 min · **Coût :** faible (un Cloud Run Job de rotation, un service de répartition et un déclencheur Eventarc) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'il fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Type de base de données : MYSQL, POSTGRES, SQLSERVER (ou des versions spécifiques telles que MYSQL_8_0, POSTGRES_15). (par ex., 'MYSQL' ou 'POSTGRES') |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe généré (16–64). **Le modifier sur un déploiement en cours rompt l'authentification à la base de données** jusqu'à ce que le job `db-create` soit relancé. |
| `enable_postgres_extensions` | `true` | Oui | Activer l'installation automatique des extensions PostgreSQL. Applicable uniquement lors de l'utilisation de bases de données PostgreSQL. (par ex., false) |
| `postgres_extensions` | `["uuid-ossp"]` | Oui | Liste des extensions PostgreSQL à installer (par ex., ['postgis', 'uuid-ossp', 'pg_trgm']). Extensions courantes : postgis, cube, earthdistance, unaccent, pg_stat_statements, uuid-ossp, pg_trgm. |
| `enable_mysql_plugins` | `false` | Oui | Activer l'installation automatique des plugins et composants MySQL. Applicable uniquement lors de l'utilisation de bases de données MySQL. (par ex., false) |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer (par ex., ['audit_log', 'validate_password']). Plugins courants : validate_password, audit_log, clone, group_replication, authentication_ldap_simple. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un Cloud Run Job de rotation `<SERVICE>-pw-rotator`, un service de répartition et un déclencheur Eventarc activé par le calendrier de rotation du secret (`secret_rotation_period`). |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes pendant lesquelles le rotateur attend après l'ajout de la nouvelle version du secret avant de désactiver l'ancienne. |
| `sql_instance_name` | `""` | **Non** | Utiliser une instance Cloud SQL spécifique au lieu de découvrir celle de Services_GCP. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `db_name` | `"directus"` | Oui | Inerte pour le nommage : le socle crée toujours la base de données sous un nom préfixé par le tenant dérivé du nom du service et l'injecte en tant que DB_NAME, que le script de démarrage de Directus copie vers DB_DATABASE. Cette valeur ne modifie pas le nom de la base de données. Conservez la valeur par défaut. |
| `db_user` | `"directus"` | Oui | Inerte pour le nommage : le socle crée toujours l'utilisateur de base de données sous un nom préfixé par le tenant dérivé du nom du service et l'injecte en tant que DB_USER, en remplaçant cette valeur. Le mot de passe est généré, stocké dans Secret Manager et injecté en tant que DB_PASSWORD. Conservez la valeur par défaut. |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le nom de la base de données. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le mot de passe de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le port de la base de données. |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'utilisateur de la base de données. |

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
db_name                        = "labgkedb"          # set to prove it is inert
db_user                        = "labgkeuser"
db_host_env_var_name           = "MYAPP_DB_HOST"     # aliases for an app expecting other names
db_user_env_var_name           = "MYAPP_DB_USER"
db_name_env_var_name           = "MYAPP_DB_NAME"
db_port_env_var_name           = "MYAPP_DB_PORT"
db_password_env_var_name       = "MYAPP_DB_PASSWORD"
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mise à jour**. Le pod redémarre avec les nouvelles variables d'environnement ; le job de rotation, le répartiteur et le déclencheur sont créés. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
# Aliases carry the same values as the standard names
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'for v in HOST USER NAME PORT; do echo "$v: $(printenv DB_$v) / $(printenv MYAPP_DB_$v)"; done; [ "$DB_PASSWORD" = "$MYAPP_DB_PASSWORD" ] && echo "password alias matches"'
# HOST: 127.0.0.1 / 127.0.0.1 ...

# db_name/db_user created nothing
gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep -c labgkedb   # 0

# Rotation machinery
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-pw-rotator" --format="value(metadata.name)"
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"
```

À présent, effectuez une vraie rotation du mot de passe, puis faites en sorte que l'application le prenne en compte :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)"   # note the latest version
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)"   # new ENABLED version, old DISABLED

sleep 150   # the Secret Manager -> Kubernetes Secret sync rotates about every 120 s
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
dx_token >/dev/null && echo "login OK with the NEW password"
```

#### Pour aller plus loin {#explore-further-14}

- Ne définissez pas `database_type = "NONE"` pour Directus : le module le configure pour PostgreSQL uniquement (`DB_CLIENT = pg`), il n'aurait donc nulle part où stocker quoi que ce soit. Sur une autre application, `NONE` avec `enable_cloudsql_volume = true` fait échouer l'apply.
- `postgres_extensions` (avec `enable_postgres_extensions = true`) crée des extensions dans la base de données de Directus, par exemple `["postgis"]` avant d'ajouter des champs géométriques ; vérifiez avec `SELECT extname FROM pg_extension`. Les paramètres MySQL de ce groupe ne s'appliquent pas à Directus.
- `enable_postgres_extensions = true` avec `database_type = "MYSQL"` fait échouer l'apply.

#### Points de vigilance {#watch-out-for-14}

- **Ne modifiez pas `database_password_length` sur un déploiement en cours.** Cela écrit une nouvelle version du secret alors que la base de données conserve l'ancien mot de passe, et l'ancienne version est détruite — toutes les connexions échouent jusqu'à ce que `db-create` soit relancé. Utilisez plutôt la rotation.
- Après une rotation, les pods conservent le mot de passe avec lequel ils ont démarré. Les nouvelles connexions à la base de données provenant d'un pod non redémarré échouent dès que l'ancien mot de passe cesse de fonctionner ; redémarrez la charge de travail après l'intervalle de synchronisation (l'étape ci-dessus s'en charge).
- Sur GKE, toutes les variables d'hôte de base de données, y compris `DB_IP` et l'alias d'hôte, se résolvent en `127.0.0.1` (le proxy). Sur Cloud Run, le même alias se résume à l'IP privée de l'instance — ne supposez pas qu'elles correspondent d'une plateforme à l'autre.

#### Rétablir {#revert-14}

```hcl
db_name                       = "directus"
db_user                       = "directus"
db_host_env_var_name          = ""
db_user_env_var_name          = ""
db_name_env_var_name          = ""
db_port_env_var_name          = ""
db_password_env_var_name      = ""
enable_auto_password_rotation = false
rotation_propagation_delay_sec = 90
```

La désactivation de la rotation supprime le job, le répartiteur et le déclencheur ; le mot de passe actuel (mis en rotation) reste valide.

---


---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** Planifier l'exportation de la base de données, effectuer une sauvegarde à la demande et savoir comment en restaurer une.

**Vous allez :** modifier le calendrier CronJob et la rétention des sauvegardes · exécuter un export immédiat et trouver le fichier dans le bucket de sauvegarde · voir ce qu'une restauration nécessite et quelle clé utiliser.
**Durée :** 25 min · **Coût :** faible (stockage dans le bucket de sauvegarde) · **Prérequis / configuration externe :** aucun. Une restauration (étape 4) nécessite un second déploiement.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'il fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Calendrier Cron pour les sauvegardes automatisées de la base de données et de NFS (par ex., '0 2 * * *' pour tous les jours à 2h du matin). Laissez vide pour désactiver les sauvegardes planifiées. |
| `backup_retention_days` | `7` | Oui | Nombre de jours pendant lesquels le job de sauvegarde conserve ses archives dans `gcs-<SERVICE>-backups` : lorsqu'une nouvelle sauvegarde est terminée, il supprime les plus anciennes et conserve les trois plus récentes. Il ne s'agit pas d'une règle de cycle de vie de bucket. |
| `enable_backup_import` | `false` | **Non** | Exécute le job d'importation `<SERVICE>-db-import`, en restaurant `backup_file` dans une base de données **vide**. Il refuse une base de données qui contient déjà des tables. Nécessite une base de données et un `backup_file` (vérifications lors de l'apply). |
| `backup_source` | `"gcs"` | Oui | Conserver sur `gcs` : sur GKE, l'importation lit uniquement le bucket de sauvegardes. `gdrive` est refusé lors de l'apply. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde : 'sql', 'tar', 'gz', 'tgz', 'tar.gz', 'zip' ou 'auto'. Le format 'auto' le détecte à partir de l'extension de fichier. (par ex., 'sql' ou 'tar') |
| `backup_uri` | `""` | **Non** | Non utilisé. Ce module ne transmet pas la valeur ; une importation de base de données ne lit que backup_file, un nom de fichier simple situé dans le bucket de sauvegardes du module. Définissez plutôt backup_file. |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mise à jour**. Le calendrier du CronJob et le paramètre de rétention du job de sauvegarde sont mis à jour. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"    # a new backup-<time>.tar.gz
```

#### Étape 4 — Une restauration, si vous en avez besoin {#step-4--a-restore-if-you-need-one}

Une sauvegarde effectuée par ce module contient la base de données et le disque partagé. Les fichiers importés se trouvent dans le bucket `gcs-$SERVICE-uploads` ; le job de sauvegarde les copie dans le dossier `files/` du bucket de sauvegardes. Une sauvegarde ne peut être restaurée que dans une base de données **vide** ; sur un site qui contient déjà des données, l'importation s'arrête et ne modifie rien. Restaurez donc dans un nouveau déploiement et conservez l'ancien jusqu'à ce que vous ayez vérifié le résultat.

**La clé ne se trouve pas dans la sauvegarde.** Directus stocke les clés des fournisseurs d'IA et les identifiants des déploiements sous la clé `SECRET`. Le nouveau site doit l'obtenir lors de son **premier** déploiement ; sur un site existant, le paramètre ne change rien. Avec une autre clé, la restauration se poursuit et tout le reste est présent, mais ces valeurs ne peuvent pas être lues. La sortie `data_key_secrets` de l'ancien déploiement nomme le secret ; lisez la valeur avec `gcloud secrets versions access latest --secret="<name>" --project="$PROJECT"`.

1. Recherchez le fichier de sauvegarde le plus récent : `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Créez un second déploiement avec **un autre `application_name`**, le `application_version` de l'ancien
   site et `deploy_application = false`. Cela crée la base de données vide et le bucket de sauvegardes, mais
   ne démarre pas Directus. Avec une version plus récente, Directus migre l'ancien schéma au démarrage (`AUTO_MIGRATE = true`).
   Fournissez-lui l'ancienne clé dès maintenant :

   ```hcl
   restore_data_keys = { SECRET = "<the old key>" }
   ```

3. Copiez le fichier d'un bucket à l'autre. `<NEW_SERVICE>` est le nom de service du nouveau
   déploiement :

   ```bash
   gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"
   gcloud storage rsync -r "gs://gcs-$SERVICE-backups/files" "gs://gcs-<NEW_SERVICE>-backups/files"   # the files from the buckets; leave this out if there is no folder files/
   ```

4. Mettez à jour le nouveau déploiement. Le job `<NEW_SERVICE>-db-import` restaure la sauvegarde avant que Directus ne démarre :

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Connectez-vous avec un compte de l' **ancien** site, et ouvrez une collection et un fichier importé dans le Studio. Les mots de passe de l'ancien site s'appliquent, de même que celui de l'administrateur ; le mot de passe du secret du nouveau site ne s'applique pas.
6. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour. Les données restaurées sont conservées.

*Ces étapes sont lues à partir du code ; la restauration n'a pas été exécutée sur Directus.*

#### Pour aller plus loin {#explore-further-15}

- Téléchargez l'export (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) et listez son contenu (`tar tzf <file>`) : `database.sql`, ainsi que le disque partagé sous `nfs_files/`.
- Essayez `enable_backup_import = true` avec `backup_file = ""` : l'apply échoue.

#### Points de vigilance {#watch-out-for-15}

- Une importation ne remplace jamais les données d'un site en cours d'exécution : elle s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et mettez à jour à nouveau.
- `backup_file` est un nom de fichier, pas une URI `gs://`.
- Supprimez ensuite votre job manuel : `kubectl delete job lab-export-now -n "$NS"`.
- `backup_uri` ne fait rien sur ce module : l'importation ne lit que `backup_file`.

#### Rétablir {#revert-15}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---


---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** Exécuter vos propres scripts SQL, dans un ordre garanti, sur la base de données de l'application pendant le déploiement.

**Vous allez :** préparer deux scripts dont l'ordre importe · les exécuter en tant qu'utilisateur de l'application · lire les logs du job prouvant l'ordre d'exécution.
**Durée :** 20 min · **Coût :** négligeable · **Prérequis / configuration externe :** un bucket GCS que vous créez (étape 1). Le module accorde au compte de service de la charge de travail un accès en lecture à ce bucket.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Activer l'exécution de scripts SQL personnalisés depuis GCS lors de l'initialisation. Utile pour injecter des données (seeding), créer des schémas supplémentaires ou exécuter du DDL personnalisé (par ex., false). |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL personnalisés (sans le préfixe gs://, par ex., 'mon-bucket'). Utilisé uniquement lorsque enable_custom_sql_scripts est défini sur true. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe du chemin dans le bucket GCS pour les scripts SQL (par ex., 'scripts/init/'). Les scripts seront exécutés par ordre alphabétique. Nommez les scripts avec des préfixes numériques pour définir l'ordre (par ex., 001_schema.sql, 002_data.sql). Par ex., 'backup.sql'. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécuter les scripts SQL personnalisés en tant qu'utilisateur root de la base de données au lieu de l'utilisateur de l'application. Activez cette option pour les scripts nécessitant des privilèges élevés (par ex., création d'utilisateurs, installation d'extensions). (par ex., false) |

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

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

#### Pour aller plus loin {#explore-further-16}

- Ajoutez `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) et modifiez un script pour que le job soit recréé ; le compteur augmente à chaque exécution car `02` n'est pas idempotent — concevez de vrais scripts pour qu'ils puissent être réexécutés sans risque.
- `custom_sql_scripts_use_root = true` et un script `CREATE EXTENSION IF NOT EXISTS pg_trgm;` montrent dans quels cas le compte root est nécessaire.

#### Points de vigilance {#watch-out-for-16}

- Les scripts s'exécutent dans l'ordre des **noms de fichiers** ; préfixez-les par `01-`, `02-`…
- Les scripts doivent exister avant la mise à jour ; un préfixe manquant fait en sorte que le job ne trouve rien.

#### Rétablir {#revert-16}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le bucket préparé (la tâche 6 le mentionne également) : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Exposer l'application en HTTPS via le balanceur de charge global Gateway API — avec un certificat `nip.io` sans configuration ou votre propre domaine —, et contrôler son IP statique.

**Vous allez :** activer la passerelle (Gateway) avec `enable_custom_domain = true` et sans domaine · observer le certificat géré devenir ACTIVE et naviguer vers `https://<a-b-c-d>.nip.io` · voir la sonde de santé de la passerelle refléter votre sonde de vivacité · apprendre ce que fait le renommage de l'IP statique.
**Durée :** 40 min (l'émission du certificat représente la majeure partie) · **Coût :** un balanceur de charge d'application externe global et une IP statique globale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Tags réseau appliqués aux nœuds et pods GKE. Utilisés pour cibler les règles de pare-feu VPC. Le tag par défaut 'nfsserver' est requis pour la connectivité NFS lorsque enable_nfs est true. Ajoutez des tags supplémentaires si nécessaire pour des règles de pare-feu personnalisées (par ex., ['allow-ingress', 'nfsserver']). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine lui-même les tags de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Définissez sur true pour activer la configuration d'un domaine personnalisé via l'API Gateway de Kubernetes avec des certificats SSL. Lorsqu'il est activé, une passerelle avec une IP statique sera automatiquement provisionnée (par ex., false). |
| `application_domains` | `[]` | **Non** | Liste des domaines personnalisés pour l'application (par ex., ['app.example.com', 'www.example.com']). Si enable_custom_domain est true et que cette liste est vide, un domaine nip.io basé sur l'IP statique générée automatiquement sera utilisé pour les tests. |
| `reserve_static_ip` | `true` | Oui | Réserver une IP externe statique pour une configuration de point de terminaison prévisible (vrai/faux). Recommandé pour la production. |
| `static_ip_name` | `""` | **Non** | Nom de l'IP statique réservée. Laissez vide pour une génération automatique à partir du préfixe de ressource. |

#### Étape 1 — Configurer {#step-1--configure-17}

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

**Ce sont les valeurs par défaut de Directus : la base s'exécute déjà derrière la passerelle** (Tâche 1, étape 4), les appliquer ne change donc rien. Utilisez ce lab pour inspecter la passerelle, puis déplacez-la vers votre propre domaine (`application_domains = ["directus.example.com"]`, et après l'apply un enregistrement `A` pointant vers l'IP de la passerelle) ou, dans la section *Explore further*, désactivez-la.

#### Étape 2 — Appliquer {#step-2--apply-17}

Uniquement si vous définissez un domaine : **Mise à jour** (avertissement : `enable_custom_domain` n'est pas update-safe). Les objets ci-dessous existent déjà depuis la configuration de base : une IP globale `$SERVICE-gateway-ip`, une passerelle `$PREFIX-gateway`, un HTTPRoute `$PREFIX-route`, un `HealthCheckPolicy`, un `GCPBackendPolicy`, et des objets Certificate Manager `$SERVICE-cert-nipio` / `$SERVICE-cert-map`. L'adresse régionale `$SERVICE-lb-ip` est **libérée** (la passerelle possède désormais l'adresse stable). ~10 minutes, puis jusqu'à une heure pour le certificat.

#### Étape 3 — Vérifier {#step-3--verify-17}

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors liveness_probe (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /server/ping

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s "https://$HOST/server/ping"; echo      # pong
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL $PUBLIC_URL'   # both https://<a-b-c-d>.nip.io
```

Une nouvelle passerelle peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir indiqué `PROGRAMMED`, et l'émission du certificat prend généralement entre 10 et 60 minutes. Ne diagnostiquez pas le module pendant cette fenêtre.

#### Pour aller plus loin {#explore-further-17}

- **Confirmer qu'il n'y a pas d'autre porte d'entrée.** `kubectl get svc "$SERVICE" -n "$NS"` affiche désormais `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la passerelle est active, un paramètre `LoadBalancer` est créé sous la forme `ClusterIP`, de sorte que rien n'atteint les pods contournant IAP ou Cloud Armor. L'ancienne IP L4 est libérée lorsque vous activez la passerelle, et une nouvelle est attribuée si vous la désactivez à nouveau. `NodePort` n'est pas converti et ses ports de nœud ne se trouvent pas derrière la passerelle — évitez-le avec IAP ou Cloud Armor.
- **Désactiver la passerelle** avec `enable_custom_domain = false` : le service devient un véritable `LoadBalancer` doté de sa propre IP, et `PUBLIC_URL` suit la nouvelle adresse au prochain démarrage du pod. Les liens d'e-mail et d'OAuth de Directus pointent alors vers cet endroit, effectuez donc cette opération avant de configurer le SSO, et non après.
- **Renommage de l'IP statique (non update-safe) :** `static_ip_name = "lab-gke-ip"` réattribue une adresse à la passerelle — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat. Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Définissez `network_tags = ["lab-tag", "nfsserver"]` et confirmez que rien ne change (`kubectl get nodes -o wide` ne montre aucun nouveau tag, le NFS est toujours monté).

#### Points de vigilance {#watch-out-for-17}

- Activer ou désactiver la passerelle modifie l'adresse publique : activée, l'IP du LB régional est libérée ; désactivée, une nouvelle IP régionale est réservée. Mettez à jour les enregistrements DNS et les favoris en conséquence.
- Utilisez la forme avec **tiret** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec des points résout également l'adresse mais n'a pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste à l'état `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la passerelle.

#### Rétablir {#revert-17}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

Il s'agit de la configuration de base. Si vous avez désactivé la passerelle, la réactiver crée une nouvelle IP globale, un nouvel hôte `nip.io` et un nouveau certificat : réexécutez la tâche 1, étape 4 pour actualiser `HOST` et `URL`. Supprimez tout enregistrement DNS que vous auriez créé.

---


---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant qu'quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la Gateway · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée aboutir.
**Temps :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est déconseillée) ; la Gateway active (`enable_custom_domain = true` du lab 19, ou `enable_cloud_armor = true` du lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les contrôles au moment du plan s'exécutent sans elle.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Modifiable sans recréation | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Activer Identity-Aware Proxy (IAP) pour l'authentification et l'autorisation via la passerelle Kubernetes Gateway. Nécessite que enable_custom_domain ou enable_cdn soit défini à true. IAP offre une sécurité Zero Trust avec l'authentification Google, protégeant votre application avec un contrôle d'accès de niveau entreprise. (ex. : false) |
| `iap_authorized_users` | `[]` | Oui | Liste des e-mails d'utilisateurs autorisés à accéder via IAP (ex. : ['user:alice@example.com', 'serviceAccount:ci@project.iam.gserviceaccount.com']). Les utilisateurs doivent posséder un compte Google. Les comptes de service peuvent être utilisés pour un accès automatisé. |
| `iap_authorized_groups` | `[]` | Oui | Liste des groupes Google autorisés à accéder via IAP (ex. : ['group:engineering@example.com']). L'utilisation de groupes simplifie la gestion des accès. Au moins l'un des paramètres iap_authorized_users ou iap_authorized_groups doit être spécifié lorsque IAP est activé. |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth pour IAP. Requis lorsque enable_iap est à true. Créez-le dans Google Cloud Console > APIs & Services > Credentials. |
| `iap_oauth_client_secret` | `""` | Oui | Secret client OAuth pour IAP. Requis lorsque enable_iap est à true. Créez-le dans Google Cloud Console > APIs & Services > Credentials. |
| `iap_support_email` | `""` | Oui | Contact de support pour l'écran de consentement. Requis (vérification au moment du plan). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → OAuth consent screen** : configurez-le (type *Internal* si votre projet est dans une organisation, sinon *External*), avec votre e-mail de support.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID**, type **Web application**. Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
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

Essayez d'abord **sans** l'ID client et le secret : le plan échoue avec l'erreur *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* — ainsi que le contrôle associé pour une identité autorisée. Renseignez-les ensuite et faites un **Update**. ~5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous arrivez sur la page de connexion Directus, qui demande toujours les identifiants Directus. Un utilisateur ne figurant pas sur la liste voit une page d'accès refusé d'IAP.

#### Pour aller plus loin {#explore-further-18}

- Les clients API qui utilisent des jetons statiques Directus doivent désormais également passer par IAP : attribuez-leur un compte de service avec `roles/iap.httpsResourceAccessor` et un jeton d'identité, ou maintenez-les au sein du VPC.
- Essayez `enable_cdn = true` avec IAP activé : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."*

#### Points de vigilance {#watch-out-for-18}

- IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est active, un service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de deuxième adresse (voir le lab 19 *Explore further*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il ouvre donc également d'autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée au moment du plan plutôt que de bloquer l'accès à tout le monde.

#### Rétablir {#revert-18}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` vers `https://$HOST/` renvoie à nouveau 200. Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

---


---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément ce que fait `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor (ce qui active la Gateway avec un certificat `nip.io` même sans le lab 19) · trouver la stratégie associée au service de backend de la Gateway · voir les sondes SQLi/XSS passer de 200 à 403 · activer le CDN hors bande.
**Temps :** 35 min (propagation des règles ~5–10 min) · **Coût :** une stratégie Cloud Armor (frais mensuels + par règle) et l'équilibreur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Modifiable sans recréation | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Crée la stratégie `<SERVICE>-waf-policy` (SQLi, XSS, LFI, RCE aux priorités 1000–1003 ; bannissement basé sur le débit de 500 req/min par IP à 2000 ; autorisation par défaut) et l'associe via `GCPBackendPolicy`. Active la Gateway. Nécessite `service_type = "LoadBalancer"` ou `enable_custom_domain` (vérification au moment du plan). |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR admin. IP autorisées pour un accès privilégié. (ex. : ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Avec Armor activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; avec Armor désactivé, aucune stratégie n'est associée. |
| `enable_cdn` | `false` | Oui | Définir sur true pour activer Cloud CDN via GCPBackendPolicy pour une diffusion de contenu plus rapide à l'échelle mondiale. Configure automatiquement l'API Gateway avec les paramètres CDN. (ex. : false) |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Update** (attention : `enable_cloud_armor` n'est pas modifiable sans recréation). Si la Gateway n'était pas déjà active (lab 19 annulé), elle est créée maintenant avec un certificat `nip.io`, et l'IP du LB régional est libérée. ~10 minutes, plus le temps de génération du certificat.

#### Étape 3 — Vérifier {#step-3--verify-19}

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
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

Activez le CDN vous-même (le module ne le peut pas), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-19}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/server/ping"; done | sort | uniq -c`) — une fois que la règle basée sur le débit se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles du WAF.

#### Points de vigilance {#watch-out-for-19}

- Les règles prennent **5 à 10 minutes** à se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de stratégie — seule la propre stratégie du module est toujours associée.
- Armor protège uniquement la Gateway. Une IP L4 externe restante sur le Service (lab 19 *Explore further*) n'est pas protégée.
- Un paramètre CDN que vous ajoutez hors bande est géré par le contrôleur Gateway de GKE, qui peut le réinitialiser lors de sa réconciliation — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-19}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La stratégie est détachée et supprimée ; la Gateway elle-même reste, car la base de référence de Directus comporte `enable_custom_domain = true`.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module crée (ou refuse honnêtement de créer) un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Durée :** 15 min · **Coût :** volume Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Yes | Crée un périmètre standard avec des niveaux d'accès pour le VPC, les IP administratives, IAP et CI/CD. Ignore l'action avec un avertissement (et signale `vpc_sc_enabled = false`) lorsqu'aucune organisation n'est trouvée, que `admin_ip_ranges` est vide ou que le déployeur n'a pas les permissions. |
| `vpc_cidr_ranges` | `[]` | Yes | CIDR VPC pour le niveau d'accès réseau ; vide = découvert (valeur de repli `10.0.0.0/8`). |
| `vpc_sc_dry_run` | `true` | Yes | Journalise les violations sans bloquer. Conservez `true` tant que les journaux ne sont pas propres. |
| `organization_id` | `""` | Yes | Nécessaire pour les projets imbriqués dans un dossier ; découvert automatiquement sinon. |
| `enable_audit_logging` | `false` | **No** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge dans le projet. Capture les événements DATA_READ, DATA_WRITE et ADMIN_READ en plus de ADMIN_WRITE par défaut. Recommandé pour les environnements sensibles en matière de conformité. Augmente le volume de journaux et les coûts de stockage Cloud Logging associés. |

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

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

curl -s "$URL/server/ping" >/dev/null   # generate a secret read on the next pod start, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme indiquent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-20}

- Dans **IAM et administration → Journaux d'audit**, consultez les cases à cocher par service configurées par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violation avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-20}

- Les configurations d'audit sont **globales au projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux de simulation (dry-run) peut interrompre simultanément les récupérations d'images, le proxy Cloud SQL et les lectures Secret Manager.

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

2. **Mettre à l'échelle** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** (mettre à jour) sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, la mise à l'échelle est donc une modification de configuration et non un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le prochain apply). Le HPA ne réduit jamais la taille en dessous de 1 réplica, donc `min_instance_count = 0` ne met pas l'application en veille ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** (mettre à jour) sur la page des détails du déploiement ; une nouvelle image est compilée et les pods sont remplacés (Recreate tant que NFS est monté, attendez-vous donc à une courte interruption).

4. **Redémarrer les pods** pour intégrer des secrets pivotés ou une image republiée :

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

7. **Inspecter la base de données** — l'instance partagée utilise une IP privée, vérifiez-la donc du point de vue de l'application plutôt qu'en vous connectant depuis votre station de travail :

   ```bash
   dx_token >/dev/null && echo "login OK: the database answered"
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Directus request and error log
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="gkeapp"` pour l'application seule, ou `severity>=ERROR` pour les échecs.

2. **Surveillance** — avec `support_users` configuré (Lab 2), ouvrez **Surveillance → Tableaux de bord → App_GKE Application - GKE Dashboard**, et examinez **Alerting → Policies** (utilisation du processeur et de la mémoire, plus votre alerte du Lab 10) et **Tests de disponibilité** (Lab 10). La page **Google Kubernetes Engine → Charges de travail** affiche le processeur, la mémoire et le nombre de redémarrages par pod.

3. **Vue de l'équilibreur de charge** — une fois la passerelle (Gateway) active (Labs 19–21), **Services réseau → Équilibrage de charge** affiche le taux de requête, la latence et l'état des serveurs backend, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les types de pannes observés lors du test de ce module groupe par groupe sur un projet en direct.

- **L'apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son état en empruntant l'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Les versions précédentes considéraient cela comme « pas de cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan (fail the plan)** avec le message *"Cluster '…' was discovered … but its status could not be read"* et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'attribution de l'emprunt d'identité, ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` correspond à un **arrêt par la sonde (probe kill)**, et non à un dépassement de mémoire (out-of-memory, qui signale `OOMKilled`). Vérifiez que le chemin de la sonde renvoie un code littéral 200 au niveau du pod (Tâche 2, étape 3).
- **`/` indique "DB unavailable" ou `/db` renvoie 500 :** confirmez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Si la segmentation réseau est activée (Lab 6), vérifiez la règle Cloud SQL de la NetworkPolicy. Après une rotation de mot de passe, redémarrez les pods (Lab 16).
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` signale `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est décompté du budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de s'exécuter silencieusement.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (Lab 8 ; augmentez le quota ou utilisez des suffixes de mémoire binaires), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota processeur du projet — réduisez la taille des autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La passerelle (Gateway) renvoie 503 / 404 / pas de TLS :** attendez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du pod — la vérification de santé de la passerelle nécessite un code littéral `200`, tandis que le kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'est d'aucune utilité ; fiez-vous à la réponse HTTP à travers l'équilibreur de charge.
- **Un paramètre a été appliqué ("applied") mais rien n'a changé :** consultez la section *Watch out for* (Points de vigilance) du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (création uniquement), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (inactifs sur un socle), et les clés d'objet mal orthographiées (ignorées silencieusement).
- **La mise à jour du StatefulSet échoue avec "Missing Resource Identity After Update" :** un bug du fournisseur. Relancez **Update** (mettre à jour) sans modification ; lors des tests, la deuxième exécution a réussi dans les deux cas.
- **Échec de la compilation ou de la mise en miroir de l'image :** consultez **Cloud Build → History** (Historique) ; la charge de travail conserve son image précédente.
- **Erreurs 403 / de permission provenant de l'application :** le pod s'exécute en tant que compte de service Kubernetes associé via Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce compte de service `secretAccessor` (le module s'en charge pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* (Pièges de configuration) du guide de configuration pour connaître les particularités liées à chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments** (déploiements), ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete** (supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue de suppression) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé : la charge de travail Kubernetes
et l'espace de noms, la base de données et l'utilisateur, les secrets Secret Manager, les buckets GCS,
les jobs Kubernetes, la passerelle (Gateway) et les IP statiques, la politique Cloud Armor et les objets de surveillance. Les ressources détenues par **Services_GCP**
(le VPC, le cluster GKE, le Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne
sont pas supprimées ici.

**Ce que les labs thématiques laissent derrière eux — supprimez-les vous-même :**

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées/inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 18 | Votre bucket SQL étagé | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les chez votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lors de la suppression de la passerelle |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; politique de projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son équilibreur de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

---

### Notes propres à Directus pour les tâches 3 à 6 {#directus-specific-notes-for-tasks-36}

- **Mise à niveau de Directus.** Définissez `application_version` sur un tag de version exact (Lab 3). L'image est
  reconstruite à partir de ce tag, et `directus bootstrap` applique les migrations de base de données au
  premier démarrage du nouveau pod (`AUTO_MIGRATE = true`). Effectuez d'abord un export (Lab 17) : une migration ne
  peut pas être annulée par un retour arrière. `application_version = "latest"` signifie `11.17.4`, la version avec laquelle ce module a été testé.
  Directus 12 n'est pas accepté en raison de son changement de licence (Lab 3).
- **Mot de passe administrateur.** Le premier administrateur est créé une seule fois, à partir du secret admin-password, lors
  du premier démarrage. Faire pivoter ce secret ultérieurement ne modifie pas le mot de passe de l'utilisateur existant ; modifiez-le
  dans le Studio.
- **Pod non prêt, `connect ETIMEDOUT` dans le journal.** Directus ne parvient pas à joindre Redis : comparez
  `REDIS_HOST` avec `NFS_SERVER_IP` (Lab 2, étape 3) et vérifiez que `enable_nfs` est toujours activé.
- **Passerelle (Gateway) 503 avec un pod Ready.** Vérifiez que le chemin de la sonde de santé renvoie un code 200 littéral de l'intérieur
  du cluster : `kubectl exec -n "$NS" "$WL" -c "$APP" -- node -e "fetch('http://127.0.0.1:8055/server/ping').then(r=>console.log(r.status))"`.
- **Suppression (tear-down).** La destruction du déploiement supprime le bucket `uploads` ainsi que tous les fichiers importés
  (`force_destroy`). Copiez-le d'abord si vous avez besoin des fichiers :
  `gcloud storage cp -r "gs://gcs-$SERVICE-uploads" ./directus-uploads`.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; elles sont définies par la plateforme.

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface. Ne pas modifier sauf en cas de personnalisation du module. (ex. : "Directus: Deploy Directus open data platform on Google Kubernetes Engine with managed PostgreSQL, Cloud Storage integration, and automated migrations.") |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant vers la documentation externe de ce module. Affichée dans l'interface de la plateforme comme référence d'aide. Métadonnées uniquement. (ex. : 'https://docs.radmodules.dev/docs/modules/Directus_GKE') |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre de déploiement. Métadonnées uniquement. (ex. : ['Services_GCP']) |
| `requires_services` | voir `variables.tf` | **Non** | Carte explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut des variables propres à Services_GCP. La plateforme lit cette carte (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester à false pour le chemin de déploiement automatisé : la machine virtuelle Compute Engine NFS+Redis gratuite (create_network_filesystem) est obtenue par chaque déploiement automatisé ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, jamais demandée d'elle-même par une chaîne de dépendances automatisée. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. (ex. : ["Cloud Run", "Cloud SQL (PostgreSQL 15)", "Artifact Registry"]) |
| `credit_cost` | `110` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. (ex. : 100) |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si défini sur true, les utilisateurs doivent disposer de suffisamment de crédits pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur true pour qu'il soit répertorié publiquement dans le catalogue ; false le réserve aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque défini sur true, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur false pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir un support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. Remplacez cette valeur par un compte de service propre au projet pour les déploiements en production. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `application_description` | `"Directus CMS on GKE Autopilot"` | Oui | Brève description de l'application. Cette variable est présente pour la compatibilité des interfaces mais n'est pas transmise à App_GKE — la variable `description` contrôle le champ de description de l'application et prend le pas sur le point d'appel App_GKE. Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_image_source` | `"custom"` | Oui | Source de l'image de conteneur : 'prebuilt' (utiliser l'image existante du registre) ou 'custom' (construire à partir du Dockerfile). (ex. : 'prebuilt' ou 'custom') Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_image` | `""` | Oui | Image de conteneur préconstruite (ex. : 'nginx:latest', 'us-docker.pkg.dev/cloudrun/container/hello'). Obligatoire lorsque container_image_source='prebuilt' sauf si l'on utilise un application_module. Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_resources` | voir `variables.tf` | Oui | Limites des ressources du conteneur. Spécifiez le processeur (ex. : '1000m' pour 1 vCPU) et la mémoire (ex. : '512Mi', '2Gi'). Exemple : &#123; cpu_limit = "value", memory_limit = "value", cpu_request = null, mem_request = null }. Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_build_config` | voir `variables.tf` | Oui | Configuration personnalisée de build du conteneur. Obligatoire lorsque container_image_source='custom'. Fournissez le chemin ou le contenu du Dockerfile, le contexte de build et des arguments de build optionnels. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", dockerfile_content = null, context_path = ".", build_args = &#123;, artifact_repo_name = null, artifact_repo_name = null, artifact_repo_name = null }, artifact_repo_name = null }. Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `network_name` | `""` | Oui | Nom du réseau VPC à utiliser pour ce déploiement. Laissez vide pour découvrir automatiquement un unique réseau géré par Services_GCP. Obligatoire lorsqu'il existe plusieurs réseaux gérés par Services_GCP dans le projet. Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_multi_cluster_service` | `false` | Oui | Active les services multi-clusters (MCS) en créant un ServiceExport pour l'application. Permet au service d'être consommé depuis d'autres clusters GKE du même parc (fleet). Nécessite l'activation de la fonctionnalité GKE Hub Multi-Cluster Services sur le cluster. Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Sélection du cluster. Stratégie de choix du cluster cible. (ex. : 'explicit', 'round-robin' ou 'primary') Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | Plage CIDR pour le sous-réseau GKE intégré (inline) créé lorsqu'un VPC Services_GCP existe mais qu'aucun cluster GKE n'est présent. Ne doit pas chevaucher d'autres sous-réseaux du VPC. Chaque déploiement App_GKE partageant le même VPC doit utiliser un CIDR distinct. (ex. : '10.201.0.0/24') Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `application_database_name` | `"gkeappdb"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL. Injecté dans l'application en tant que variable d'environnement DB_NAME. Utilisé uniquement lorsque database_type n'est pas 'NONE'. (ex. : 'app_db', 'crm_production') Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. REMARQUE : cette valeur ne nomme PAS la base de données. Les deux modules socles (Foundations) dérivent le nom réel de la base de données du NOM DU SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservée pour la compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"gkeappuser"` | Oui | Nom d'utilisateur de l'utilisateur de base de données créé pour l'application. Injecté dans l'application en tant que variable d'environnement DB_USER. Utilisé uniquement lorsque database_type n'est pas 'NONE'. (ex. : 'app_user', 'crm_svc') Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux modules socles (Foundations) dérivent l'utilisateur réel du NOM DU SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservée pour la compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `backup_file` | `"backup.sql"` | Oui | Nom du fichier à importer, dans le bucket de sauvegardes. Lu uniquement lorsque `enable_backup_import = true`. |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les Secrets Kubernetes, en contournant les lectures de sources de données Secret Manager. Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `scripts_dir` | `""` | Oui | Chemin d'accès au répertoire contenant les scripts d'initialisation et utilitaires. Par défaut, le répertoire de scripts intégré au module est utilisé lorsqu'il est laissé vide. À remplacer en cas de fourniture de scripts personnalisés depuis un module wrapper. Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `application_module` | `""` | Oui | Sélectionnez un module d'application préconfiguré pour une configuration automatique. Laissez vide ou à null pour une configuration manuelle. Lors de l'utilisation d'un module, l'image de conteneur, le port, le type de base de données, les limites de ressources et d'autres paramètres sont configurés automatiquement. Vous pouvez toujours remplacer n'importe quelle valeur de module en définissant explicitement la variable correspondante. Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `impersonation_service_account` | `""` | Oui | Adresse e-mail du compte de service à usurper (emprunt d'identité) lors de l'appel des API GCP depuis des scripts shell (scripts de découverte, mise en miroir d'images, configuration NFS, etc.). Nécessaire pour les déploiements inter-projets où l'exécuteur Terraform ne dispose pas de permissions directes sur le projet. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (ex. : 'deployer@my-project.iam.gserviceaccount.com') |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend que le job de configuration de la base de données (db-create) se termine avant d'avorter, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai d'attente global du build. Définissez-le au moins sur la durée d'exécution propre au job augmentée d'une marge. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume Kubernetes pour le montage. |
| `prereq_subnet_cidr_override` | `""` | **Non** | Remplacement du sous-réseau VPC intégré (inline). Intégré uniquement. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le Service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reprend la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, sa définition n'a donc aucun effet ici. Par défaut, une liste vide, ce qui génère exactement le Service que ce module générait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | Plan de contrôle du cluster intégré `/28`. Intégré uniquement. |
| `job_active_deadline_seconds` | `3600` | Oui | Budget de temps horloge pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB et non du démarrage du pod. Sur Autopilot, cette distinction importe : le cluster passe à zéro, de sorte que le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. Il s'agit également d'un budget unique partagé entre toutes les tentatives de backoff_limit. Déclaré ici pour refléter le module socle (Foundation) ; main.tf ne le transmet pas, la valeur par défaut propre à App_GKE s'applique donc — le même modèle inerte que job_execution_wait_timeout. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Identity | Router les alertes de surveillance vers les bonnes personnes et appliquer des libellés d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes générées |
| Lab 3 — Application Identity | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans modifier les noms des ressources, et comprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime & Scaling | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, comparer VPA et HPA, et identifier quels paramètres d'exécution ne prennent effet qu'à la création |
| Lab 5 — Environment Variables & Secrets | Injecter des configurations en clair et des secrets Secret Manager dans le pod, et observer la relocalisation automatique des valeurs apparentées à des identifiants dans un Secret Kubernetes |
| Lab 6 — GKE Backend Config | Configurer le Service Kubernetes (ports, affinité), la stratégie de déploiement et la période de grâce, et verrouiller l'espace de noms avec une NetworkPolicy sans interrompre le trafic |
| Lab 7 — StatefulSet / PVC | Convertir la charge de travail en StatefulSet avec un disque persistant par réplica et **prouver** la persistance via un cycle écriture-redémarrage-lecture |
| Lab 8 — Resource Quota | Plafonner la consommation de l'espace de noms avec un ResourceQuota dimensionné pour garantir le bon déroulement des mises à jour progressives |
| Lab 9 — Reliability | Maintenir l'application disponible pendant les mises à niveau des nœuds grâce à un PodDisruptionBudget et répartir les réplicas entre les zones |
| Lab 10 — Observability | Ajuster les sondes de démarrage, de vivacité et de disponibilité (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité ainsi qu'une alerte personnalisée |
| Lab 11 — Workload Automation | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service associé que l'application atteint via une URL injectée |
| Lab 12 — CI/CD | Signer l'image pour Binary Authorization et lire la règle associée ; analyser le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Déplacer le montage NFS partagé, prouver que les fichiers survivent à un redémarrage, et comprendre pourquoi le NFS fournit également Redis |
| Lab 14 — Cloud Storage | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur non-root de l'application et le chiffrer avec une clé CMEK |
| Lab 15 — Redis Cache | Pointer l'application vers un hôte et un port Redis, et observer l'impact de la configuration d'un mot de passe sur les éléments injectés |
| Lab 16 — Database Configuration | Créer des alias pour les variables de connexion à la base de données pour les applications aux noms non standard et exécuter une rotation de mot de passe réelle sans interruption |
| Lab 17 — Backup & Maintenance | Programmer le CronJob d'exportation de la base de données, exécuter une sauvegarde à la demande et identifier les prérequis d'une restauration |
| Lab 18 — Custom SQL Scripts | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données de l'application |
| Lab 19 — Access & Networking | Placer l'application derrière l'équilibreur de charge de l'API Gateway avec un certificat HTTPS `nip.io` sans configuration (ou votre propre domaine) et contrôler son adresse IP statique |
| Lab 20 — Identity-Aware Proxy | Exiger une connexion Google en amont de l'application à l'aide d'IAP |
| Lab 21 — Cloud Armor & CDN | Associer un WAF Cloud Armor bloquant les injections SQL et les failles XSS tout en appliquant une limitation du taux de requêtes, et identifier les actions réelles et fictives de `enable_cdn` |
| Lab 22 — VPC Service Controls & Audit Logging | Activer l'historique d'audit du projet ; étudier un périmètre VPC Service Controls en mode simulation (dry-run) |
