---
title: "Coder sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Coder sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Coder_GKE.md @ 3ab7d334 sha256:117e85eb5adc -->

# Coder sur GKE Autopilot — Guide de lab {#coder-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Coder_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 40 à 55 minutes, dont une grande partie à attendre le premier déploiement et le certificat de la Gateway ; chaque lab de fonctionnalité prend 10 à 40 minutes ; l'ensemble des labs de bout en bout prend environ 9 heures.

Coder est une plateforme open-source auto-hébergée pour des environnements de développement distants définis sous forme de code avec des templates Terraform. Son plan de contrôle est un unique binaire Go, `coder server`, qui dessert l'interface web et l'API, exécute un provisionneur intégré, conserve **l'intégralité** de son état dans PostgreSQL et applique ses propres migrations de schéma au démarrage. Le module **Coder sur GKE Autopilot** déploie ce plan de contrôle sous forme de Deployment Kubernetes sur le cluster GKE Autopilot partagé, adossé à Cloud SQL pour PostgreSQL 15 via un sidecar Cloud SQL Auth Proxy, avec une Gateway et un certificat géré par Google sur un nom d'hôte `nip.io` en façade. Il s'agit d'une fine surcouche : les éléments spécifiques à Coder proviennent de la configuration d'application Coder partagée — une image personnalisée construite comme une fine couche au-dessus de `ghcr.io/coder/coder` (épinglée à `v2.24.1` pendant que `application_version` est `latest`), dont le point d'entrée assemble le `CODER_PG_CONNECTION_URL` de Coder à partir des variables `DB_*` de la plateforme et définit `CODER_ACCESS_URL` à partir de l'URL du service avant de lancer `coder server` sur le port 3000, ainsi qu'un job `db-init` qui crée le rôle de base de données et la base de données. Coder n'a pas besoin de secret propre (il génère ses clés de signature et les stocke dans PostgreSQL), ni de partage NFS, ni de Redis ; ces deux derniers sont désactivés par défaut. Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_GKE.

Le module déploie **uniquement le plan de contrôle**. Il ne crée aucun template Coder et n'exécute aucun workspace ; la création de workspaces nécessite un template et une cible de calcul que vous ajoutez ensuite dans Coder.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les templates et workspaces de Coder. Il s'agit de nombreux labs en un : tout le monde déploie et vérifie un socle de base, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 à 2).** Déployez un profil de base avec les valeurs par défaut et vérifiez-le, y compris la connexion en tant que propriétaire de Coder. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables du formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après le socle de base, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son durée, son coût et ses prérequis, puis vous guide à travers les étapes de configuration, apply, vérification, exploration et retour arrière.
- **Partie 3 — Exploitation, observabilité, résolution des incidents, suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code du module socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *Vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous saurez faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Coder avec les valeurs par défaut, vous connecter en tant que propriétaire et identifier chaque ressource créée | 40–55 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers les destinataires et appliquer des libellés d'attribution des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générés | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans modifier les noms de ressources, et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et apprendre quels paramètres d'exécution ne prennent effet qu'à la création | 30 min | Oui (plus de pods) | Aucune |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets Secret Manager dans le pod, et observer le déplacement automatique des valeurs ayant l'apparence de secrets vers un Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Isoler l'espace de noms de Coder avec une NetworkPolicy sans rompre le trafic vers la base de données ou l'équilibreur de charge, et affiner les délais d'arrêt et de déploiement | 25 min | Non | Le service mesh et les services multi-clusters nécessitent des fonctionnalités de la plateforme (optionnel) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en un StatefulSet doté d'un disque persistant par réplica et **prouver** la persistance avec un cycle écriture-redémarrage-lecture | 35 min | Oui (un disque de 10 Go par réplica) | Aucune |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner la consommation de l'espace de noms à l'aide d'un ResourceQuota dimensionné pour que les mises à jour progressives continuent de fonctionner | 15 min | Non | Aucune |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Maintenir l'application disponible lors des mises à niveau des nœuds grâce à un PodDisruptionBudget et répartir les réplicas sur plusieurs zones | 20 min | Oui (un second réplica) | Aucune |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes de démarrage, de vivacité et de disponibilité (qui pilotent également le contrôle de santé de la Gateway), et ajouter un test de disponibilité et une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucune |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application joint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucune |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Déplacer le montage NFS partagé, prouver que les fichiers survivent à un redémarrage, et comprendre pourquoi NFS fournit également Redis | 20 min | Non | Aucune |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur applicatif non root et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucune |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Pointer l'application vers un hôte/port Redis et observer comment la définition d'un mot de passe modifie ce qui est injecté | 15 min | Non | Aucune |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Ajouter des extensions et des alias de variables d'environnement à la base de données PostgreSQL de Coder, et exécuter une véritable rotation de mot de passe prise en compte par Coder au redémarrage | 40 min | Faible (job de rotation) | Aucune |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifier le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et identifier les prérequis d'une restauration | 25 min | Faible (bucket de sauvegarde) | Aucune |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS vers la base de données de l'application | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Placer l'application derrière l'équilibreur de charge Gateway API avec un certificat HTTPS `nip.io` sans configuration (ou votre propre domaine) et contrôler son IP statique | 40 min | Oui (équilibreur de charge global + IP) | Domaine propre optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google en amont de l'application avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Associer un WAF Cloud Armor qui bloque les injections SQL et les failles XSS tout en appliquant une limitation de débit, et observer ce que fait (ou ne fait pas) `enable_cdn` | 35 min | Oui (politique Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit du projet ; étudier un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le plan de contrôle Coder depuis la plateforme RAD, vous y connecter en tant que propriétaire et localiser toutes les ressources qu'il provisionne dans le cluster et le projet.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en consultant la charge de travail déployée, le job, le bucket, le secret ou la politique.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte automatiquement si le projet cible en dispose déjà et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que le `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et
  `gcloud auth application-default login` complétés.
- Le rôle IAM **Propriétaire du projet** (Project Owner) (ou équivalent) sur le projet, pour pouvoir lire le cluster, Cloud SQL, Secret Manager et Monitoring. `kubectl` nécessite au moins le rôle **Développeur Kubernetes Engine**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement sur celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir un code de vérification** (**Get verification code**), exécutez les commandes affichées en tant que propriétaire du projet, puis cliquez sur **Vérifier** (**Verify**)) et d'attribuer le rôle **Propriétaire** (**Owner**) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifient ensuite à l'aide du bouton **Mettre à jour** (**Update**) sur la page du déploiement après avoir coché la case **Activer le mode avancé** (**Enable advanced mode**), accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="coder"              # application_name (Group 3) — change if you chose another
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

D'autres variables proviennent du déploiement en cours d'exécution et sont définies dans la tâche 2 : `HOST` (le nom d'hôte HTTPS public), `URL`, `INSTANCE`, `DB_SECRET` et — une fois que vous aurez créé le premier compte Coder — `CODER_EMAIL` et `CODER_PW`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Déploiements** (**Deployments**), cliquez sur **Mettre à jour** (**Update**), cochez **Activer le mode avancé** (**Enable advanced mode**) pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Sécurité de la mise à jour.** Le tableau des paramètres de chaque lab comporte une colonne **Mise à jour sécurisée** (**Update-safe**) issue des propres métadonnées du module. Un champ marqué comme sécurisé peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce marqueur affiche un avertissement avant sa modification, car le changement peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Appliquer la mise à jour sécurisée** (**Enforce Update Safe**), les champs non marqués sont en lecture seule — il s'agit d'une protection de la plateforme pour un déploiement de production, pas d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis continuez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors d'une mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel.
- **La validation au moment du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue à l'étape du **plan** avec un message d'erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en montrent délibérément un.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis faites un **Retour arrière** (**Revert**) (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause d'un changement.
- **Vérifier en consultant la ressource déployée.** Chaque étape de vérification lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'endpoint, ou une séquence écriture-redémarrage-lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres ont affiché un statut vert sans rien modifier (ils sont signalés dans la section *Attention à* de chaque lab). Une application réussie (verte) ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

La configuration de base correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc traité ici plutôt que dans un lab dédié.

Ce que les valeurs par défaut vous apportent : un pod Coder (limite de 2 vCPU / 4 Gio) avec un HPA maintenu exactement à un réplica (`min_instance_count = max_instance_count = 1`, car un plus grand nombre de réplicas nécessite une licence Coder Premium) ; un Deployment avec la stratégie `RollingUpdate` (rien n'est sur NFS) ; `session_affinity =
"ClientIP"` sur le Service ; une passerelle (Gateway) avec une IP globale réservée, un certificat géré par Google et un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; une base de données PostgreSQL 15 et un utilisateur portant le nom du service, avec le mot de passe généré stocké dans Secret Manager ; les buckets `gcs-<service>-storage` et `gcs-<service>-backups` ; ainsi qu'un CronJob nocturne d'export de base de données. Aucun PodDisruptionBudget n'est créé tant que `max_instance_count` vaut 1. Coder n'utilise pas le bucket `storage` — aucun élément de sa configuration n'y fait référence.

1. Ouvrez **Solutions → Catalogue de solutions → Modules RAD** (**Solutions → Solution Catalog → RAD modules**) dans la navigation supérieure de la plateforme RAD, ouvrez **Coder (GKE)** depuis la liste **Modules de la plateforme** (**Platform Modules**), et choisissez **Formulaire de configuration** (**Configuration Form**) sous *Comment souhaitez-vous configurer ce déploiement ?* (*How would you like to configure this deployment?*) (le formulaire s'ouvre sur l'**Assistant conversationnel** (**Conversational Assistant**) si vous disposez de crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id` et laissez tout le reste par défaut. Si un Coder s'exécute déjà sur le même tenant dans ce projet, définissez `application_name` (Groupe 3) sur une autre valeur, telle que `coder-lab`, et mettez à jour `APP` dans vos variables d'environnement pour qu'elle corresponde. Cliquez sur **Déployer le module** (**Deploy Module**), examinez le coût estimé dans la boîte de dialogue de **Confirmation du déploiement** (**Deployment Confirmation**) et cliquez sur **Soumettre** (**Submit**) (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirmer** (**Confirm**)). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne le possède pas, puis construit l'image Coder avec Cloud Build, crée le secret du mot de passe de la base de données, l'espace de noms (namespace), les Secrets Kubernetes synchronisés depuis Secret Manager ainsi que les buckets, et exécute les jobs ponctuels : le job `db-create` du socle, puis le job `db-init` de Coder, qui crée le rôle et une base de données vide. Enfin, elle crée le Deployment — lors de son premier démarrage, `coder server` applique ses propres migrations de schéma — et la Gateway. Un premier déploiement prend environ **25 à 40 minutes**.

   > Sur un cluster tout neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un deuxième apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les journaux.

3. Lorsque le déploiement indique qu'il a réussi, réexécutez le bloc de variables d'environnement de la section **Prerequisites** afin que `NS`, `SERVICE` et `PREFIX` soient renseignées, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get deploy,pods,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à trouver un Deployment `$SERVICE` dont les conteneurs (Coder et le proxy d'authentification Cloud SQL) sont tous prêts (Ready), des jobs terminés `…-db-create` et `…-db-init`, un CronJob `…-db-export` et une Gateway `${PREFIX}-gateway`.

4. Recherchez l'adresse publique. Les **Sorties** (**Outputs**) du déploiement affichent `service_url` ; vous pouvez également la déduire de l'adresse de la Gateway :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   La Gateway constitue le seul point d'entrée public : lorsqu'elle est activée, le service Coder est créé en tant que `ClusterIP` bien que `service_type` ait pour valeur par défaut `LoadBalancer`, afin qu'aucun élément ne puisse contourner IAP (Lab 20) ou Cloud Armor (Lab 21).

Paramètres du groupe 1 (affichés dans le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Mise à jour sécurisée | Ce qu'il fait |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP où les ressources sont déployées (par exemple, 'mon-projet-123'). |
| `tenant_id` | `"demo"` | **Non** | Identifiant de tenant utilisé dans la nomenclature des ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques en minuscules, sans tirets (par exemple, prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service de GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Health.** `/health` est le chemin des sondes de vivacité et de démarrage ainsi que du test de santé (health check) de la Gateway, ce qui nécessite un littéral `200` ; la référence du 2026-09-12 a mesuré exactement cela. `/api/v2/buildinfo` fait partie de l'API publique de Coder et indique la version en cours d'exécution :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/health"       # expect: 200
   curl -s "${URL}/api/v2/buildinfo"; echo                        # the deployed Coder version
   ```

   > Un certificat géré par Google et une Gateway tout juste créés peuvent prendre **entre 5 et 15 minutes** après la fin du déploiement avant de répondre en HTTPS, et le certificat jusqu'à une heure. En attendant, accédez au pod via un transfert de port (port-forward) : `kubectl port-forward -n "$NS" svc/"$SERVICE" 3000:80`, puis `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/health`.

2. **Sign in as the owner.** Le module a créé le premier utilisateur, qui est le **propriétaire** (owner) du déploiement, avant que le site ne soit accessible, afin que personne d'autre ne puisse se l'approprier. L'e-mail est l'entrée `admin_email` (par défaut `admin@example.com`) ; le mot de passe se trouve dans Secret Manager, et la sortie de déploiement `admin_password_secret` nomme le secret. Conservez les deux dans votre shell et prouvez qu'une connexion atteint bien la base de données (Coder lit ses utilisateurs depuis PostgreSQL) :

   ```bash
   export CODER_EMAIL="admin@example.com"      # your admin_email, if you changed it
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~coder AND name~admin-password" --format="value(name.basename())" --limit=1)
   export CODER_PW=$(gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT")
   cd_login() {
     curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/v2/users/login" \
       -H 'Content-Type: application/json' \
       -d "{\"email\":\"$CODER_EMAIL\",\"password\":\"$CODER_PW\"}"
   }
   cd_login        # 201 = signed in; the database answered
   ```

   La réponse 201 est celle mesurée par l'enregistrement de test après le remplacement d'un pod.

3. **See what the baseline provisioned.** Exécutez chaque commande et associez-la à la description de la tâche 1 :

   ```bash
   # Workload, autoscaler, update strategy
   kubectl get deploy,hpa -n "$NS"
   kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'   # RollingUpdate

   # Containers in the pod: Coder plus the Cloud SQL Auth Proxy
   kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'

   # What the entrypoint resolved at start (it prints this on every boot; no password is printed)
   kubectl logs -n "$NS" "$WL" -c "$APP" | grep -A5 "cloud-entrypoint\] Coder config"

   # Database name/user and secrets
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo DB_HOST=$DB_HOST DB_NAME=$DB_NAME DB_USER=$DB_USER'
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   export INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   export DB_SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)" \
     | grep -v -e master-password -e github -e rotation | head -1)
   echo "Instance=$INSTANCE  DB secret=$DB_SECRET"
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   ```

   Attendu : la bannière du point d'entrée affiche `PG host: 127.0.0.1 (sslmode=disable)` — le sidecar proxy, qui termine lui-même le TLS — et une `CODER_ACCESS_URL` égale à votre URL publique. Coder construit les adresses du workspace-agent et du callback OAuth à partir de cette valeur, elle doit donc correspondre à l'adresse réellement utilisée par les utilisateurs. `DB_NAME` et `DB_USER` correspondent au nom de service avec des tirets remplacés par des underscores (et non `coder`). `CODER_ACCESS_URL` et `CODER_PG_CONNECTION_URL` sont exportés par le point d'entrée uniquement dans le processus du serveur, de sorte que `kubectl exec … printenv` ne les affiche pas ; lisez plutôt la bannière des logs.

4. **Next steps in Coder (outside this lab).** Pour exécuter des environnements de travail (workspaces), connectez-vous en tant que propriétaire, créez un modèle (Terraform) pour une cible de calcul telle qu'un cluster Kubernetes ou des VM cloud, et fournissez à son provisioner les identifiants pour cette cible. Rien dans ce module ne fait cela pour vous.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms (namespace), un Deployment et un bucket **déjà existants**.
**Durée :** 15 min · **Coût :** aucun au-delà des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs devant obtenir l'accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Oui | Libellés clé-valeur appliqués à toutes les ressources. (par ex., &#123; environment = "dev", team = "support" }) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que les canaux de notification, deux règles d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour sur place** sur les objets espace de noms, Deployment, compte de service et les buckets. Rien n'est remplacé. ~5 minutes.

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

Attendu : les deux libellés présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `App_GKE Application - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

*Vérifié sur `App_GKE`, Groupe 2 ; non rejoué sur Coder.*

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un second canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/health" >/dev/null; done`) pour voir bouger les panneaux de requêtes et de processeur.

#### Points de vigilance {#watch-out-for}

- Les clés et valeurs des libellés doivent être en minuscules (règles des libellés GCP). Un libellé invalide fait échouer l'apply sur la première ressource GCP qui le rejette.
- `support_users` sert uniquement aux alertes. L'accès à l'application est contrôlé par IAP (Lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

Le retour arrière supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonction de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance active).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, et savoir quel champ d'identité ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et une description et trouver où ils apparaissent · comprendre pourquoi `application_name` est fixe · voir ce que fait `application_version` sur un build personnalisé.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** le composant `support_users` du Lab 2 crée le tableau de bord, qui est l'endroit où le nom d'affichage s'affiche.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"coder"` | **Non** | Identifiant interne de l'application. Doit être en minuscules. (par ex., 'coder') |
| `application_display_name` | `"Coder"` | Oui | Nom lisible par l'homme pour l'application. (par ex., 'Coder') |
| `application_description` | `"Coder control plane on GKE Autopilot"` | Oui | Brève description de l'application. (par ex., 'Coder control plane on GKE Autopilot') |
| `application_version` | `"latest"` | Oui | Tag de version de Coder à déployer (associe 'latest' à un tag épinglé dans le module Common). Incrémentez pour déclencher la construction d'une nouvelle image. (par ex., 'v2.24.1') |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Lab Coder"                         # shows up in the dashboard title
application_description  = "Coder lab deployment"              # documentation only
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Seul le tableau de bord est mis à jour sur place ; aucune modification de la charge de travail. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab Coder"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

*Vérifié sur `App_GKE`, Groupe 3 ; non rejoué sur Coder.*

#### Pour aller plus loin {#explore-further-1}

- **Montée de version :** définissez `application_version = "v2.24.1"` (la version à laquelle `latest` est épinglé, de sorte que le build modifie le tag mais pas la version de Coder). Surveillez **Cloud Build → History** pour un nouveau build, puis confirmez le nouveau tag : `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. Les pods utilisent `imagePullPolicy: Always` pour les images personnalisées, de sorte qu'une image reconstruite sous un tag réutilisé est tout de même récupérée.

#### Points de vigilance {#watch-out-for-1}

- Une montée de version reconstruit l'image — elle teste Cloud Build autant que le module. Si le build échoue, la charge de travail conserve l'image précédente.
- La référence de Coder utilise la stratégie **RollingUpdate** (pas de NFS), donc lors du déploiement progressif d'une nouvelle version, le nouveau pod démarre avant que l'ancien ne s'arrête. Le nouveau pod applique les éventuelles migrations de schéma de la nouvelle version de Coder lors de son premier démarrage ; effectuez d'abord une sauvegarde (Lab 17), car le retour arrière de l'image n'annule pas une migration.
- Sur Coder, utilisez un véritable tag Coder tel que `v2.24.1` (auquel le tag `latest` est associé). Les tags Coder commencent par `v` ; un tag qui n'existe pas fait échouer la construction de l'image.

#### Rétablir {#revert-1}

```hcl
application_display_name = "Coder"
application_description  = "Coder control plane on GKE Autopilot"
application_version      = "latest"     # only if you bumped it; triggers another build
```

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** contrôler le nombre et la taille des pods en cours d'exécution, choisir entre la mise à l'échelle automatique horizontale (HPA) et verticale (VPA), et apprendre quels paramètres d'exécution sont appliqués uniquement lors de la création de la charge de travail.

**Vous allez :** augmenter le seuil minimal et maximal du HPA et observer l'apparition d'un deuxième pod, allonger le délai d'expiration de l'équilibreur de charge, modifier la taille du pod et voir son remplacement, et constater que le plan refuse un VPA dont le minimum est supérieur à 1.
**Durée :** 30 min · **Coût :** chaque pod supplémentaire est facturé pour le processeur et la mémoire qu'il demande (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Indique si la charge de travail Kubernetes est déployée. Définissez sur false pour provisionner uniquement l'infrastructure. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active la mise à l'échelle verticale des pods (Vertical Pod Autoscaling) pour l'ajustement automatique des demandes de processeur et de mémoire. |
| `container_image_source` | `"custom"` | Oui | Détermine l'origine de l'image de conteneur. 'prebuilt' ou 'custom'. |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods (ex. : 1). |
| `max_instance_count` | `1` | Oui | Nombre maximal d'instances. Doit rester à 1 : le mode multi-réplica de Coder est une fonctionnalité de HAUTE DISPONIBILITÉ réservée aux licences Premium, et ce déploiement ne dispose d'aucune licence. Mesuré en direct le 2026-09-12 sur le serveur en cours d'exécution : /api/v2/entitlements indique high_availability entitlement=not_entitled enabled=false, et après avoir mis à l'échelle le déploiement GKE à 2 (dans la limite maximale précédente de 5 propre au module), les DEUX pods ont démarré (2/2) sans aucun redémarrage ni erreur dans les journaux, mais /api/v2/replicas n'affichait toujours qu'UN SEUL réplica. Le deuxième pod n'a donc jamais rejoint le maillage de réplicas de Coder et relay_address est resté vide. Les instances supplémentaires desservent par conséquent l'API et l'interface utilisateur adossées à Postgres tout en restant en dehors du maillage de relais DERP par lequel transitent les connexions des agents d'espace de travail ; les sessions de terminal et SSH dépendent donc de l'instance choisie par hasard par l'équilibreur de charge. Rien ne échoue au moment du déploiement, ce qui explique précisément pourquoi un plafond plus élevé semble sûr. N'augmentez cette valeur qu'en conjonction avec une licence Coder Premium. |
| `container_image` | `""` | Oui | URI de l'image déployée sur GKE. Laissez vide pour utiliser l'image compilée ou par défaut. |
| `container_port` | `3000` | Oui | Port TCP sur lequel Coder écoute à l'intérieur du conteneur. Par défaut : 3000 (CODER_HTTP_ADDRESS). |
| `container_resources` | voir `variables.tf` | Oui | Limites et requêtes de processeur et de mémoire pour le conteneur Coder. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pour la réponse d'un pod de backend (ex. : 300). |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP pour le backend du service Kubernetes. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image du conteneur depuis son registre source vers Artifact Registry. Toujours vrai pour Coder (image Docker Hub). |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un conteneur secondaire (sidecar) Cloud SQL Auth Proxy pour les connexions PostgreSQL. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin d'accès pour le socket Unix Cloud SQL Auth Proxy (ex. : '/cloudsql'). |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Kubernetes. |
| `service_labels` | `{}` | Oui | Libellés personnalisés appliqués à la ressource de service Kubernetes. |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
min_instance_count = 2          # HPA floor: a second pod starts
max_instance_count = 5          # HPA ceiling / cost cap
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
container_resources = {
  cpu_limit    = "1000m"        # the pod is replaced with this size (see Verify)
  memory_limit = "2Gi"
  cpu_request  = "500m"
  mem_request  = "512Mi"        # mem_request — a misspelt key is silently dropped
}
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Update**. Le HPA est mis à jour sur place et met à l'échelle le déploiement à 2 pods en une ou deux minutes. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods, 2/2 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Attendu : le HPA indique `2/5` et deux pods s'exécutent. Les colonnes de ressources affichent les tailles que vous avez définies (Autopilot peut arrondir une taille à une valeur autorisée) : les pods sont remplacés par la nouvelle taille. *Lu à partir du code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.*

*Vérifié le `App_GKE`, groupe 4 ; non réexécuté sur Coder.*

#### Pour aller plus loin {#explore-further-2}

- **Prouver la protection du plan :** définissez `enable_vertical_pod_autoscaling = true` pendant que `min_instance_count = 2`. La mise à l'échelle échoue au stade du plan avec le message *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : l'application réussit, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` indique **No resources found**.
- **Image précompilée — ne l'utilisez pas pour Coder.** L'image amont `ghcr.io/coder/coder` ne possède aucun point d'entrée qui transforme les variables `DB_*` de la plateforme en `CODER_PG_CONNECTION_URL`. La documentation de Coder indique que `coder server` se replie sur une base de données PostgreSQL intégrée lorsqu'aucune URL de connexion n'est définie ; un déploiement précompilable pourrait donc démarrer sainement tout en conservant son état sur le disque du pod. Cela n'a pas été testé ; conservez `container_image_source = "custom"`.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` s'appliquent **uniquement lors de la création** sur un déploiement en cours d'exécution : apply réussi, aucun diff, aucun changement.
- Sur Autopilot, vous payez pour les **requêtes**. Si vous ne définissez pas les requêtes, elles deviennent égales aux limites.
- `max_instance_count` × les connexions à la base de données par pod doivent rester inférieures au maximum `max_connections` de Cloud SQL.
- **Sur Coder, deux réplicas sont réservés à cet exercice.** Exécuter plus d'un pod Coder correspond au mode haute disponibilité de Coder, une fonctionnalité de licence Premium. L'enregistrement de test a mesuré le deuxième pod desservant l'interface utilisateur et l'API tout en ne rejoignant jamais le maillage de réplicas de Coder, de sorte que les sessions de terminal d'espace de travail et SSH dépendraient du pod choisi par l'équilibreur de charge. Rétablissez la configuration initiale immédiatement après l'étape de vérification.

#### Rétablir {#revert-2}

```hcl
min_instance_count = 1
max_instance_count = 1
timeout_seconds    = 300
container_resources = { cpu_limit = "2000m", memory_limit = "4Gi" }
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

Le HPA redimensionne le nombre de pods à un seul.

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** transmettre des configurations et des secrets au pod en toute sécurité (valeurs en clair sous forme de variables d'environnement, secrets de Secret Manager via la synchronisation Secret Manager de GKE, et valeurs en clair d'apparence confidentielle automatiquement déplacées hors de la spécification du pod).

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement, ajouter des variables d'environnement en clair, observer une valeur nommée comme un jeton se transformer en `secretKeyRef`, et lire le calendrier de rotation.
**Durée :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques injectées dans le conteneur Coder (ex. : &#123; NGINX_SERVER_NAME = "_" }). |
| `secret_environment_variables` | `{}` | Oui | Références Secret Manager injectées en tant que variables d'environnement. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Oui | Calendrier de rotation des secrets (ex. : '2592000s' pour 30 jours). |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création ou la mise à jour d'un secret (ex. : 30). |

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant fait échouer le déploiement). Éinglez la réplication à votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Ensuite, dans **Update** :

```hcl
environment_variables = {
  LAB_GROUP     = "5"                       # plain config, visible in the pod spec
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/api/v2/buildinfo"   # sentinel replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Update**. Le secret est ajouté au SecretSync, les secrets Kubernetes sont mis à jour et le pod est redémarré (rolling update). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<a-b-c-d>.nip.io/api/v2/buildinfo / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/api/v2/buildinfo
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Un pod qui est `2/2 Running` constitue en soi une preuve ici : un élément `secretKeyRef` irrésolvable empêche un pod de démarrer. Coder ignore les variables `LAB_*` ; elles servent uniquement à démontrer la transmission. Coder est configuré par le biais de variables `CODER_*`, ce groupe est donc également l'endroit où vous ajouteriez des paramètres Coder tels que `CODER_OIDC_*` pour l'authentification unique (single sign-on, non testé).

*Vérifié le `App_GKE`, groupe 5 ; non réexécuté sur Coder.*

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation entre Secret Manager et Kubernetes effectue une rotation toutes les **120 s** environ, de sorte qu'en 1 à 2 minutes environ, `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur (les variables d'environnement sont lues au démarrage) jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom comportant un double tiret bas (`LAB__KEY`) et observez le rejet de la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; dans le cas contraire, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait pivoter aucun élément — il programme uniquement des notifications.
- Les valeurs ayant subi une rotation atteignent le secret Kubernetes en ~2 minutes environ, mais n'atteignent le **pod** qu'au redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — Backend GKE et cluster (Groupe 6) {#lab-6--gke-backend--cluster-group-6}

> **Objectif :** isoler l'espace de noms Coder avec une NetworkPolicy et ajuster les délais d'arrêt et de déploiement, tout en maintenant le fonctionnement du chemin du répartiteur de charge.

**Vous allez :** activer la segmentation réseau ; prouver que Coder accède toujours à Cloud SQL et que le chemin Internet fonctionne toujours ; ajuster le délai de grâce et le délai d'expiration du déploiement.
**Durée :** 25 min · **Coût :** aucun · **Prérequis / configuration externe :** Multi-Cluster Services nécessite un fleet enregistré ; le service mesh nécessite Cloud Service Mesh — tous deux sont facultatifs et non requis pour ce lab.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Yes | Active les services multi-clusters (MCS) pour l'application. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **No** | Active l'injection du service mesh Istio pour l'espace de noms de l'application. |
| `service_type` | `"LoadBalancer"` | **No** | Type de Service Kubernetes. |
| `workload_type` | `null` | **No** | Type de charge de travail Kubernetes. (par exemple, 'Deployment' ou 'StatefulSet') |
| `termination_grace_period_seconds` | `60` | Yes | Secondes que Kubernetes attend après l'envoi de SIGTERM avant de terminer de force le conteneur. (par exemple, 60) |
| `enable_network_segmentation` | `false` | **No** | Crée des ressources NetworkPolicy Kubernetes pour restreindre le trafic entre les pods. |
| `gke_cluster_name` | `""` | **No** | Nom du cluster GKE. Laissez vide pour une découverte automatique. |
| `namespace_name` | `""` | **No** | Espace de noms Kubernetes pour l'application. Laissez vide pour une génération automatique. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site avec ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `session_affinity` | `"ClientIP"` | Yes | Mode d'affinité de session pour le Service Kubernetes. |
| `deployment_timeout` | `1800` | Yes | Nombre maximal de secondes que Terraform attend pour que le déploiement Kubernetes se termine. (par exemple, 1800) |
| `deployment_strategy` | `null` | **No** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de démarrer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 60      # let in-flight requests finish
deployment_timeout               = 2400    # first boots and big images take time
session_affinity                 = "ClientIP"
service_type                     = "LoadBalancer"
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Crée une NetworkPolicy ; le modèle de pod change (délai de grâce), donc Coder redémarre. 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# The LB path still works, and Coder can still reach the database through the proxy
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/health"                           # 200
cd_login                                                                            # 201: the sign-in read PostgreSQL
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 60
```

La règle autorise le trafic à l'intérieur de l'espace de noms, depuis les plages du répartiteur de charge et des sondes de santé de Google, le DNS, l'IP privée de l'instance Cloud SQL, le serveur NFS et Redis.

*Vérifié sur `Odoo_GKE`, Groupe 6 ; non réexécuté sur Coder.*

#### Pour aller plus loin {#explore-further-4}

- Démarrez un pod jetable dans un autre espace de noms et essayez d'atteindre Coder directement — cela doit expirer (timeout) :
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/health`.
- Lisez les règles de trafic sortant (egress) et notez que la règle Cloud SQL cible l'IP privée réelle de l'instance.

#### Points de vigilance {#watch-out-for-4}

- `gke_cluster_name` et `namespace_name` ne sont pas update-safe : les modifier relocalise l'application (et recrée la Gateway et son IP réservée). Si vous devez les fixer, fixez-les aux valeurs dérivées que vous voyez aujourd'hui (`$CLUSTER`, `$NS`).
- Coder ne monte aucun NFS, la stratégie déduite est donc déjà `RollingUpdate` : lors d'une mise à jour, un deuxième pod Coder s'exécute brièvement à côté du premier. `deployment_strategy = "Recreate"` arrête d'abord l'ancien pod au prix d'une courte interruption. Le tableau des paramètres indique que cette variable est *"Non référencée"*, mais ce module la transmet bien au socle ; vérifiez le résultat avec `kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}'`.
- Les terminaux d'espace de travail de Coder et l'IDE web utilisent des connexions WebSocket de longue durée. Conservez `session_affinity = "ClientIP"` (la valeur par défaut) et laissez `termination_grace_period_seconds` suffisamment long pour les requêtes en cours ; les sessions ouvertes sont tout de même interrompues lorsque le pod est remplacé.
- Activer `configure_service_mesh` ou `enable_multi_cluster_service` sans la fonctionnalité de plateforme sous-jacente entraîne l'échec du apply ou ne fait rien d'utile.

#### Rétablir {#revert-4}

`enable_network_segmentation = false`, `termination_grace_period_seconds = 30`, `deployment_timeout = 1800`.

---


---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** donner à chaque réplica son propre disque de bloc persistant en faisant basculer la charge de travail vers un StatefulSet, et prouver que les données survivent au remplacement d'un pod.

**Vous allez :** convertir le Deployment en StatefulSet avec un PVC disque dur (HDD) de 10 Gio · ajouter un Service sans tête (headless) · écrire un fichier marqueur, supprimer le pod et relire le marqueur depuis le remplaçant.
**Durée :** 35 min · **Coût :** un disque persistant standard de 10 Gio par réplica (conservé jusqu'à ce que vous le supprimiez) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **No** | Active les modèles de PVC dans la spécification du StatefulSet. Utilise par défaut la logique intégrée du module lorsqu'il est à null. |
| `stateful_pvc_size` | `"10Gi"` | Yes | Taille de stockage pour chaque PVC de StatefulSet. (par exemple, '20Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **No** | Chemin à l'intérieur du pod où le PVC par pod est monté. (par exemple, '/var/lib/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | StorageClass pour les PVC de StatefulSet. (par exemple, 'standard-rwo') |
| `stateful_headless_service` | `null` | **No** | Crée un Service Kubernetes sans tête (headless) pour des entrées DNS stables. Utilise par défaut la logique intégrée du module lorsqu'il est à null. |
| `stateful_pod_management_policy` | `null` | Yes | Contrôle l'ordre de création des pods dans le StatefulSet. Utilise 'OrderedReady' par défaut lorsqu'il est à null. |
| `stateful_update_strategy` | `null` | Yes | Stratégie de mise à jour pour le StatefulSet. Utilise par défaut la logique intégrée du module lorsqu'il est à null. |
| `stateful_fs_group` | `0` | Yes | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Définir à 0 pour laisser non défini. |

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
stateful_fs_group              = 1000            # Coder runs as the non-root coder user; a non-zero GID makes the PVC writable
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
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'id; df -h /srv/appdata'   # the coder user; a real block device

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"   # still serving (200)
cd_login                                         # 201: accounts are in PostgreSQL, not on the disk
```

*Vérifié sur `App_GKE`, Groupe 7 ; non réexécuté sur Coder.*

#### Pour aller plus loin {#explore-further-5}

- Coder ne conserve rien sur le disque qui doive survivre : l'enregistrement de test n'a trouvé que des fichiers que Coder régénère à chaque démarrage (les binaires CLI qu'il extrait sous `/home/coder/.cache`). Un PVC sur Coder est une démonstration du socle, pas un besoin de Coder. Ne le montez jamais par-dessus `/opt/coder`, qui est le binaire `coder` lui-même.
- Avec `enable_nfs = true` (Lab 13), essayez `stateful_pvc_mount_path` égal à `nfs_mount_path` : le plan échoue — *"A container cannot mount two volumes at one path."* (Un conteneur ne peut pas monter deux volumes sur le même chemin.)
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue ainsi que les éléments compagnons de taille/chemin s'ils sont manquants.
- Augmentez `min_instance_count` à 2 : un deuxième pod `$SERVICE-1` ne démarre qu'après que `-0` est Ready (`OrderedReady`) et obtient son **propre** PVC `data-$SERVICE-1` — le stockage par pod n'est pas un stockage partagé (utilisez NFS, Lab 13, pour cela).

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` ne s'applique qu'au moment de la création sur un StatefulSet : le modifier ultérieurement s'affiche en vert (apply) mais ne change rien.
- Modifier `stateful_pvc_storage_class` ultérieurement n'affecte que les nouveaux PVC ; les disques existants conservent leur classe sans différence (diff) dans le plan.
- La classe par défaut est basée sur SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ; un passage de l'échelle à zéro **conserve** les PVC.
- Une mise à jour de StatefulSet échoue parfois avec *"Missing Resource Identity After Update"* (un bogue du provider). Le changement a généralement bien eu lieu : relancez **Apply** sans modification ; l'opération se termine.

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

Le StatefulSet est remplacé par un Deployment (`export WL="deploy/$SERVICE"`). **Les PVC ne sont pas supprimés avec le StatefulSet** — supprimez-les pour cesser de payer : `kubectl delete pvc -n "$NS" -l app="$APP"` (ou `kubectl delete pvc data-$SERVICE-0 -n "$NS"`).

---

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** Plafonner le total du CPU, de la mémoire et du nombre d'objets que l'espace de noms peut consommer, avec une marge suffisante pour que les déploiements normaux se déroulent sans encombre.

**Vous allez :** créer un objet ResourceQuota avec une marge de sécurité · lire l'utilisation en direct par rapport à ce quota · voir le plan refuser une valeur de mémoire en entier brut.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée un ResourceQuota Kubernetes dans l'espace de noms de l'application. |
| `quota_cpu_requests` | `""` | Oui | Total des requêtes de CPU autorisées sur l'ensemble des pods de l'espace de noms. |
| `quota_cpu_limits` | `""` | Oui | Total des limites de CPU autorisées sur l'ensemble des pods de l'espace de noms. |
| `quota_memory_requests` | `""` | Oui | Total des requêtes de mémoire autorisées sur l'ensemble des pods (doit utiliser un suffixe binaire, par exemple « 4Gi »). |
| `quota_memory_limits` | `""` | Oui | Total des limites de mémoire autorisées sur l'ensemble des pods (doit utiliser un suffixe binaire, par exemple « 8Gi »). |

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_resource_quota = true
quota_cpu_requests    = "4"       # >= 2x what the app + sidecar + jobs request,
quota_cpu_limits      = "8"       # so a surge pod or a Job can still be admitted
quota_memory_requests = "8Gi"     # binary suffix: "8Gi", never "8"
quota_memory_limits   = "16Gi"
```

Les paramètres de comptage d'objets (`quota_max_pods`, `quota_max_services`, `quota_max_pvcs`) sont déclarés par ce module mais masqués dans le formulaire et **ne sont pas transmis au module socle**, ils n'ont donc aucun effet sur Coder ; le quota ne gère que les lignes de CPU et de mémoire.

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.cpu, limits.memory
```

Résultat attendu : `Used` indique que le ou les pods en cours d'exécution (l'application ainsi que le sidecar proxy) se situent largement en dessous de `Hard`.

*Vérifié sur `App_GKE`, groupe 8 ; non réexécuté sur Coder.*

#### Pour aller plus loin {#explore-further-6}

- Définissez `quota_memory_requests = "8"` : le plan échoue lors de la validation des variables avant qu'aucun changement ne soit appliqué.
- Réduisez le quota juste au-dessus de l'utilisation actuelle (par exemple, un `quota_cpu_requests` égal à la valeur utilisée) et effectuez une montée de version ou un `kubectl rollout restart "$WL" -n "$NS"`. Avec une stratégie RollingUpdate, le pod de surtension est refusé (`kubectl get events -n "$NS" | grep -i quota` indique `exceeded quota`) ; c'est pourquoi le lab dimensionne le quota à environ deux fois le régime permanent.

#### Points de vigilance {#watch-out-for-6}

- Le quota compte **chaque** pod de l'espace de noms, y compris les jobs d'initialisation, le CronJob de sauvegarde et les services supplémentaires (Lab 11). Dimensionnez pour le pic, pas pour le régime permanent.
- Un quota qui correspond exactement à l'ensemble en cours d'exécution bloque les mises à jour progressives (rolling updates).

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** Maintenir l'application disponible malgré des perturbations volontaires telles que les mises à niveau de nœuds Autopilot, et répartir les réplicas entre les domaines de panne.

**Vous allez :** exécuter deux réplicas avec un PDB (PodDisruptionBudget) qui autorise exactement une éviction · ajouter des contraintes de répartition topologique (topology spread constraints) et les observer sur la spécification du pod · découvrir quelles valeurs de PDB bloquent les drains indéfiniment.
**Durée :** 20 min · **Coût :** un deuxième pod · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Oui | Crée un PodDisruptionBudget Kubernetes pour limiter l'indisponibilité simultanée des pods. |
| `pdb_min_available` | `"1"` | Oui | Nombre minimal de pods disponibles lors de perturbations volontaires (par ex., « 1 », « 50% »). |
| `enable_topology_spread` | `false` | Oui | Ajoute des TopologySpreadConstraints pour répartir les pods équitablement entre les zones. |
| `topology_spread_strict` | `false` | Oui | Si défini sur vrai, utilise 'DoNotSchedule' lorsque 'whenUnsatisfiable' est déclenché. |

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

**Update**. Le PDB est mis à jour, le modèle de pod intègre les contraintes de répartition (ce qui déclenche un déploiement progressif) et le HPA passe à 2. Environ 5 à 10 minutes. Sur un StatefulSet (si vous avez conservé le Lab 7), vous pourriez rencontrer l'erreur « Missing Resource Identity » du fournisseur — réexécutez **Update**.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

*Vérifié sur `App_GKE`, groupe 9 ; non réexécuté sur Coder.*

#### Pour aller plus loin {#explore-further-7}

- Définissez `pdb_min_available = "50%"` avec `min_instance_count = 1` : `ALLOWED DISRUPTIONS` équivaut à `0` — 50 % d'un réplica est arrondi à l'unité supérieure, ce qui signifie qu'un seul pod ne peut jamais être évincé volontairement.
- Définissez `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant chaque réplica bloquerait définitivement le drainage des nœuds.
- `topology_spread_strict = true` avec deux réplicas s'exécute généralement sans problème sur Autopilot ; avec plus de réplicas que de zones, surveillez l'apparition d'événements `FailedScheduling`.

#### Points de vigilance {#watch-out-for-7}

- Un PDB dont le minimum est égal au nombre de réplicas bloque tout drainage et toute mise à niveau GKE. Conservez une marge.
- **Sur Coder, ce lab est un exercice sur le module socle.** Un deuxième pod Coder nécessite une licence Premium pour rejoindre le maillage de réplicas de Coder (voir le Lab 4), de sorte qu'un budget de perturbation réparti sur deux pods Coder n'apporte aucune disponibilité réelle sans cette licence. Revenez en arrière (revert) lorsque vous avez terminé.
- `pdb_min_available = "1"` sur un seul réplica autorise zéro perturbation ; c'est pourquoi le module omet le PDB lorsque `max_instance_count` vaut 1.

#### Rétablir {#revert-7}

```hcl
min_instance_count     = 1
max_instance_count     = 1
pdb_min_available      = "1"
enable_topology_spread = false
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Ajuster les sondes qui déterminent le moment où un pod est démarré, vivant et prêt, et ajouter une surveillance synthétique et basée sur des métriques.

**Vous allez :** configurer les délais des sondes et les observer sur le pod en direct · créer un test de disponibilité (uptime check) ciblant l'hôte par défaut `nip.io` · ajouter une règle d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions des tests de disponibilité) · **Prérequis / configuration externe :** le paramètre `support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness). |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup). |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité (uptime check). |
| `alert_policies` | voir `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Kubernetes pour Coder. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Kubernetes pour Coder. |

#### Étape 1 — Configurer {#step-1--configure-8}

**Sur Coder, les sondes sont `startup_probe` et `liveness_probe`.** Le socle récupère la sonde de démarrage (startup), les sondes de vivacité et de disponibilité (readiness), ainsi que la vérification de santé (health check) de la passerelle (Gateway) qui les reflète à partir de la configuration de l'application Coder, que ce module génère à partir de ces deux variables. `startup_probe_config` et `health_check_config` s'affichent dans le formulaire mais ne modifient rien ici. (La configuration de Coder déclare également sa propre sonde de disponibilité (readiness) sur `/healthz` ; le socle ne la lit pas — la sonde de disponibilité (readiness) reflète `liveness_probe`.)

```hcl
startup_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/health"
  initial_delay_seconds = 5
  timeout_seconds       = 4
  period_seconds        = 8
  failure_threshold     = 12      # up to ~100 s for a slow start
}
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/health"   # public, and measured as a literal 200
  initial_delay_seconds = 20
  timeout_seconds       = 6
  period_seconds        = 20
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/api/v2/buildinfo"   # Coder's public API, not the probe path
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

**Update**. Le modèle de pod est modifié (un déploiement progressif est déclenché), un test de disponibilité et une règle d'alerte sont créés. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: initialDelaySeconds 20, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
# startup:            initialDelaySeconds 5,  timeoutSeconds 4, periodSeconds 8,  failureThreshold 12

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /api/v2/buildinfo   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** (Tests de disponibilité) indique que le test réussit depuis plusieurs régions.

*Vérifié sur `App_GKE`, groupe 10 ; non réexécuté sur Coder.* *Le fait que `/health` renvoie un code 200 littéral sur Coder a été mesuré dans la référence du 2026-09-12.*

#### Pour aller plus loin {#explore-further-8}

- Modifiez `uptime_check_config.path` en `/health` et comparez : le test réussit, mais un chemin réservé uniquement aux sondes prouve moins de choses qu'un appel d'API réel.
- Définissez `health_check_config` sur un chemin différent et réappliquez (re-apply) : les sondes du pod ne changent pas. C'est la variable inerte décrite précédemment.
- Provoquez intentionnellement une panne de la sonde de vivacité (`path = "/nope"`) : l'application renvoie 404, le kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds` et `kubectl get pods` montre une augmentation des redémarrages. Restaurez la configuration rapidement.

#### Points de vigilance {#watch-out-for-8}

- Un test de disponibilité n'est créé que si l'endpoint dispose d'un hôte public stable. La référence de Coder en possède un (l'hôte `nip.io` de la passerelle). Lorsque la passerelle est désactivée, elle nécessite un service LoadBalancer avec `reserve_static_ip = true` ; sur une IP éphémère ou un service ClusterIP, le test est silencieusement ignoré.
- Maintenez les sondes sur un chemin public. L'API de Coder répond `401` sans jeton de session, de sorte qu'un chemin authentifié redémarrerait le pod et marquerait le backend de la passerelle comme non sain.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- Un chemin de sonde renvoyant un code 3xx ou 204 maintient le kubelet satisfait, mais échoue à la vérification de santé de la passerelle (qui nécessite un code 200 littéral) dès que vous atteignez le Lab 19.

#### Rétablir {#revert-8}

```hcl
startup_probe = { enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 60,
                  timeout_seconds = 10, period_seconds = 15, failure_threshold = 30 }
liveness_probe = { enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 60,
                   timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }
uptime_check_config  = { enabled = false, path = "/" }
alert_policies       = []
```

---

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs d'initialisation ponctuels dans un ordre contrôlé, un CronJob planifié et un service auxiliaire (sibling) que l'application joint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs init (avec un remplacement équivalent du `db-init` par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un service auxiliaire `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Kubernetes à exécuter avant le démarrage de l'application. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND le job (wait_for_completion), et sa valeur par défaut ici est false, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe, plutôt qu'après la réussite de ce job — les deux pods s'exécutent alors en même temps. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les jobs init s'y terminent avant la création du Service. |
| `cron_jobs` | `[]` | Oui | Tâches de cluster planifiées. |
| `additional_services` | `[]` | **Non** | Services GKE sidecar ou auxiliaires déployés aux côtés de Coder. La suppression d'une entrée dotée d'un persistent_volume supprime ce disque ainsi que ses données. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
initialization_jobs = [
  {                                   # optional: replaces the built-in db-init with an equal job
    name             = "db-init"
    image            = "postgres:15-alpine"
    script_path      = "../Coder_Common/scripts/db-init.sh"
    timeout_seconds  = 600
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

**Mise à jour**. Nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, et un rollout de l'application (qui intègre `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. Environ 8 minutes.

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
# Coder's image has no python or curl; call the sibling from a throwaway pod in the namespace
kubectl run lab-curl -n "$NS" --rm -i --restart=Never --image=curlimages/curl:8.11.1 -- \
  curl -s -o /dev/null -w "%{http_code}\n" "http://${SERVICE}-nginx:80"            # 200
```

*Vérifié sur `App_GKE`, Groupe 11 ; non réexécuté sur Coder.*

#### Pour aller plus loin {#explore-further-9}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez l'apply (modifiez son `args` pour que le Job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` fait en sorte que Terraform attende leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → chaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non positionnés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Les jobs que vous listez dans `initialization_jobs` s'exécutent **en même temps** que le `db-init` intégré. Un job portant le même nom **remplace** le job intégré, il doit donc effectuer le même travail. `script_path` est relatif au répertoire du socle, d'où `../Coder_Common/…`.
- La configuration de Coder reconstitue chaque job à partir d'une liste fixe de champs et ne transporte pas `needs_db` ou `needs_secrets`, de sorte que sur ce module, chaque job obtient de toute façon le sidecar du proxy Cloud SQL et les secrets. Le proxy s'exécute comme un sidecar natif, le job se termine donc correctement.
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans changement laisse les jobs terminés tranquilles.
- Les pods auxiliaires comptent dans le cadre d'un ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []        # empty restores Coder's default db-init
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** Activer Binary Authorization pour cette application, observer ce qu'elle fait et ne fait pas, et comprendre la configuration du pipeline Cloud Build déclenché par GitHub et du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre du cluster ainsi que la politique du projet ; constater que la politique par défaut ne bloque rien ; parcourir les paramètres de CI/CD et de Cloud Deploy.
**Durée :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un token d'accès personnel GitHub (`repo`, `admin:repo_hook`) ou une installation de l'application Cloud Build sur GitHub. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur Cloud Build pour un déploiement automatique depuis GitHub. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub. |
| `github_token` | `""` | Oui | Token d'accès personnel GitHub pour l'authentification Cloud Build. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application Cloud Build sur GitHub. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée des déclencheurs (branches, fichiers, etc.). |
| `enable_cloud_deploy` | `false` | **Non** | Fasse basculer la CI/CD vers un pipeline Cloud Deploy géré. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Étapes du pipeline de promotion Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) laisse s'exécuter chaque image. Les images ne sont refusées que lorsque le cluster les examine et que la politique du projet exige des attestations. Les deux sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour** (le formulaire prévient : opération non update-safe). Attendez-vous à ce que l'attestateur, la note et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations **et** que le cluster examine les images. Les deux sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et s'appliquent ensuite à chaque pod du cluster.

*Vérifié sur `App_GKE`, Groupe 12 ; non réexécuté sur Coder.*

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un token, vous configureriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez un commit, et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par étape ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-10}

- Une politique qui exige des attestations (`REQUIRE_ATTESTATION`, définie dans `Services_GCP`) refuse toute image qui n'a pas été signée par chaque attestateur de la politique, y compris les retours arrière. `Services_GCP` possède son propre attestateur, l'image de cette application est donc refusée tant que celui-ci ne l'a pas signée également. Ne testez ceci que dans un projet jetable, et consultez `kubectl get events -n "$NS"` pour les refus liés à `image policy webhook`.

#### Points de vigilance {#watch-out-for-10}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte l'ensemble des charges de travail de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur de CI/CD est refusé au moment du plan — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms dédiés à chaque étape.

#### Rétablir {#revert-10}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Monter le partage NFS partagé où l'application écrit, prouver que les fichiers survivent au remplacement d'un pod et comprendre que la VM NFS fournit également Redis.

**Vous allez :** déplacer le point de montage vers un nouveau chemin et un nouveau nom de volume · écrire, redémarrer, lire · comparer `NFS_SERVER_IP` avec `REDIS_HOST` · définir l'échéance du job (Job).
**Temps :** 20 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne/attache un volume NFS partagé. N'est PAS requis par Coder — le plan de contrôle est sans état (stateless) et conserve TOUT son état dans PostgreSQL, il n'a donc pas besoin de système de fichiers partagé. Désactivé par défaut ; l'activer monte le NFS à nfs_mount_path (qui doit être un vrai répertoire, et PAS un sous-chemin du binaire /opt/coder). |
| `nfs_mount_path` | `"/home/coder/data"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté (uniquement lorsque enable_nfs=true). DOIT être un vrai répertoire — ne l'imbriquez PAS sous /opt/coder, qui est le BINAIRE coder (un fichier), ce qui fait échouer le démarrage du conteneur si vous montez sur /opt/coder/storage. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline) (par ex. 'app-nfs'). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs                  = true                 # off by default on Coder
nfs_mount_path              = "/srv/shared"        # a real directory, never under /opt/coder
nfs_volume_name             = "lab-nfs-vol"
job_active_deadline_seconds = 1800
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Update**. Le modèle de pod change et le pod est recréé (stratégie Recreate). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

# The NFS server (Redis stays off on Coder, so REDIS_HOST is empty here)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

*Vérifié sur `App_GKE`, Groupe 13 ; non réexécuté sur Coder.*

#### Pour aller plus loin {#explore-further-11}

- Définir `enable_nfs = false` alors que `enable_redis = true` est défini et sans `redis_host` : le plan échoue, car l'hôte Redis par défaut **est** le serveur NFS. Des valeurs `NFS_SERVER_IP` et `REDIS_HOST` égales signifient que le NFS supporte une charge critique, même si le partage est vide.
- Avec `enable_nfs = false` (et Redis désactivé ou pointé ailleurs), la stratégie inférée devient `RollingUpdate` — vérifiez `.spec.strategy.type`.

#### Points de vigilance {#watch-out-for-11}

- **Coder n'écrit rien sur ce partage.** Son état est dans PostgreSQL, c'est pourquoi `enable_nfs` est désactivé par défaut ; l'activer ajoute une dépendance NFS et fait basculer la stratégie inférée sur `Recreate` sans aucun avantage pour Coder.
- Montez le partage là où l'application **écrit réellement**. Un montage au mauvais chemin vous donne un partage sain et vide tandis que les données restent sur le disque éphémère du pod — seule une séquence écriture–redémarrage–lecture le prouve.
- Les stockages basés sur des verrous (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; utilisez plutôt un disque par pod (Lab 7) pour ceux-ci.

#### Rétablir {#revert-11}

```hcl
enable_nfs                  = false
nfs_mount_path              = "/home/coder/data"
nfs_volume_name             = "nfs-data-volume"
job_active_deadline_seconds = 3600
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lors de la suppression du déploiement.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** Provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur d'application non-root, et le chiffrer avec une clé gérée par le client (CMEK).

**Vous allez :** créer un bucket `assets` avec le versionnage activé · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer le chiffrement CMEK sur les buckets.
**Temps :** 30 min · **Coût :** faible (stockage de bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Indique si le module provisionne des buckets GCS. |
| `storage_buckets` | voir `variables.tf` | **Non** | Configurations des buckets Cloud Storage. |
| `gcs_volumes` | `[]` | **Non** | Volumes GCS Fuse montés via CSI dans le conteneur. |
| `manage_storage_kms_iam` | `false` | **Non** | Si vrai, active le chiffrement CMEK sur les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si vrai, active le chiffrement CMEK sur le dépôt Artifact Registry. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry (par ex. 7). |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images sans tag d'Artifact Registry. REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement basé sur un module socle (Foundation), Services_GCP fournit un dépôt Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur de 30 jours de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images peuvent être supprimées d'Artifact Registry (par ex. 30). REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement basé sur un module socle (Foundation), Services_GCP fournit un dépôt Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur de 30 jours de Services_GCP. |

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
  # writable by Coder's non-root coder user (uid 1000 in the upstream image — check `id` first)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=1000", "gid=1000", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Update** (attention : `storage_buckets` et `manage_storage_kms_iam` ne sont pas update-safe). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le sidecar Fuse. Environ 8 minutes.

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

*Vérifié sur `App_GKE`, Groupe 14 ; non réexécuté sur Coder.*

#### Pour aller plus loin {#explore-further-12}

- Supprimez les options `uid`/`gid`/mode et réécrivez. Sur un Deployment, le montage appartient alors à root et le processus non-root `coder` obtient généralement une erreur `Permission denied` — le pilote GKE Fuse ne définit pas par défaut un propriétaire accessible en écriture pour les utilisateurs non-root. (Sur un StatefulSet avec `stateful_fs_group` défini, fsGroup le rend inscriptible pour le groupe à la place — c'est ainsi que cela a fonctionné lors des tests.)
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après expiration du cache de statistiques (stat cache, 60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.
- La configuration de base possède déjà un bucket `gcs-$SERVICE-storage` provenant de la configuration Coder. Coder ne l'utilise jamais — aucun paramètre Coder n'y pointe — il reste donc vide.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` n'est **pas** update-safe et `force_destroy` a pour valeur par défaut `true` : supprimer une entrée supprime le bucket **avec son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé gère sa propre politique.
- Le chemin de montage GCS ne doit pas être égal au chemin de montage du PVC (vérification au moment du plan).

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** pointer l'application vers un serveur Redis et comprendre exactement quelles variables le module injecte, avec et sans mot de passe.

**Vous allez :** modifier le port Redis · définir `redis_auth` et observer `REDIS_URL` disparaître et `REDIS_AUTH` apparaître en tant que secret.
**Durée :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun (Coder n'utilisant pas Redis, ce lab inspecte la configuration injectée).

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_redis` | `false` | Oui | Active Redis. NON requis par Coder — le plan de contrôle est sans état (stateless) et stocke tout l'état (y compris les sessions et la file d'attente de build) dans PostgreSQL. Désactivé par défaut. |
| `redis_host` | `""` | Oui | Nom d'hôte ou IP du serveur Redis. Laisser vide pour utiliser l'IP du serveur NFS. |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis (par ex. « 6379 »). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laisser vide si non requis. Définir une valeur MODIFIE également ce que le Socle injecte : tant que ce champ est vide, le Socle injecte REDIS_URL (redis://hote:port) ; dès qu'il est défini, le Socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true
enable_nfs   = true                        # required here: the default Redis host IS the NFS server (plan-time check)
redis_port   = "6380"                      # visible change in the pod env
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour (Update)**. Le Secret explicite (explicit-secrets) est mis à jour et le pod fait l'objet d'un redémarrage progressif (rolling update). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

La configuration de base de Coder comporte `enable_redis = false`, de sorte qu'aucune variable `REDIS_*` n'est présente. Avec `enable_redis = true` et sans mot de passe, vous verriez `REDIS_URL=redis://<nfs-ip>:<port>` au lieu de `REDIS_AUTH`.

*Vérifié sur `App_GKE`, Groupe 15 ; non réexécuté sur Coder.*

#### Pour aller plus loin {#explore-further-13}

- Définir `redis_host` sur l'IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`) pour utiliser un Redis géré.
- Définir `enable_redis = false` : toutes les variables `REDIS_*` disparaissent. C'ar s'agit du paramètre approprié pour les applications n'utilisant pas Redis.

#### Points de vigilance {#watch-out-for-13}

- Pointer `redis_host` vers une adresse inexistante déploie correctement l'application et l'échec ne se produit qu'au sein de cette dernière. Lorsque la segmentation réseau (Lab 6) est activée, la NetworkPolicy autorise l'accès sortant (egress) vers l'hôte Redis configuré.
- Une application qui lit `REDIS_URL` doit le construire elle-même une fois que `redis_auth` est défini, car le module cesse de composer une URL afin d'éviter d'y inclure le mot de passe.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
enable_nfs   = false
redis_port   = "6379"
redis_auth   = ""
```

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** étendre la base de données PostgreSQL de Coder avec des extensions, exposer sa connexion sous des noms de variables d'environnement supplémentaires et faire pivoter son mot de passe sans perturber Coder.

**Vous allez :** installer `pg_trgm` et `unaccent` ; ajouter des alias `LAB_DB_*` ; activer la rotation automatique et exécuter une rotation de bout en bout.
**Durée :** 40 min · **Coût :** faible (un job Cloud Run et un déclencheur Eventarc pour la rotation) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL. Coder requiert PostgreSQL 15 ou supérieur (par ex. « POSTGRES_15 »). |
| `application_database_name` | `"coder"` | Oui | Nom de la base de données PostgreSQL pour Coder (par ex. « coder »). REMARQUE : cette valeur ne nomme PAS la base de données. Les deux Socles dérivent le nom réel de la base de données uniquement à partir du NOM DU SERVICE (database_name_full, les tirets étant remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservée par compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"coder"` | Oui | Utilisateur PostgreSQL pour Coder (par ex. « coder »). REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux Socles dérivent l'utilisateur réel uniquement à partir du NOM DU SERVICE (database_user_full, les tirets étant remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé par compatibilité et INERT : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Plage valide : 16 à 64 (par ex. 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours l'ancienne, et l'ancienne version est détruite, ce qui exclut tout retour arrière. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job de création de base de données soit réexécuté manuellement (il est idempotent). Ceci N'EST PAS le même processus que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de longueur ne comporte aucune étape de propagation. À définir une seule fois, lors du premier déploiement. |
| `enable_postgres_extensions` | `false` | Oui | Active l'installation d'extensions PostgreSQL après le provisionnement. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer. |
| `enable_mysql_plugins` | `false` | Oui | Active les plugins MySQL. Non utilisé par Coder (PostgreSQL uniquement). |
| `mysql_plugins` | `[]` | Oui | Plugins MySQL. Non utilisé par Coder. |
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
postgres_extensions            = ["pg_trgm", "unaccent"]   # Coder needs neither; this demonstrates the mechanism
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
db_host_env_var_name           = "LAB_DB_HOST_ALIAS"
db_port_env_var_name           = "LAB_DB_PORT_ALIAS"
db_user_env_var_name           = "LAB_DB_USER_ALIAS"
db_password_env_var_name       = "LAB_DB_PASSWORD_ALIAS"
db_name_env_var_name           = "LAB_DB_NAME_ALIAS"
```

#### Étape 2 — Appliquer {#step-2--apply-14}

Crée le job d'extensions, le job de rotation `<service>-pw-rotator`, le déclencheur Eventarc `<service>-pw-rot-trigger`, et redémarre Coder avec les variables d'environnement d'alias. 8 à 15 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
# Aliases equal the standard variables (Coder's image has no psql, so read the env)
kubectl exec -n "$NS" deploy/"$SERVICE" -c "$APP" -- sh -c 'echo "$DB_HOST=$LAB_DB_HOST_ALIAS $DB_NAME=$LAB_DB_NAME_ALIAS $DB_USER=$LAB_DB_USER_ALIAS"'
# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

Exécutez maintenant une rotation de bout en bout :

```bash
DB_SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)" \
  | grep -v -e master-password -e github -e rotation | head -1)
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version, the old one DISABLED

# The Kubernetes Secret follows within ~2 minutes; compare fingerprints, not values
sleep 150
for s in $(kubectl get secret -n "$NS" -o name); do
  kubectl get "$s" -n "$NS" -o jsonpath='{.data.DB_PASSWORD}' 2>/dev/null | base64 -d | sha256sum | sed "s|-|$s|"; done | grep -v e3b0c442
gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT" | sha256sum

# Restart Coder so it reads the new password, then check it reconnects
kubectl rollout restart deploy/"$SERVICE" -n "$NS" && kubectl rollout status deploy/"$SERVICE" -n "$NS" --timeout=900s
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/health"                             # 200
cd_login                                                                              # 201 with the NEW database password
```

Le point d'entrée de Coder reconstruit `CODER_PG_CONNECTION_URL` à partir de `DB_PASSWORD` (en effectuant un encodage URL) à chaque démarrage. Par conséquent, après le redémarrage, Coder se connecte avec le mot de passe ayant subi la rotation. Vérifiez les extensions depuis **Cloud SQL → votre instance → Cloud SQL Studio** (base de données et utilisateur `$SERVICE` avec les tirets remplacés par des underscores, mot de passe issu de `gcloud secrets versions access latest --secret="$DB_SECRET"
--project="$PROJECT"`) : `SELECT extname FROM pg_extension ORDER BY 1;`.

*Vérifié sur `Odoo_GKE`, Groupe 16 ; non réexécuté sur Coder.* La vérification du redémarrage et de la connexion utilise la propre authentification de Coder, mesurée à 201 dans la configuration de base.

#### Pour aller plus loin {#explore-further-14}

- Lisez la bannière de redémarrage avec `kubectl logs -n "$NS" deploy/"$SERVICE" -c "$APP" | head -20` : les lignes `[cloud-entrypoint] Coder config:` affichent l'hôte, la base de données et l'utilisateur attribués à Coder (jamais le mot de passe).
- Essayez `postgres_extensions = ["not_a_real_ext"]` et lisez les journaux (log) du job d'extensions pour observer un échec signalé clairement.

#### Points de vigilance {#watch-out-for-14}

- **Redémarrage après une rotation.** Le pod en cours d'exécution conserve le mot de passe avec lequel il a démarré ; une fois l'ancien mot de passe désactivé, les nouvelles connexions à la base de données provenant de ce pod peuvent échouer jusqu'à son redémarrage.
- **Ne modifiez pas `database_password_length` sur un déploiement en cours d'exécution.** Cela écrit un nouveau mot de passe dans Secret Manager tandis que la base de données conserve l'ancien, et l'ancienne version du secret est détruite — les connexions à la base de données échouent jusqu'à ce que le job de configuration de la base de données soit réexécuté. La rotation (décrite ci-dessus) est la méthode prise en charge pour modifier le mot de passe.
- `application_database_name` / `application_database_user` ne modifient rien ; la base de données et l'utilisateur sont toujours nommés d'après le service (`printenv DB_NAME` affiche le nom réel).
- `database_type = "NONE"` nécessiterait également `enable_cloudsql_volume = false` (une règle applicable au moment du plan), et Coder ne peut pas s'exécuter sans PostgreSQL : son point d'entrée continuerait de le pointer vers `127.0.0.1:5432`. Coder accepte PostgreSQL 13 ou ultérieur ; la vérification du module autorise `POSTGRES_13`–`POSTGRES_15`. MySQL est refusé au moment du plan.
- `enable_mysql_plugins` et `mysql_plugins` n'ont aucun effet sur Coder.

#### Rétablir {#revert-14}

`enable_postgres_extensions = false`, `postgres_extensions = []` (les extensions installées restent dans la base de données — sans conséquence), `enable_auto_password_rotation = false` (le job et le déclencheur sont supprimés ; le mot de passe actuel reste valide), les cinq variables `db_*_env_var_name` remises à `""`.

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** Planifier l'exportation de la base de données, effectuer une sauvegarde à la demande et savoir en restaurer une.

**Vous allez :** modifier la planification et la conservation du CronJob de sauvegarde · lancer un export immédiat et retrouver le fichier dans le bucket de sauvegarde · comprendre les prérequis d'une restauration.
**Temps :** 25 min · **Coût :** faible (stockage du bucket de sauvegarde) · **Prérequis / configuration externe :** aucun. Une restauration (étape 4) nécessite un deuxième déploiement.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Planification Cron des sauvegardes automatiques de la base de données. (ex. : '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde. (ex. : 7) |
| `enable_backup_import` | `false` | **No** | Exécute le job d'import `<SERVICE>-db-import`, restaurant `backup_file` dans une base de données **vide**. Cette opération refuse une base de données contenant déjà des tables. Nécessite une base de données et `backup_file` (vérifications au moment du plan). |
| `backup_source` | `"gcs"` | Yes | Conserver sur `gcs` : sur GKE, l'import lit uniquement le bucket de sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde. |
| `backup_uri` | `""` | **No** | Non utilisé. L'import lit `backup_file`, un nom de fichier présent dans le bucket de sauvegardes. |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Update**. La planification du CronJob et le paramètre de conservation du job de sauvegarde sont mis à jour. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"    # a new backup-<time>.tar.gz
```

*Planning, conservation et export vérifiés sur `Odoo_GKE`, groupe 17 ; non réexécutés sur Coder.*

#### Étape 4 — Une restauration, si vous en avez besoin {#step-4--a-restore-if-you-need-one}

Une sauvegarde réalisée par ce module contient la base de données, et Coder y conserve l'ensemble des données : utilisateurs, modèles (templates), enregistrements de workspaces et clés de signature. Une sauvegarde ne peut être restaurée que dans une base de données **vide** ; sur un site contenant déjà des données, l'import s'arrête et ne modifie rien. Par conséquent, effectuez la restauration dans un nouveau déploiement et conservez l'ancien jusqu'à ce que vous ayez vérifié le résultat.

1. Recherchez le fichier de sauvegarde le plus récent : `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Créez un second déploiement avec **un autre `application_name`**, le `application_version` de l'ancien
   site et `deploy_application = false`. Cela crée la base de données vide et le bucket de sauvegardes, mais ne démarre pas Coder. Une autre version (release) peut nécessiter ses propres migrations au préalable.
3. Copiez le fichier d'un bucket à l'autre. `<NEW_SERVICE>` est le nom du service du nouveau
   déploiement :
   `gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"`
4. Mettez à jour le nouveau déploiement. Le job `<NEW_SERVICE>-db-import` restaure la sauvegarde avant le démarrage de Coder :

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Connectez-vous avec un compte de l'**ancien** site et vérifiez vos modèles et workspaces. Les mots de passe de l'ancien site s'appliquent, de même que celui de l'administrateur ; le mot de passe présent dans le secret du nouveau site ne convient pas.
6. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour. Les données restaurées sont conservées.

*Ces étapes sont lues à partir du code ; la restauration n'a pas été exécutée sur Coder.*

#### Pour aller plus loin {#explore-further-15}

- Téléchargez l'export (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) et affichez son contenu (`tar tzf <file>`) : `database.sql`.
- Testez `enable_backup_import = true` avec `backup_file = ""` : le plan échoue.

#### Points de vigilance {#watch-out-for-15}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'interrompt avec l'erreur *"already has … tables, so the backup was not restored"*, et la mise à jour échoue. Définissez `enable_backup_import = false` et relancez la mise à jour.
- `backup_file` est un nom de fichier, et non un URI `gs://`.
- Supprimez votre job manuel par la suite : `kubectl delete job lab-export-now -n "$NS"`.
- `backup_uri` n'a aucun effet sur ce module : l'import lit uniquement `backup_file`.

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

**Vous allez :** préparer deux scripts dont l'ordre d'exécution importe · les exécuter en tant qu'utilisateur de l'application · consulter les logs du job pour prouver le respect de l'ordre.
**Temps :** 20 min · **Coût :** négligeable · **Prérequis / configuration externe :** un bucket GCS que vous créez (étape 1). Le module accorde au compte de service de la charge de travail un accès en lecture à ce bucket.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Exécute des scripts SQL personnalisés à partir d'un bucket GCS. |
| `custom_sql_scripts_bucket` | `""` | Yes | Bucket GCS contenant les scripts SQL personnalisés. |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe de chemin pour les scripts SQL dans le bucket GCS. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécute les scripts SQL personnalisés en tant qu'utilisateur root de la base de données. |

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

**Update** (avertissement sur `enable_custom_sql_scripts`). Une attribution IAM sur le bucket et le job de scripts sont créés. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-16}

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

*Vérifié sur `App_GKE`, groupe 18 ; non réexécuté sur Coder.*

#### Pour aller plus loin {#explore-further-16}

- Ajoutez `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) et modifiez l'un des scripts afin que le job soit recréé ; le compteur augmente à chaque exécution car `02` n'est pas idempotent — concevez de vrais scripts pour qu'ils puissent être réexécutés sans risque.
- L'utilisation de `custom_sql_scripts_use_root = true` et d'un script `CREATE EXTENSION IF NOT EXISTS pg_trgm;` montre dans quel cas l'utilisateur root est nécessaire.

#### Points de vigilance {#watch-out-for-16}

- Les scripts s'exécutent dans l'ordre des **noms de fichiers** ; préfixez-les par `01-`, `02-`…
- Les scripts doivent exister avant la mise à jour ; un préfixe manquant fera en sorte que le job ne trouve rien.

#### Rétablir {#revert-16}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le bucket préparé (la tâche 6 le liste également) : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Exposer l'application en HTTPS via l'équilibreur de charge mondial Gateway API — avec un certificat `nip.io` sans configuration ou votre propre domaine — et contrôler son adresse IP statique.

**Vous allez :** activer la Gateway avec `enable_custom_domain = true` et sans domaine · observer le certificat managé devenir ACTIVE et consulter `https://<a-b-c-d>.nip.io` · constater que la vérification de santé de la Gateway reflète votre sonde de vivacité · comprendre l'impact du renommage de l'IP statique.
**Temps :** 40 min (l'émission du certificat représente la majeure partie) · **Coût :** un Application Load Balancer externe global et une IP statique globale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Tags réseau appliqués aux nœuds et pods GKE. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine lui-même les tags de ses machines. |
| `enable_custom_domain` | `true` | **No** | Provisionne un Ingress Kubernetes pour le routage de domaine personnalisé. |
| `application_domains` | `[]` | **No** | Noms de domaines personnalisés pour l'Ingress. |
| `reserve_static_ip` | `true` | Yes | Provisionne une IP externe statique globale pour l'équilibreur de charge. |
| `static_ip_name` | `""` | **No** | Nom de l'adresse IP statique. Laissez vide pour une génération automatique. |

#### Étape 1 — Configurer {#step-1--configure-17}

```hcl
enable_custom_domain = true      # Gateway + managed certificate (Coder's default)
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

Ce sont les valeurs par défaut de Coder ; sur une base initiale inchangée, ce lab revient donc à relire ce que la tâche 1 a construit. Pour observer le changement, appliquez d'abord `enable_custom_domain = false` (le Service devient un L4 externe `LoadBalancer` sur `$SERVICE-lb-ip`), puis appliquez les paramètres ci-dessus.

Pour utiliser votre propre domaine à la place, configurez `application_domains = ["app.example.com"]` et, après l'apply, créez un enregistrement `A` pointant vers l'IP de la Gateway.

#### Étape 2 — Appliquer {#step-2--apply-17}

**Update** (avertissement : `enable_custom_domain` n'est pas update-safe). Attendez-vous à la création d'une IP globale `$SERVICE-gateway-ip`, d'une Gateway `$PREFIX-gateway`, d'un HTTPRoute `$PREFIX-route`, d'un `HealthCheckPolicy`, d'un `GCPBackendPolicy` et d'objets Certificate Manager `$SERVICE-cert-nipio` / `$SERVICE-cert-map`. L'IP régionale `$SERVICE-lb-ip` est **libérée** (la Gateway gère désormais l'adresse stable). ~10 minutes, puis jusqu'à une heure pour le certificat.

#### Étape 3 — Vérifier {#step-3--verify-17}

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors health_check_config
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /health

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/health"   # 200
curl -s "https://$HOST/api/v2/buildinfo"; echo
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'   # https://<a-b-c-d>.nip.io
kubectl logs -n "$NS" "$WL" -c "$APP" | grep "CODER_ACCESS_URL"          # the same address, as Coder uses it
```

Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir indiqué `PROGRAMMED`, et l'émission du certificat prend généralement entre 10 et 60 minutes. Ne diagnostiquez pas le module pendant cette période.

*Vérifié sur `App_GKE`, groupe 19 ; non réexécuté sur Coder.*

#### Pour aller plus loin {#explore-further-17}

- **Confirmer l'absence de seconde porte d'entrée.** `kubectl get svc "$SERVICE" -n "$NS"` affiche désormais `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé sous la forme `ClusterIP`, de sorte qu'aucun trafic ne contourne IAP ou Cloud Armor pour atteindre les pods. L'ancienne IP L4 est libérée lorsque vous activez la Gateway, et une nouvelle lui est attribuée si vous la désactivez à nouveau. `NodePort` n'est pas converti et ses ports de nœud ne se trouvent pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- Une fois la Gateway active, ajoutez `uptime_check_config = { enabled = true, path = "/" }` (lab 10) : la vérification sonde désormais `https://<a-b-c-d>.nip.io`.
- **Renommage de l'IP statique (non update-safe) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat. Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Définissez `network_tags = ["lab-tag", "nfsserver"]` et confirmez que rien ne change (`kubectl get nodes -o wide` ne montre aucun nouveau tag).

#### Points de vigilance {#watch-out-for-17}

- L'activation ou la désactivation de la Gateway modifie l'adresse publique : activée, l'IP du LB régional est libérée ; désactivée, une nouvelle IP régionale est réservée. Mettez à jour vos enregistrements DNS et vos favoris en conséquence.
- Utilisez la forme **avec tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points résout également l'adresse mais n'a pas de certificat.
- **L'URL d'accès de Coder suit l'adresse.** Le point d'entrée définit `CODER_ACCESS_URL` à partir de `GKE_SERVICE_URL`, et Coder génère les adresses des agents de workspace et des callbacks OAuth à partir de celle-ci. Tout changement d'adresse (Gateway activée/désactivée, renommage d'IP statique, propre domaine) attribue à Coder une nouvelle URL d'accès lors de son prochain démarrage ; les agents et les applications OAuth externes configurés avec l'ancienne cesseront de fonctionner tant que vous ne les aurez pas mis à jour.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-17}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

Avec `enable_custom_domain = true`, la Gateway est conservée (elle fait partie du socle). Si vous choisissez au contraire de la désactiver, la Gateway, le certificat et l'IP globale sont supprimés, une IP régionale `$SERVICE-lb-ip` est réservée et Coder sert du HTTP non sécurisé sur cette IP. Supprimez tout enregistrement DNS que vous auriez créé.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la Gateway · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée aboutir.
**Temps :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; la Gateway active (`enable_custom_domain = true` du lab 19, ou `enable_cloud_armor = true` du lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les vérifications au moment du plan de l'étape 2 se déclenchent sans celle-ci.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Modifiable sans recréation | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Active Identity-Aware Proxy pour l'authentification par identité Google. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs autorisés à accéder via IAP (par ex., ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés à accéder via IAP. |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth 2.0 pour le service backend IAP. Requis lorsque enable_iap est défini à true. |
| `iap_oauth_client_secret` | `""` | Oui | Secret client OAuth 2.0 pour IAP. Requis lorsque enable_iap est défini à true. |
| `iap_support_email` | `""` | Oui | E-mail de support affiché sur l'écran de consentement OAuth pour IAP. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs et services → Écran de consentement OAuth** : configurez-le (type *Interne* si votre projet est dans une organisation, sinon *Externe*), avec votre e-mail de support.
2. **APIs et services → Identifiants → Créer des identifiants → ID client OAuth**, type **Application Web**. Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant le nouvel ID client).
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

Essayez d'abord **sans** l'ID client ni le secret : le plan échoue avec l'erreur *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* — ainsi que le contrôle associé pour une identité autorisée. Renseignez-les ensuite et faites **Update** (Mettre à jour). ~5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous arrivez sur la page de connexion propre à Coder. Un utilisateur ne figurant pas sur la liste voit une page d'accès refusé par IAP.

*Vérifié sur `App_GKE`, Groupe 20 ; non réexécuté sur Coder.*

#### Pour aller plus loin {#explore-further-18}

- IAP se place devant **chaque** appelant, et pas seulement devant les navigateurs. La CLI `coder` et les agents de workspace qui appellent l'URL d'accès ne peuvent pas finaliser de connexion Google, attendez-vous donc à ce qu'ils soient rejetés tant que IAP est activé (déduit du fonctionnement d'IAP ; non testé sur Coder).
- Essayez `enable_cdn = true` avec IAP activé : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."*

#### Points de vigilance {#watch-out-for-18}

- IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est active, un service `LoadBalancer` est créé sous le nom de `ClusterIP`, il n'y a donc pas de deuxième adresse (voir la section *Pour aller plus loin* du lab 19) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il ouvre donc également d'autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée au moment du plan plutôt que de bloquer tout le monde.

#### Annuler {#revert-18}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` vers `https://$HOST/` renvoie de nouveau le code 200. Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le taux des clients, et observer précisément ce que fait `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor (ce qui active la Gateway avec un certificat `nip.io` même sans le lab 19) · trouver la politique rattachée au service backend de la Gateway · observer les sondes SQLi/XSS passer du code 200 au code 403 · activer Cloud CDN hors bande.
**Temps :** 35 min (propagation des règles ~5–10 min) · **Coût :** une politique Cloud Armor (frais mensuels + par règle) et l'équilibreur de charge mondial · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Modifiable sans recréation | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Attache une politique de sécurité Cloud Armor au backend de l'Ingress GKE. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR IP autorisées pour l'accès administratif. |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et attache toujours sa propre politique `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune politique n'est attachée. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur le backend de l'Ingress GKE. |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Update** (attention : `enable_cloud_armor` n'est pas modifiable sans recréation). Si la Gateway n'était pas déjà active (lab 19 annulé), elle est créée maintenant avec un certificat `nip.io`, et l'IP du LB régional est libérée. ~10 minutes, plus le temps d'émission du certificat.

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/health"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/health?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/health?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

Activez CDN vous-même (le module ne le peut pas), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

*Vérifié sur `App_GKE`, Groupe 21 ; non réexécuté sur Coder.*

#### Pour aller plus loin {#explore-further-19}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/health"; done | sort | uniq -c`) — dès que la règle basée sur le débit se déclenche, les réponses passent au code `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors le code 200, car la priorité 100 vous autorise avant les règles du WAF.

#### Points de vigilance {#watch-out-for-19}

- Les règles prennent **5 à 10 minutes** à se propager ; un code 200 immédiat sur une sonde d'attaque ne signifie pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre au module est systématiquement attachée.
- Armor protège uniquement la Gateway. Une IP L4 externe restante sur le Service (section *Pour aller plus loin* du lab 19) n'est pas protégée.
- Un paramètre CDN que vous ajoutez hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors de sa réconciliation — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Annuler {#revert-19}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La politique est détachée et supprimée. Sur Coder, la Gateway reste présente car `enable_custom_domain = true` constitue la base de référence.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer les Cloud Audit Logs détaillés pour le projet et comprendre comment le module crée — ou refuse honnêtement de créer — un périmètre VPC Service Controls.

**Vous allez :** activer les logs d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Durée :** 15 min · **Coût :** volume Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet niché dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. L'activation des logs d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Applique les périmètres VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si défini sur Vrai, les violations VPC-SC sont enregistrées dans les logs mais ne sont pas bloquées. |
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

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

curl -s "$URL/health" >/dev/null       # generate a secret read on the next pod start, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le log d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme indiquent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement passé plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

*Vérifié sur `App_GKE`, Groupe 22 ; non re-exécuté sur Coder.*

#### Pour aller plus loin {#explore-further-20}

- Dans **IAM et administration → Journaux d'audit**, consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violation avant même de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-20}

- Les configurations d'audit sont **étendues au projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les logs de simulation (dry-run) peut interrompre simultanément les tirages d'images, le proxy Cloud SQL et les lectures Secret Manager.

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

2. **Mettre à l'échelle** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, de sorte que la mise à l'échelle est une modification de configuration, pas un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le apply suivant). Le HPA ne réduit jamais la taille en dessous de 1 réplica, donc `min_instance_count = 0` ne parque pas l'application ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; une nouvelle image est compilée (build) et le pod est remplacé lors d'une mise à jour continue (rolling update). Coder applique les migrations de la nouvelle release au démarrage (Lab 3).

4. **Redémarrer les pods** pour intégrer des secrets renouvelés ou une image rediffusée (push) :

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

7. **Inspecter la base de données** — l'instance partagée utilise une adresse IP privée, vérifiez-la donc via Coder et la console plutôt que de vous connecter depuis votre station de travail :

   ```bash
   cd_login                                   # 201: Coder read its users table
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

   Pour SQL, utilisez **Cloud SQL Studio** dans la console avec l'utilisateur de base de données et le mot de passe provenant de
   `$DB_SECRET`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Coder server log (entrypoint banner first)
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="coder"` (votre `application_name`) pour Coder uniquement, ou `severity>=ERROR` pour les échecs.

2. **Surveillance (Monitoring)** — avec `support_users` défini (Lab 2), ouvrez **Surveillance → Tableaux de bord → App_GKE Application - GKE Dashboard**, et examinez **Alertes → Stratégies** (utilisation du processeur et de la mémoire, ainsi que votre alerte du Lab 10) et **Tests de disponibilité** (Lab 10). La page **Kubernetes Engine → Charges de travail** affiche le processeur, la mémoire et le nombre de redémarrages par pod.

3. **Vue de l'équilibreur de charge** — une fois la passerelle (Gateway) active (Labs 19 à 21), **Services réseau → Équilibrage de charge** affiche le taux de requêtes, la latence et l'état de santé du backend, et les décisions Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance observés lorsque ce module a été testé groupe par groupe sur un projet en direct.

- **Le apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son état en empruntant l'identité (impersonation) de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Les versions antérieures considéraient cela comme « aucun cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan (fail the plan)** avec le message *"Cluster '…' was discovered … but its status could not be read"* et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'autorisation d'emprunt d'identité, ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les logs :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` indique une **interruption par sonde (probe kill)**, et non un dépassement de mémoire (out-of-memory, qui signale `OOMKilled`). Vérifiez que le chemin de la sonde renvoie un code 200 littéral au niveau du pod (Tâche 2, étape 3).
- **Coder journalise des erreurs de base de données ou la connexion échoue :** un seul `dial tcp 127.0.0.1:5432: connect: connection refused` au démarrage indique que le sidecar proxy est toujours en cours de démarrage ; Coder réessaie de son côté (observé dans la base de référence, zéro redémarrage). Si le problème persiste, confirmez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Si la segmentation réseau est activée (Lab 6), vérifiez la règle Cloud SQL de la NetworkPolicy. Après une rotation de mot de passe, redémarrez les pods (Lab 16).
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` indique `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de s'exécuter silencieusement sans effet.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (Lab 8 ; augmentez le quota ou utilisez des suffixes binaires pour la mémoire), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota de processeur du projet — réduisez la taille des autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'adresse IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La passerelle (Gateway) renvoie 503 / 404 / pas de TLS :** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du pod — la vérification de santé de la Gateway nécessite un `200` littéral, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'est pas informatif ; fiez-vous à la réponse HTTP transitant par l'équilibreur de charge.
- **Un paramètre a été « applied » mais rien n'a changé :** consultez la section *Watch out for* du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (uniquement lors de la création), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (sans effet sur un socle), et les clés d'objet mal orthographiées (ignorées silencieusement).
- **La mise à jour du StatefulSet échoue avec l'erreur "Missing Resource Identity After Update" :** un bug du fournisseur. Réexécutez **Update** sans modification ; lors des tests, la deuxième exécution est allée au bout dans les deux cas.
- **Échec de la compilation (build) ou de la mise en miroir de l'image :** consultez **Cloud Build → Historique** ; la charge de travail conserve son image précédente.
- **403 / erreurs d'autorisation de l'application :** le pod s'exécute en tant que compte de service (SA) Kubernetes lié par Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce SA `secretAccessor` (le module le fait pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges spécifiques à chaque paramètre.

---

## Task 6 — Suppression [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (RAD « oublie » ainsi le déploiement). Cela supprime tout ce que le module a créé : la charge de travail (workload) Kubernetes
et l'espace de noms, la base de données et l'utilisateur, les secrets Secret Manager, les buckets GCS,
les jobs Kubernetes, la Gateway et les adresses IP statiques, la règle Cloud Armor et les objets de surveillance. Les ressources détenues par **Services_GCP**
(le VPC, le cluster GKE, le serveur Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne sont
pas supprimées ici.

**Ce que les labs thématiques laissent derrière eux — supprimez-les vous-même :**

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées/inutilisées coûtent peu. Détruisez les versions de clé dans **Security → Key Management** si nécessaire |
| Lab 18 | Votre bucket SQL intermédiaire | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les chez votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lors de la suppression de la Gateway |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; règle de projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son équilibreur de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

---

### Remarques spécifiques à Coder pour les tâches 3 à 6 {#coder-specific-notes-for-tasks-36}

- **Conserver un réplica.** `max_instance_count` doit rester `1` sans licence Coder Premium (voir
  le Lab 4) ; effectuez plutôt un dimensionnement vertical avec `container_resources` ; le pod est remplacé par la
  nouvelle taille.
- **Mise à niveau de Coder.** Définissez `application_version` sur un tag de version Coder (`vX.Y.Z`). L'image est
  reconstruite à partir de ce tag et `coder server` migre la base de données lors de son premier démarrage. Effectuez
  d'abord une sauvegarde (Lab 17) : un retour arrière (rollback) sur l'image n'annule pas une migration.
- **Les workspaces ne démarrent jamais.** Ce module ne déploie que le plan de contrôle (control plane). Vérifiez qu'un template
  existe et que son provisioner dispose des identifiants pour sa cible de calcul, et que
  `CODER_ACCESS_URL` dans la bannière de démarrage est l'adresse que les agents peuvent joindre.
- **Le pod démarre, puis s'arrête avec une erreur de base de données.** Lisez la bannière `[cloud-entrypoint]` : l'hôte
  doit être `127.0.0.1` avec `sslmode=disable` sur GKE. Le job `db-init` crée le rôle et
  la base de données et attribue la propriété du schéma `public` au rôle ; en cas d'échec, les migrations de Coder
  ne peuvent pas créer les tables.
- **`MANIFEST_UNKNOWN` lors du build de l'image.** Le tag Coder n'existe pas ; les tags Coder commencent par
  `v`.
- **Suppression.** La suppression du déploiement supprime la base de données de Coder — utilisateurs, templates, enregistrements de workspace
  et clés de signature qui y sont stockés. Les workspaces créés par Coder sur du calcul externe ne sont
  **pas** supprimés par ce module ; supprimez-les d'abord depuis Coder. Effectuez un export (Lab 17) si vous
  risquez d'avoir besoin des données.

## Annexe — Variables de câblage de la plateforme pour le groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais dans le formulaire ; elles sont définies par la plateforme.

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL de la documentation du module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. |
| `requires_services` | voir `variables.tf` | **Non** | Table explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette table (et non module_services, qui est une liste lisible par l'humain pour l'interface de confirmation de déploiement) pour décider quels indicateurs create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester à false pour le chemin de déploiement automatisé : la machine virtuelle Compute Engine NFS+Redis gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, jamais quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Spécifie les services du module. |
| `credit_cost` | `175` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. |
| `require_credit_purchases` | `false` | **Non** | Applique une vérification du solde de crédits avant le déploiement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque la valeur est true, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur false pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `container_build_config` | voir `variables.tf` | Oui | Dockerfile/Contexte pour les builds personnalisés. Non référencé — contrôlé par le module Common. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé pour créer les ressources. |
| `impersonation_service_account` | `""` | Oui | Compte de service dont l'identité doit être empruntée lors de l'appel des API GCP à partir de scripts shell. |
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
| `scripts_dir` | `""` | Oui | Chemin d'accès au répertoire des scripts. Dérivé de module.coder_app.path et transmis au module socle (foundation). |
| `elasticsearch_url` | `""` | Oui | Point de terminaison HTTP Elasticsearch pour la recherche en texte intégral de Coder. Défini sur la sortie elasticsearch_endpoint d'Elasticsearch_GKE (par ex., 'http://10.0.0.20:9200'). Laissez vide pour désactiver Elasticsearch. |
| `elasticsearch_username` | `""` | Oui | Nom d'utilisateur pour l'authentification Elasticsearch. Laissez vide lorsque xpack.security.enabled est à false. |
| `ingress_settings` | `"all"` | Oui | Paramètres d'entrée (ingress). Non référencé — l'entrée GKE est gérée par enable_custom_domain. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Paramètre de sortie (egress) VPC. Non référencé dans les modules GKE. |
| `display_name` | `"Coder"` | Oui | Nom d'affichage lisible par l'humain. Non référencé dans ce module GKE. |
| `description` | `"Coder control plane on GKE Autopilot"` | Oui | Description de l'application. Non référencé dans ce module GKE. |
| `elasticsearch_password_secret` | `""` | Oui | ID de secret Secret Manager contenant le mot de passe Elasticsearch (émis en tant qu' elasticsearch_password_secret_id par le module Elasticsearch). Lorsqu'il est défini, injecté en tant qu' ELASTICSEARCH_PASSWORD et le socle (foundation) accorde le rôle secretAccessor au SA de la charge de travail. Laissez vide pour un cluster non authentifié. |
| `cloud_sql_proxy_version` | `"2-alpine"` | Oui | Tag de l'image du proxy sidecar (mis en miroir dans Artifact Registry). |
| `gateway_backend_stage` | `"dev"` | Oui | Étape Cloud Deploy dont le Service est ciblé par le HTTPRoute de la Gateway. Une seule étape est desservie par la Gateway à la fois. La valeur par défaut 'dev' est l'étape que Terraform provisionne toujours lors du premier apply. Ignoré lorsque enable_cloud_deploy est à false. (par ex., 'dev', 'staging', 'prod') |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend que le job de configuration de la base de données (db-create) se termine avant d'avorter, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de se bloquer jusqu'au dépassement du délai (timeout) externe du build. Définissez cette valeur au moins sur la propre durée d'exécution du job plus une marge. |
| `prereq_subnet_cidr_override` | `""` | **Non** | Remplacement de sous-réseau VPC intégré (inline). Intégré (inline) uniquement. |
| `prereq_gke_pod_cidr_override` | `""` | **Non** | Remplacement de plage de pods de cluster intégré (inline). Intégré (inline) uniquement. |
| `prereq_gke_service_cidr_override` | `""` | **Non** | Remplacement de plage de services de cluster intégré (inline). Intégré (inline) uniquement ; les trois remplacements doivent être définis ensemble (vérification au moment du plan). |
| `service_port` | `80` | Oui | Port exposé sur le Service Kubernetes (le port auquel les clients se connectent). Par défaut à 80 pour les applications HTTP standard. Définissez-le pour correspondre au port natif de l'application lorsque les clients doivent se connecter sur ce port spécifique. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le Service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reprend la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc sa modification n'a aucun effet ici. Par défaut à une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | Plan de contrôle (control plane) `/28` du cluster intégré (inline). Intégré (inline) uniquement. |
| `job_active_deadline_seconds` | `3600` | Yes | Budget de temps réel (wall-clock budget) pour un Job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non à partir du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster se réduit à zéro, donc le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le socle (Foundation) ; main.tf ne le transmet pas, donc la propre valeur par défaut d'App_GKE s'applique - le même modèle inerte que job_execution_wait_timeout. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Identity | Acheminer les alertes de surveillance vers les personnes concernées et apposer des libellés d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes qui s'affichent |
| Lab 3 — Application Identity | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms des ressources, et comprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime & Scaling | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et apprendre quels paramètres d'exécution ne prennent effet qu'à la création |
| Lab 5 — Environment Variables & Secrets | Injecter une configuration simple et des secrets Secret Manager dans le pod, et observer le déplacement automatique des valeurs ayant l'apparence d'identifiants dans un Secret Kubernetes |
| Lab 6 — GKE Backend & Cluster | Verrouiller l'espace de noms Coder avec une NetworkPolicy sans perturber le chemin de la base de données ou de l'équilibreur de charge, et affiner les délais d'arrêt et de déploiement |
| Lab 7 — StatefulSet / PVC | Convertir la charge de travail en un StatefulSet doté d'un disque persistant par pod et **prouver** la persistance grâce à un cycle écriture-redémarrage-lecture |
| Lab 8 — Resource Quota | Plafonner la consommation de l'espace de noms avec une ResourceQuota dimensionnée pour que les mises à jour progressives continuent de fonctionner |
| Lab 9 — Reliability | Maintenir l'application disponible pendant les mises à niveau des nœuds à l'aide d'un PodDisruptionBudget et répartir les réplicas entre les zones |
| Lab 10 — Observability | Ajuster les sondes de démarrage, de vivacité et de disponibilité (readiness) (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité ainsi qu'une alerte personnalisée |
| Lab 11 — Workload Automation | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application joint via une URL injectée |
| Lab 12 — CI/CD | Signer l'image pour Binary Authorization et lire la règle ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Déplacer le montage NFS partagé, prouver que les fichiers survivent à un redémarrage, et comprendre pourquoi NFS est également ce qui fournit Redis |
| Lab 14 — Cloud Storage | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur non-root de l'application, et le chiffrer avec CMEK |
| Lab 15 — Redis Cache | Pointer l'application vers un hôte/port Redis et voir comment la définition d'un mot de passe modifie ce qui est injecté |
| Lab 16 — Database Backend | Ajouter des extensions et des alias de variables d'environnement à la base de données PostgreSQL de Coder, et exécuter une véritable rotation de mot de passe que Coder prend en compte au redémarrage |
| Lab 17 — Backup & Maintenance | Planifier le CronJob d'export de la base de données, exécuter une sauvegarde à la demande, et voir ce qu'une restauration nécessite |
| Lab 18 — Custom SQL Scripts | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS vers la base de données de l'application |
| Lab 19 — Access & Networking | Placer l'application derrière l'équilibreur de charge Gateway API avec un certificat HTTPS `nip.io` sans configuration (ou votre propre domaine) et contrôler son IP statique |
| Lab 20 — Identity-Aware Proxy | Exiger une connexion Google en amont de l'application avec IAP |
| Lab 21 — Cloud Armor & CDN | Associer un WAF Cloud Armor qui bloque les attaques SQLi/XSS et limite le débit, et voir ce que fait et ne fait pas `enable_cdn` |
| Lab 22 — VPC Service Controls & Audit Logging | Activer l'historique d'audit du projet ; étudier un périmètre VPC Service Controls en mode simulation (dry-run) |
