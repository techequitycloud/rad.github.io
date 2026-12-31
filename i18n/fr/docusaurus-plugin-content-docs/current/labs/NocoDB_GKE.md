---
title: "NocoDB sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez NocoDB sur GKE Autopilot dans votre propre projet Google Cloud — mise en place guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/NocoDB_GKE.md @ ce7fdd13 sha256:f967b761673c -->

# NocoDB sur GKE Autopilot — Guide de lab {#nocodb-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/NocoDB_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** chemin principal (Tâches 1 à 2) environ 45 à 60 minutes, dont une grande partie passée à attendre Cloud SQL,
le build d'image et le certificat de la Gateway ; chaque lab thématique 10 à 40 minutes ; l'ensemble des labs de bout en bout
environ 8 à 9 heures.

NocoDB est une plateforme de base de données no-code open-source : elle transforme une base de données relationnelle en une
interface similaire à un tableur avec des vues grille, formulaire, galerie et kanban, ainsi qu'une API REST pour chaque
table. Le module **NocoDB on GKE Autopilot** crée une image légère avec Cloud Build
(`FROM nocodb/nocodb:<NOCODB_VERSION>` ; la valeur par défaut `application_version = "latest"` utilise le
tag amont `latest`) qui ajoute un script de démarrage, `nocodb-entrypoint.sh`. À chaque démarrage, ce
script convertit les variables `DB_*` de la plateforme en URL de connexion NocoDB `NC_DB` (toujours
`127.0.0.1:5432`, le sidecar Cloud SQL Auth Proxy, avec le mot de passe encodé en URL), définit
`NC_PUBLIC_URL` à partir de l'URL du service injectée, puis lance NocoDB. Le module exécute NocoDB sous forme de
**Deployment** sur le cluster GKE Autopilot partagé, en écoute sur le port **8080**, avec un réplica
par défaut (`min_instance_count = 1`, `max_instance_count = 10` pour le HPA) et un
sidecar **cloud-sql-proxy**. Ses métadonnées résident dans une base de données et un utilisateur **PostgreSQL** dédiés sur
l'instance Cloud SQL partagée, créés par le job `db-init`. Un secret de signature JWT généré
(`NC_AUTH_JWT_SECRET`) et le premier mot de passe généré du super admin `admin@example.com` sont
conservés dans Secret Manager. L'application est publiée par l'intermédiaire d'une Gateway dotée d'un
certificat géré par Google sur un nom d'hôte `<a-b-c-d>.nip.io`. Il s'agit d'un wrapper léger : les
éléments spécifiques à NocoDB (le Dockerfile et le script de démarrage, le job `db-init`, les deux secrets, le
bucket `uploads` et `NC_REDIS_URL` lorsque Redis est activé) proviennent de la configuration d'application NocoDB partagée, et
tout le reste — réseau, secrets, jobs, sécurité et surveillance — provient du socle App_GKE.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur la création
de bases NocoDB. Il regroupe plusieurs labs en un seul : chacun déploie et vérifie un socle de référence, puis vous choisissez
les labs thématiques qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 et 2).** Déployez un socle de référence avec les valeurs par défaut et vérifiez-le, ce qui inclut
  la création du premier compte NocoDB. Tout le monde réalise cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer NocoDB avec les valeurs par défaut, se connecter en tant qu'administrateur et répertorier chaque ressource créée | 45-60 min | Référence | Aucun |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et attribuer des labels d'imputation des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générées | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que les opérateurs voient (tableau de bord, descriptions) sans toucher aux noms des ressources, et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner et mettre à l'échelle NocoDB avec le HPA, comparer VPA et HPA, et identifier les paramètres d'runtime qui ne prennent effet qu'à la création | 30 min | Oui (davantage de pods) | Aucun |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets de Secret Manager dans le pod, et observer la conversion automatique des valeurs ressemblant à des identifiants en Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Isoler l'espace de noms NocoDB avec une NetworkPolicy et ajuster les délais d'arrêt et de déploiement (rollout), tout en s'assurant que NocoDB accède toujours à Cloud SQL et que le chemin de la Gateway fonctionne | 25 min | Non | Service mesh / Multi-Cluster Services optionnels, non requis |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en StatefulSet avec un disque persistant par réplica (pod) et **prouver** la persistance avec une séquence écriture–redémarrage–lecture | 35 min | Oui (un disque de 10 Gio par pod) | Aucun |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner ce que l'espace de noms peut consommer avec une ResourceQuota dimensionnée pour que les mises à jour progressives (rolling updates) fonctionnent toujours | 15 min | Non | Aucun |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Maintenir l'application disponible pendant les mises à niveau des nœuds avec un PodDisruptionBudget et répartir les réplicas entre les zones | 20 min | Oui (un deuxième pod) | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes de démarrage, de vivacité et de disponibilité (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité (uptime check) ainsi qu'une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service connexe que l'application joint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Observer le montage par défaut du bucket `uploads` qui stocke les pièces jointes, vérifier qu'une pièce jointe survit à un redémarrage, monter le partage NFS partagé et comprendre pourquoi NFS fournit également Redis | 20 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur applicatif non-root et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucun |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Activer le cache Redis de NocoDB et observer comment un mot de passe Redis modifie les éléments injectés | 15 min | Non | Aucun |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Ajouter des extensions PostgreSQL, exposer la connexion sous des noms de variables d'environnement supplémentaires et effectuer une rotation du mot de passe de la base de données sans perturber NocoDB | 40 min | Petit (job de rotation + déclencheur) | Aucun |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifier le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et identifier les prérequis d'une restauration | 25 min | Faible (bucket de sauvegarde) | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données de l'application | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Consulter l'équilibreur de charge Gateway API par l'intermédiaire duquel NocoDB est publié par défaut, son certificat `nip.io` et sa sonde de santé, et ajouter votre propre domaine | 40 min | Oui (LB global + IP) | Domaine personnel optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une authentification Google en amont de NocoDB avec IAP | 30 min | Petit | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les injections SQL et les attaques XSS et applique une limitation du taux de requêtes, et observer le rôle de `enable_cdn` | 35 min | Oui (règle Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer NocoDB depuis la plateforme RAD, vous connecter en tant qu'administrateur et localiser chaque ressource
  provisionnée dans le cluster et le projet.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a bien pris effet en relisant la charge de travail, le job, le bucket, le secret ou la politique déployés.
- Effectuer la rotation du mot de passe de la base de données et confirmer que NocoDB se reconnecte.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact
  Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin
  de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il
  existe déjà dans le projet cible et, sinon, le provisionne avant ce module
  (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` complétés.
- Les droits IAM **Project Owner** (ou équivalent) sur le projet, afin de pouvoir lire les informations du cluster, de Cloud SQL,
  de Secret Manager et de Monitoring. `kubectl` nécessite au moins **Kubernetes Engine Developer**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifie ensuite à l'aide du bouton **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- Un **accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="nocodb"             # application_name (Group 3) — change if you chose another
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
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, PDB, NetworkPolicy, secrets)
export WL="deploy/$SERVICE"                # NocoDB runs as a Deployment by default
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Exécutez à nouveau le bloc nom-dérivé après la tâche 1, une fois que l'espace de noms existe. D'autres variables proviennent
du déploiement en cours et sont définies dans les tâches 1 et 2 : `HOST` (le nom d'hôte HTTPS public),
`URL`, et le compte administrateur (`NC_EMAIL`, `NC_PASSWORD`).

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Sécurité des mises à jour (Update-safe ou non).** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées du module. Un champ signalé comme sûr pour la mise à jour (update-safe) peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce fanion affiche un avertissement avant toute modification, car celle-ci peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non signalés sont en lecture seule — il s'agit d'une protection de la plateforme pour un déploiement de production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis procédez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel (bring-your-own project).
- **La validation lors du plan fait partie de l'apprentissage.** Si une combinaison n'est pas valide, la mise à jour échoue à l'étape du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs montrent délibérément un tel cas.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis faites **Revert** (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause de chaque changement.
- **Vérifier en relisant la ressource déployée.** Chaque étape de vérification (Verify) lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'endpoint, ou une séquence écriture–redémarrage–lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres se sont appliqués en vert sans rien modifier (mentionné dans la section *Watch out for* de chaque lab). Un apply réussi (vert) n'est pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

La base (baseline) correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc abordé ici plutôt que dans son propre lab.

Ce que les valeurs par défaut vous procurent : un pod NocoDB (`1000m` CPU / `1Gi` limites) sous un HPA pouvant
monter jusqu'à 10 (`min_instance_count = 1`, `max_instance_count = 10`) ; un **Deployment** avec la
stratégie **RollingUpdate** (déduite, car NFS est désactivé) ; un sidecar **cloud-sql-proxy**
(`enable_cloudsql_volume = true`) ; une base de données et un utilisateur PostgreSQL sur l'instance Cloud SQL partagée ;
pas de NFS et pas de Redis (`enable_nfs = false`, `enable_redis = false`) ; une Gateway dotée d'une IP
globale réservée, d'un certificat géré par Google et d'un nom d'hôte HTTPS `<ip-with-dashes>.nip.io`
(`enable_custom_domain = true`) ; le mot de passe de la base de données et le secret JWT
(`secret-<tenant><hash>-nocodb-jwt-secret`) dans Secret Manager, synchronisés dans l'espace de noms ; un CronJob
quotidien d'export de base de données ; et les buckets `gcs-<service>-data` (l'entrée `storage_buckets`
par défaut du module), `gcs-<service>-uploads` (ajouté par la configuration NocoDB) et `gcs-<service>-backups`.
Le bucket `uploads` est monté dans le pod sur `/usr/app/data` ; les deux autres ne le sont pas.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **NocoDB (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'a pas, puis construit l'image
   wrapper avec Cloud Build, crée les secrets, l'espace de noms, les secrets Kubernetes
   synchronisés depuis Secret Manager et les buckets, exécute le job `db-init` (`postgres:15-alpine`,
   `create-db-and-user.sh`) pour créer la base de données et l'utilisateur, puis crée le Deployment et la
   Gateway. NocoDB crée ses propres tables au premier démarrage. Un premier déploiement prend environ
   **20 à 35 minutes** (la création de Cloud SQL domine lorsque Services_GCP est nouveau).

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply tenant compte de Kubernetes ; attendez-vous à deux phases d'apply dans les logs.

3. Lorsque le déploiement indique un succès, relancez le bloc de noms dérivés de la section **Prerequisites** afin que `NS`, `SERVICE` et `PREFIX` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get deploy,pods,pvc,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à un Deployment `$SERVICE` avec un pod `2/2` (NocoDB plus `cloud-sql-proxy`), un job
   `db-init` complété, un CronJob `$SERVICE-db-export`, aucun PVC et une Gateway `${PREFIX}-gateway`.

4. Recherchez l'adresse publique. Les sorties (**Outputs**) du déploiement affichent `service_url` ; vous pouvez également la déduire de l'adresse de la Gateway :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   La Gateway est le seul point d'entrée public : lorsqu'elle est activée, le service NocoDB est créé sous
   la forme `ClusterIP` même si `service_type` a pour valeur par défaut `LoadBalancer`, de sorte que rien ne peut contourner IAP
   (lab 20) ou Cloud Armor (lab 21).

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP où les ressources sont déployées. (ex. 'mon-projet-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Santé.** `/api/v1/health` est le chemin des sondes de démarrage, de vivacité et de disponibilité (readiness) ainsi que
   de la vérification de santé de la Gateway, qui nécessite un `200` littéral :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/api/v1/health"     # 200
   ```

   *HTTP 200 a été enregistré dans la référence du 2026-09-10.*

   > Un certificat géré par Google et une Gateway tout juste créés peuvent prendre **5 à 15 minutes** après la fin du déploiement
   > avant de répondre en HTTPS, et le certificat jusqu'à une heure. En attendant, accédez au pod
   > via un transfert de port (port-forward) : `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`, puis
   > `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8080/api/v1/health`.

2. **Connectez-vous en tant qu'administrateur.** Lors de son premier démarrage, avant que le site ne soit public, NocoDB crée
   le super administrateur `admin@example.com` avec un mot de passe généré. Les **Outputs** du déploiement affichent
   `admin_password_secret`, le nom du secret Secret Manager qui le contient. Conservez les
   identifiants dans votre shell pour les vérifications ultérieures :

   ```bash
   export NC_EMAIL="admin@example.com"
   export NC_PASSWORD="$(gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT")"
   curl -s -o /dev/null -w "%{http_code}\n" -H "Content-Type: application/json" \
     -d "{\"email\":\"${NC_EMAIL}\",\"password\":\"${NC_PASSWORD}\"}" "${URL}/api/v1/auth/user/signin"   # 200
   ```

   *Une connexion retournant 200 a été enregistrée dans la référence du 2026-09-10.* Une connexion sollicite la
   base de données, de sorte que les labs ultérieurs réutilisent cette commande comme test « NocoDB accède toujours à Cloud SQL ».

   Ouvrez `$URL` dans un navigateur, connectez-vous avec la même adresse et le même mot de passe (`echo "$NC_PASSWORD"`), et
   créez une base et une table avec quelques lignes — cela prouve que NocoDB écrit dans PostgreSQL, et non pas seulement
   que la page se charge. Si vous changez le mot de passe dans NocoDB, mettez également à jour `NC_PASSWORD`. Les visiteurs peuvent
   toujours créer des comptes ordinaires ; IAP (lab 20) les bloque.

3. **Vérifiez ce qui a été indiqué à NocoDB** (les noms uniquement pour les secrets) :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
     'cat /proc/1/environ | tr "\0" "\n" | grep -E "^(NC_PUBLIC_URL|GKE_SERVICE_URL|DB_HOST|DB_NAME|DB_USER|GCS_BUCKET_NAME)="; printenv | cut -d= -f1 | grep -x -e NC_AUTH_JWT_SECRET -e DB_PASSWORD'
   ```

   Lisez `/proc/1/environ`, et non un `printenv` frais : `NC_PUBLIC_URL` et `NC_DB` sont exportés par le
   script de démarrage, de sorte que seul le processus en cours d'exécution les possède. Attendu : `NC_PUBLIC_URL` égal à
   `GKE_SERVICE_URL` (`https://<a-b-c-d>.nip.io`), `DB_HOST` `127.0.0.1`, `DB_NAME` et `DB_USER`
   nommés d'après le service, et les noms `NC_AUTH_JWT_SECRET` et `DB_PASSWORD` présents.
   *L'égalité `NC_PUBLIC_URL` = `GKE_SERVICE_URL` a été enregistrée dans la référence du 2026-09-10.*

4. **Voir ce que le socle a provisionné :**

   ```bash
   kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'   # nocodb, cloud-sql-proxy
   gcloud sql databases list --instance="$(gcloud sql instances list --project="$PROJECT" --format='value(name)' --filter="databaseVersion~POSTGRES" | head -1)" \
     --project="$PROJECT" --format="value(name)" | grep "$APP"
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud secrets list --project="$PROJECT" --filter="name~${APP}" --format="value(name)"
   ```

   Attendez-vous aux trois buckets listés dans la tâche 1, à la base de données nommée d'après le service, au secret
   JWT et au mot de passe du premier administrateur. *Code uniquement.*

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms (namespace), un Deployment et un compartiment (bucket) **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs auxquels accorder l'accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Yes | Libellés clé-valeur appliqués à toutes les ressources créées par ce module. (par ex., &#123; environment = "dev", team = "platform" }) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que des canaux de notification, deux politiques d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour sur place** sur l'espace de noms (namespace), le Deployment, les objets de compte de service et les compartiments (buckets). Rien n'est remplacé. Environ 5 minutes.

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

Attendu : les deux étiquettes présentes sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `NocoDB - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

*Vérifié sur `App_GKE`, groupe 2 ; non réexécuté sur NocoDB.*

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/api/v1/health" >/dev/null; done`) pour voir les panneaux de requêtes et de CPU bouger.

#### Points de vigilance {#watch-out-for}

- Les clés/valeurs des libellés doivent être en minuscules (règles des libellés GCP). Un libellé non valide provoque l'échec de l'apply sur la première ressource GCP qui le rejette.
- `support_users` est réservé aux alertes. L'accès à l'application est contrôlé par l'IAP (Lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

L'annulation (revert) supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité (uptime check) ou `alert_policies` — maintient la surveillance activée).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, et savoir quel champ d'identité ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et une description et découvrir où ils apparaissent · comprendre pourquoi `application_name` est fixe · voir ce que fait `application_version` sur un build personnalisé.
**Durée :** 10 min · **Coût :** nul · **Prérequis / configuration externe :** Le `support_users` du Lab 2 permet l'existence du tableau de bord, qui est l'endroit où le nom d'affichage s'affiche.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"nocodb"` | **No** | Identifiant interne de l'application. (ex. : 'nocodb', 'nocodb-hr') |
| `application_display_name` | `"NocoDB"` | Yes | Nom lisible par l'humain pour l'application. (ex. : 'NocoDB', 'NocoDB Production') |
| `application_description` | `"NocoDB on GKE Autopilot"` | Yes | Brief description of the application's purpose. (e.g., 'NocoDB on GKE') |
| `application_version` | `"latest"` | Yes | Tag de version appliqué à l'image de conteneur. (ex. : '0.204.0', 'latest') |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "NocoDB (lab)"                      # shows up in the dashboard title
application_description  = "NocoDB lab deployment"             # documentation only
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour**. Seul le tableau de bord est mis à jour sur place ; aucune modification de la charge de travail. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "NocoDB (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

*Vérifié sur `App_GKE`, groupe 3 ; non réexécuté sur NocoDB.*

#### Pour aller plus loin {#explore-further-1}

- **Version bump :** définissez `application_version` sur un tag de version NocoDB publié comme `nocodb/nocodb:<tag>` (vérifiez d'abord sur Docker Hub — le build de l'image échoue sur un tag qui n'existe pas). La valeur par défaut `latest` suit l'amont à chaque re-build. NocoDB migre ses propres tables au démarrage ; effectuez d'abord un export (Lab 17), car un schéma plus récent ne peut pas être ouvert par une version plus ancienne. Surveillez **Cloud Build → History** pour un nouveau build, puis confirmez le nouveau tag : `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. Les pods utilisent `imagePullPolicy: Always` pour les images personnalisées, ce qui fait qu'une image reconstruite sous un tag réutilisé est tout de même récupérée (pull).

#### Points de vigilance {#watch-out-for-1}

- Une montée de version reconstruit l'image — cela teste Cloud Build autant que le module. Si le build échoue, la charge de travail conserve l'image précédente.
- La configuration de base utilise la stratégie **Recreate** (NFS étant monté), de sorte qu'un déploiement de version entraîne une brève interruption pendant que l'ancien pod s'arrête avant que le nouveau ne démarre.

#### Rétablir {#revert-1}

```hcl
application_display_name = "NocoDB"
application_description  = "NocoDB on GKE Autopilot"
application_version      = "latest"     # only if you bumped it; triggers another build
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** Contrôler le nombre de pods en cours d'exécution et leur taille, choisir entre l'autoscaling horizontal (HPA) et vertical (VPA), et apprendre quels paramètres d'exécution ne sont appliqués que lors de la création de la charge de travail.

**Vous allez :** augmenter le seuil minimal et maximal du HPA et observer l'apparition d'un deuxième pod · allonger le délai d'expiration de l'équilibreur de charge · modifier la taille du pod et voir son remplacement · constater que le plan refuse un VPA avec un minimum supérieur à 1.
**Temps :** 30 min · **Coût :** chaque pod supplémentaire est facturé pour ses demandes de processeur/mémoire (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Détermine si la charge de travail Kubernetes est déployée. Définissez sur false pour provisionner uniquement l'infrastructure de support. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Active l'autoscaling vertical des pods (VPA). Recommandé pour les clusters GKE Autopilot afin de réduire les coûts. |
| `container_image_source` | `"custom"` | **Non** | Détermine l'origine de l'image de conteneur. Utilisez 'prebuilt' pour déployer un URI d'image existant, ou 'custom' pour compiler à partir des sources. |
| `min_instance_count` | `1` | Yes | Nombre minimal de répliques de pods. Définit le champ minReplicas du HPA (par exemple, 1, 2). |
| `max_instance_count` | `10` | Oui | Nombre maximal de réplicas de pods autorisés. Définit le champ maxReplicas du HPA. (par ex., 10, 20) |
| `container_image` | `""` | Oui | URI de l'image. Image déployée sur GKE. (par ex., 'us-docker.pkg.dev/cloudrun/container/hello') |
| `container_port` | `8080` | Oui | Port TCP sur lequel l'application écoute à l'intérieur du conteneur. NocoDB utilise 8080 par défaut. |
| `container_resources` | voir `variables.tf` | Oui | Limites CPU/Mémoire pour le conteneur NocoDB. Exemple : &#123; cpu_limit = "1000m", memory_limit = "1Gi", cpu_request = null, mem_request = null }. |
| `timeout_seconds` | `300` | Yes | Durée maximale en secondes pendant laquelle l'équilibreur de charge attend la réponse d'un pod de backend. Plage valide : 0–3600. (ex. : 300) |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Utilisez 'http1' pour HTTP/1.1 ou 'h2c' pour HTTP/2. |
| `container_build_config` | see `variables.tf` | Yes | Configuration de build. Dockerfile / contexte pour les builds personnalisés. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", dockerfile_content = null, context_path = ".", build_args = &#123;}, artifact_repo_name = null }. |
| `enable_image_mirroring` | `true` | **No** | Met en miroir l'image de conteneur depuis son registre source vers Artifact Registry avant le déploiement. Recommandé pour éviter les limites de débit des registres. |
| `enable_cloudsql_volume` | `true` | Yes | Injecte un conteneur sidecar Cloud SQL Auth Proxy dans le pod GKE pour des connexions par socket Unix sécurisées vers Cloud SQL. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix du proxy d'authentification Cloud SQL est monté. (p. ex., '/cloudsql') |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Libellés personnalisés appliqués spécifiquement à la ressource Kubernetes Service. |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
min_instance_count = 2          # HPA floor: a second pod starts
max_instance_count = 5          # HPA ceiling / cost cap
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
container_resources = {
  cpu_limit    = "2000m"        # the pod is replaced with this size (see Verify)
  memory_limit = "1Gi"
  cpu_request  = "500m"
  mem_request  = "512Mi"        # mem_request — a misspelt key is silently dropped
}
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. Le HPA est mis à jour sur place et met à l'échelle le Deployment à 2 pods en une minute ou deux. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods, 2/2 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Attendu : le HPA affiche `2/5` et deux pods s'exécutent. Les colonnes de ressources affichent les tailles que vous avez définies (Autopilot peut arrondir une taille à la valeur autorisée) : les pods sont remplacés par la nouvelle taille. *Lu à partir du code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.*

*Vérifié le `App_GKE`, Groupe 4 ; non retesté sur NocoDB.* Deux réplicas NocoDB partagent une base de données PostgreSQL unique, de sorte que les métadonnées et les lignes sont cohérentes entre eux ; `session_affinity = "ClientIP"` maintient un navigateur sur un seul pod.

#### Pour aller plus loin {#explore-further-2}

- **Démontrer la protection du plan (plan guard) :** définissez `enable_vertical_pod_autoscaling = true` tout en activant `min_instance_count = 2`. La mise à jour échoue au plan avec le message *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : l'apply réussit, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` affiche **No resources found**.
- **Image préconstruite :** `container_image_source = "prebuilt"` avec un `container_image` vide fait échouer le plan — essayez-le pour voir le message. Une véritable image préconstruite doit écouter sur `container_port` et répondre au chemin de la sonde, sinon le déploiement n'atteint jamais l'état Ready.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` sont applicables **uniquement à la création** sur un déploiement en cours d'exécution : apply vert, pas de diff, aucun changement.
- Sur Autopilot, vous payez pour les **requêtes**. Laisser les requêtes non définies les rend égales aux limites.
- `max_instance_count` × les connexions à la base de données par pod doivent rester inférieures au paramètre `max_connections` de Cloud SQL ; la configuration de base autorise 10 pods NocoDB.
- **Les pièces jointes sont partagées entre les pods.** Chaque pod monte le bucket `uploads` sur `/usr/app/data`, où NocoDB stocke les fichiers importés (voir Lab 13). Ainsi, avec deux pods, un fichier importé via l'un est visible depuis l'autre, et les fichiers sont conservés lorsqu'un pod est remplacé. *La persistance après un redémarrage a été testée le 25 décembre 2026 ; l'utilisation de deux pods n'a pas été testée.*
- `enable_cloudsql_volume` doit rester `true` : le script de démarrage se connecte toujours à `127.0.0.1:5432`, que seul le proxy sidecar fournit.

#### Rétablir {#revert-2}

```hcl
min_instance_count = 1
max_instance_count = 10
timeout_seconds    = 300
container_resources = { cpu_limit = "1000m", memory_limit = "1Gi" }
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

L'HPA redimensionne le déploiement à un seul pod.

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Transmettre des configurations et des secrets au pod en toute sécurité — valeurs en clair sous forme de variables d'environnement, secrets Secret Manager via la synchronisation Secret Manager de GKE, et valeurs en clair ayant l'apparence d'identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement simples · observer une valeur nommée comme un token devenir un `secretKeyRef` · lire le calendrier de rotation.
**Temps :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques injectées dans le conteneur. (par ex., &#123; NC_DISABLE_TELE = "true" }) |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement dans le pod GKE. (par ex., &#123; NC_AUTH_JWT_SECRET = "nocodb-jwt-secret" }) |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Oui | Calendrier de rotation des secrets. Configure les notifications Pub/Sub. (par ex., '2592000s' pour 30 jours) |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création d'un secret avant de continuer. (par ex. 30) |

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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/lab"  # sentinel replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Mise à jour**. Le secret est ajouté au SecretSync, les Secrets Kubernetes sont mis à jour et le pod est redémarré (roll). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<a-b-c-d>.nip.io/lab / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/lab
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "secret-${PREFIX}-${APP}-jwt-secret" --project="$PROJECT" --format="yaml(rotation)"
```

Un pod qui est `2/2 Running` constitue lui-même une preuve ici : une valeur `secretKeyRef` non résoluble empêche un pod de démarrer. NocoDB ignore les variables `LAB_*` ; elles servent uniquement à démontrer la transmission. *Vérifié le `App_GKE`, Groupe 5 ; non retesté sur NocoDB.*

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes s'effectue environ toutes les **120 s**, donc en ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom avec un double soulignement (`LAB__KEY`) et observez le rejet de la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait aucune rotation — il planifie uniquement des notifications.
- **Ne remplacez pas `NC_DB`, `NC_AUTH_JWT_SECRET` ou les noms `NC_DB_*`** via ces maps : le script de démarrage privilégie `NC_DB_HOST`/`NC_DB_USER`/… aux valeurs `DB_*` de la plateforme, et un nouveau secret JWT déconnecte tous les utilisateurs.
- NocoDB lit de nombreux paramètres `NC_*` depuis l'environnement (par exemple `NC_DISABLE_TELE = "true"` pour désactiver la télémétrie) ; définissez-les ici.
- Les valeurs mises à jour atteignent le Secret Kubernetes en ~2 minutes, mais n'atteignent le **pod** qu'en cas de redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — Backend GKE et cluster (Groupe 6) {#lab-6--gke-backend--cluster-group-6}

> **Objectif :** isoler l'espace de noms NocoDB avec une NetworkPolicy et ajuster le minutage de l'arrêt et du déploiement progressif, tout en maintenant le fonctionnement du chemin de la Gateway.

**Vous allez :** activer la segmentation réseau ; prouver que NocoDB accède toujours à Cloud SQL et que le chemin de la Gateway fonctionne toujours ; ajuster le délai de grâce et le délai d'expiration du déploiement.
**Durée :** 25 min · **Coût :** aucun · **Prérequis / configuration externe :** Multi-Cluster Services nécessite un fleet enregistré ; le service mesh nécessite Cloud Service Mesh — les deux sont optionnels et ne sont pas requis pour ce lab. Vous avez besoin de `NC_EMAIL` / `NC_PASSWORD` de la tâche 2.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Yes | Active Multi-Cluster Services (MCS) en créant un ServiceExport pour l'application. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **Non** | Active l'injection de service mesh Istio pour l'espace de noms de l'application. Nécessite Cloud Service Mesh ou Anthos Service Mesh. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de service Kubernetes (par exemple, 'ClusterIP', 'LoadBalancer' ou 'NodePort'). |
| `workload_type` | `null` | **Non** | Type de charge de travail. 'Deployment' ou 'StatefulSet'. |
| `termination_grace_period_seconds` | `30` | Oui | Nombre de secondes pendant lesquelles Kubernetes attend après l'envoi de SIGTERM avant de terminer de force le conteneur. Plage valide : 0–3600. (par ex., 60) |
| `enable_network_segmentation` | `false` | **No** | Crée des ressources NetworkPolicy Kubernetes pour restreindre le trafic d'entrée et de sortie entre les pods. |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE dans lequel déployer l'application. Laissez vide pour une auto-découverte. (par ex. 'gke-cluster-1') |
| `namespace_name` | `""` | **No** | Espace de noms Kubernetes dans lequel déployer les ressources de l'application. Laissez vide pour une génération automatique. (ex. : 'nocodb-prod'). Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car cela supprimerait le site avec ses disques. Pour le déplacer, effectuez un nouveau déploiement et restaurez-y une sauvegarde. |
| `session_affinity` | `"ClientIP"` | Oui | Mode d'affinité de session pour le Service Kubernetes. Utilisez 'ClientIP' pour les applications avec état. (par ex., 'None' ou 'ClientIP') |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes pendant lesquelles Terraform attend que le déploiement Kubernetes se termine. (par ex., 1800) |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de lancer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 60      # let in-flight requests finish
deployment_timeout               = 2400    # first boots and big images take time
session_affinity                 = "ClientIP"
service_type                     = "LoadBalancer"   # created as ClusterIP while the Gateway is on
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Crée une NetworkPolicy ; le modèle de pod change (délai de grâce), ce qui entraîne la mise à jour progressive de NocoDB (RollingUpdate : le nouveau pod démarre avant que l'ancien ne s'arrête). 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# NocoDB can still reach the database through the proxy, and the Gateway path still works
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/api/v1/health"                    # 200
curl -s -o /dev/null -w "%{http_code}\n" -H "Content-Type: application/json" \
  -d "{\"email\":\"${NC_EMAIL}\",\"password\":\"${NC_PASSWORD}\"}" "${URL}/api/v1/auth/user/signin"   # 200: NocoDB reached its database
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 60
```

La politique autorise le trafic à l'intérieur de l'espace de noms, depuis les plages de l'équilibreur de charge et des sondes de santé de Google, le DNS, HTTPS vers les API Google, l'IP privée de l'instance Cloud SQL, ainsi que le serveur NFS et Redis lorsqu'ils sont configurés. *Vérifié le `Odoo_GKE`, Groupe 6 ; non retesté sur NocoDB.* La règle Cloud SQL a été corrigée lors de ce test (elle n'autorisait auparavant que `10.0.0.0/8`) ; une connexion réussie après l'application de la politique constitue la vérification qui compte sur NocoDB.

#### Pour aller plus loin {#explore-further-4}

- Démarrez un pod jetable dans un autre espace de noms et essayez d'atteindre NocoDB directement — la connexion doit expirer : `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/api/v1/health`.
- Examinez les règles de sortie (egress) et notez que la règle Cloud SQL cible la véritable IP privée de l'instance.

#### Points de vigilance {#watch-out-for-4}

- **Intégrations sortantes.** Les webhooks NocoDB, les connexions SMTP et à des bases de données externes quittent le pod quel que soit le port qu'ils utilisent. Le protocole HTTPS (443) est autorisé ; le protocole SMTP sur le port 587, ou une source PostgreSQL ou MySQL externe sur les ports 5432/3306, est bloqué sans modification dans NocoDB jusqu'à ce que vous supprimiez la règle.
  *Lecture du code de la règle ; non testé sur NocoDB.*
- `gke_cluster_name` et `namespace_name` ne tolèrent pas les modifications sans redéploiement : les changer délocalise
  l'application (et recrée la Gateway ainsi que son IP réservée). Si vous deviez les fixer, fixez-les aux
  valeurs dérivées visibles aujourd'hui (`$CLUSTER`, `$NS`).
- `deployment_strategy` — la description indique *"Non référencé"*, mais ce module le transmet bien au socle. Laissé à `null`, il se résout ici en `RollingUpdate` (pas de NFS) ; avec NFS activé (Lab 13), il devient `Recreate`. Vérifiez avec `kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}'`.
- Activer `configure_service_mesh` ou `enable_multi_cluster_service` sans la fonctionnalité
  de plateforme sous-jacente fait échouer l'apply ou ne produit aucun effet utile.

#### Rétablir {#revert-4}

`enable_network_segmentation = false`, `termination_grace_period_seconds = 30`, `deployment_timeout = 1800`.

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** Attribuer à chaque réplica son propre disque de blocs persistant en faisant passer la charge de travail à un StatefulSet, et prouver que les données survivent au remplacement d'un pod.

**Vous allez :** convertir le Deployment en un StatefulSet avec un PVC HDD de 10 GiB · ajouter un Service sans tête (headless) · écrire un fichier marqueur, supprimer le pod et relire le marqueur depuis le pod de remplacement.
**Temps :** 35 min · **Coût :** un disque persistant standard de 10 GiB par réplica (conservé jusqu'à sa suppression) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **No** | Active les modèles de PersistentVolumeClaim dans la spécification du StatefulSet. S'applique uniquement lorsque workload_type vaut 'StatefulSet'. |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille de stockage pour chaque PVC provisionné par le StatefulSet. Utilisé uniquement lorsque stateful_pvc_enabled est défini sur true. (par exemple, '20Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **No** | Chemin du système de fichiers à l'intérieur de chaque conteneur de pod où le PVC par pod est monté. Utilisé uniquement lorsque stateful_pvc_enabled est true. (ex. '/var/lib/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes utilisée pour provisionner les PVC du StatefulSet. Laissez vide pour utiliser la StorageClass par défaut du cluster (par ex. 'standard-rwo', 'premium-rwo'). |
| `stateful_headless_service` | `null` | **Non** | Crée un Service Kubernetes sans tête (headless) aux côtés du StatefulSet. S'applique uniquement lorsque workload_type est défini sur 'StatefulSet'. |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre dans lequel les pods sont créés, mis à jour et supprimés dans le StatefulSet. (par exemple, 'OrderedReady' ou 'Parallel') |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet. 'RollingUpdate' ou 'OnDelete'. |
| `stateful_fs_group` | `0` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Définissez à 0 pour laisser fsGroup non défini. |

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
workload_type                  = "StatefulSet"   # explicit, though stateful_pvc_enabled implies it
stateful_pvc_enabled           = true
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/srv/appdata"  # a new path; must not equal nfs_mount_path
stateful_pvc_storage_class     = "rad-hdd-rwo"      # HDD: keeps SSD_TOTAL_GB quota free
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
stateful_fs_group              = 1000            # NocoDB runs as root here, so this only matters for non-root sidecars
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Le formulaire prévient : `workload_type` et `stateful_pvc_enabled` ne peuvent pas être mis à jour en toute sécurité. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une courte interruption. ~10 minutes. Ensuite :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 1000
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/appdata            # a real block device

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/v1/health"   # 200 — still serving
```

*Vérifié sur `App_GKE`, Groupe 7 ; non réexécuté sur NocoDB.* Le marqueur prouve le disque ; les tables de NocoDB restent dans Cloud SQL en permanence.

#### Pour aller plus loin {#explore-further-5}

- **Placer les pièces jointes de NocoDB sur le disque :** `stateful_pvc_mount_path = "/usr/app/data"` (répertoire de données local de NocoDB, où les fichiers téléversés vont par défaut). Le montage de bucket `uploads` par défaut (Lab 13) cède la place et les pièces jointes se retrouvent alors sur le disque. Avec un seul réplica, cela les préserve entre les redémarrages ; avec deux, chaque pod a son propre disque et ses propres fichiers. Les fichiers déjà présents dans le bucket ne sont pas copiés sur le disque. *Vérifié dans un plan, pas sur un site en cours d'exécution.*
- Avec NFS activé (Lab 13), essayez le même chemin pour les deux mécanismes : le plan échoue — *"A container cannot mount two volumes at one path."*
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue en même temps que les paramètres de taille et de chemin associés s'ils sont manquants.
- Augmentez `min_instance_count` à 2 : un deuxième pod `$SERVICE-1` ne démarre qu'après que `-0` est Ready (`OrderedReady`) et obtient son **propre** PVC `data-$SERVICE-1` — le stockage par pod n'est pas un stockage partagé (utilisez NFS, Lab 13, pour cela).
- L'état réel de NocoDB réside dans la base de données PostgreSQL, et ses pièces jointes se trouvent dans le bucket `uploads` par défaut ; un PVC n'a d'importance que si vous le montez sur le répertoire de données local de NocoDB, ou pour d'autres fichiers que vous écrivez sur son chemin de montage.

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` ne s'applique qu'à la création sur un StatefulSet : le modifier ultérieurement applique un changement vert sans effet réel.
- Modifier `stateful_pvc_storage_class` ultérieurement n'affecte que les nouveaux PVC ; les disques existants conservent leur classe sans différence dans le plan.
- La classe par défaut utilise des SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ; passer l'échelle à zéro **conserve** les PVC.
- Une mise à jour de StatefulSet échoue occasionnellement avec le message *« Missing Resource Identity After Update »* (un bogue du provider). Le changement a généralement bien eu lieu : relancez **Update** sans modification, l'opération se termine.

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

> **Objectif :** Plafonner les totaux de processeurs, de mémoire et d'objets que l'espace de noms peut consommer, avec un dimensionnement suffisant pour permettre les déploiements progressifs (rollouts) normaux.

**Vous allez :** créer un objet ResourceQuota avec une marge de sécurité · lire l'utilisation en direct associée · constater que le plan refuse une valeur de mémoire sous forme de nombre entier brut.
**Durée :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée une ResourceQuota Kubernetes dans l'espace de noms de l'application. |
| `quota_cpu_requests` | `""` | Oui | Requêtes CPU totales autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota. (ex. : '4', '4000m') |
| `quota_cpu_limits` | `""` | Oui | Limites totales de CPU autorisées pour l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota. (par exemple, '8', '8000m') |
| `quota_memory_requests` | `""` | Oui | Total des requêtes de mémoire autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour désactiver le quota. Doit utiliser des suffixes d'unités binaires (par ex. '4Gi', '8192Mi'). |
| `quota_memory_limits` | `""` | Oui | Total des limites de mémoire autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour désactiver le quota. Doit utiliser des suffixes d'unités binaires (par ex. '8Gi', '16384Mi'). |

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_resource_quota = true
quota_cpu_requests    = "4"       # >= 2x what the app + sidecar + jobs request,
quota_cpu_limits      = "8"       # so a surge pod or a Job can still be admitted
quota_memory_requests = "8Gi"     # binary suffix: "8Gi", never "8"
quota_memory_limits   = "16Gi"
```

`quota_max_pods`, `quota_max_services` et `quota_max_pvcs` sont déclarés sur ce module (masqués,
Groupe 0) mais **ne sont pas transmis au socle**, de sorte que les limites de nombre d'objets ne peuvent pas être définies ici.

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Attendu : `Used` indique le ou les pods en cours d'exécution — l'application et le sidecar proxy — bien en deçà de `Hard`.

*Vérifié sur `App_GKE`, Groupe 8 ; non réexécuté sur NocoDB.* Dimensionnez le quota pour la mise à jour roulante de NocoDB : deux pods NocoDB ainsi que leurs sidecars proxy coexistent lors de chaque déploiement, et le job `db-export` a également besoin d'espace.

#### Pour aller plus loin {#explore-further-6}

- Définir `quota_memory_requests = "8"` : le plan échoue sur la validation des variables avant qu'aucun changement ne soit opéré.
- Réduisez le quota juste au-dessus de l'utilisation actuelle (par exemple `quota_cpu_requests` égal à la valeur utilisée) et effectuez une modification de version ou un `kubectl rollout restart "$WL" -n "$NS"`. Avec une stratégie RollingUpdate, le pod de surcapacité (surge) est refusé (`kubectl get events -n "$NS" | grep -i quota` affiche `exceeded quota`) ; c'est pourquoi le lab dimensionne le quota à environ deux fois l'état stable.

#### Points de vigilance {#watch-out-for-6}

- Le quota comptabilise **chaque** pod de l'espace de noms, y compris les jobs d'initialisation, le CronJob de sauvegarde et les services additionnels (Lab 11). Dimensionnez pour le pic, et non pour l'état stable.
- Un quota qui correspond exactement à l'ensemble en cours d'exécution bloque les déploiements progressifs (deadlock).

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** Maintenir l'application accessible pendant les perturbations volontaires telles que les mises à niveau de nœuds Autopilot, et répartir les réplicas sur plusieurs domaines de défaillance.

**Vous allez :** exécuter deux réplicas avec un PDB qui autorise exactement une éviction · ajouter des contraintes de répartition topologique (topology spread constraints) et les observer sur la spécification du pod · découvrir quelles valeurs de PDB bloquent indéfiniment les drainages.
**Durée :** 20 min · **Coût :** un second pod · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Yes | Crée un PodDisruptionBudget (PDB) Kubernetes qui limite le nombre de pods pouvant être simultanément indisponibles lors de perturbations volontaires. |
| `pdb_min_available` | `"1"` | Yes | Nombre minimal ou pourcentage de pods qui doivent rester disponibles lors de perturbations volontaires (par ex., '1', '50%'). |
| `enable_topology_spread` | `false` | Oui | Ajoute des TopologySpreadConstraints Kubernetes pour répartir uniformément les pods entre les zones de nœuds GKE. Recommandé pour les déploiements de production avec min_instance_count > 1. |
| `topology_spread_strict` | `false` | Yes | Contrôle le comportement whenUnsatisfiable de la contrainte de répartition topologique. Lorsque défini sur true, les pods sont rejetés si la contrainte de répartition ne peut pas être satisfaite. |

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

**Update**. Le PDB est mis à jour, le modèle de pod reçoit les contraintes de répartition (un rollout), et le HPA passe à 2. ~5-10 minutes. Sur un StatefulSet (si vous avez conservé le lab 7), vous pouvez rencontrer l'erreur du provider "Missing Resource Identity" — relancez **Update**.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

*Vérifié sur `App_GKE`, Groupe 9 ; non réexécuté sur NocoDB.*

#### Pour aller plus loin {#explore-further-7}

- Définissez `pdb_min_available = "50%"` avec `min_instance_count = 1` : `ALLOWED DISRUPTIONS` vaut `0` — 50 % d'un réplica arrondi à l'unité donne un, de sorte qu'un seul pod ne peut jamais être évincé volontairement.
- Définissez `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant chaque réplica bloquerait définitivement le drainage des nœuds.
- `topology_spread_strict = true` avec deux réplicas se planifie généralement encore sur Autopilot ; avec plus de réplicas que de zones, surveillez les événements `FailedScheduling`.

#### Points de vigilance {#watch-out-for-7}

- Un PDB dont le minimum est égal au nombre de réplicas bloque tout drainage et toute mise à niveau de GKE. Prévoyez une marge.
- `pdb_min_available = "1"` sur un seul réplica autorise zéro perturbation ; c'est pourquoi le module ignore le PDB lorsque `max_instance_count` vaut 1.

#### Rétablir {#revert-7}

```hcl
min_instance_count     = 1
max_instance_count     = 10
pdb_min_available      = "1"
enable_topology_spread = false
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Ajuster les sondes qui déterminent quand un pod est démarré, vivant et prêt, et ajouter une surveillance synthétique et basée sur des métriques.

**Vous allez :** configurer les délais des sondes et les observer sur le pod en direct · créer un test de disponibilité (uptime check) ciblant l'hôte par défaut `nip.io` · ajouter une règle d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions des tests de disponibilité) · **Prérequis / configuration externe :** `support_users` du lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité. NocoDB expose /api/v1/health pour les vérifications de santé. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/v1/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/v1/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité (uptime check). Exemple : &#123; enabled = true, path = "/api/v1/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
startup_probe_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/v1/health"
  initial_delay_seconds = 5
  timeout_seconds       = 4
  period_seconds        = 8
  failure_threshold     = 12      # up to ~100 s for a slow start
}
health_check_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/v1/health"   # must return a literal 200
  initial_delay_seconds = 20
  timeout_seconds       = 6
  period_seconds        = 20
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/api/v1/health"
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

Sur ce module, `health_check_config` est **actif** : le wrapper le transmet à la configuration de NocoDB en tant que `liveness_probe`, que le socle utilise pour les sondes de vivacité et de disponibilité (readiness) **ainsi que** pour la vérification de santé de la Gateway. `startup_probe_config` devient de même la sonde de démarrage. Toutes deux utilisent par défaut `/api/v1/health` (démarrage : délai de 30 s, toutes les 10 s ; vivacité : délai de 30 s, toutes les 30 s).

#### Étape 2 — Appliquer {#step-2--apply-8}

**Update**. Le modèle de pod est modifié (déploiement d'un nouveau rollout), un test de disponibilité et une règle d'alerte sont créés. ~5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: initialDelaySeconds 20, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
# startup:            initialDelaySeconds 5,  timeoutSeconds 4, periodSeconds 8,  failureThreshold 12

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /api/v1/health   60s
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/v1/health
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** (Tests de disponibilité) indique que le test réussit depuis plusieurs régions. *Vérifié sur `App_GKE`, Groupe 10 ; non réexécuté sur NocoDB.*

#### Pour aller plus loin {#explore-further-8}

- Pointez plutôt le test de disponibilité sur `/` : NocoDB y sert son application web, ce qui prouve que le front-end est servi tout autant que l'API. Vérifiez d'abord que `/` répond par un code 200 littéral et non par une redirection (`curl -s -o /dev/null -w '%{http_code}' "$URL/"`). *Code uniquement.*
- Cassez intentionnellement la sonde de vivacité (`path = "/nope"`) : l'application renvoie 404, kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds`, et `kubectl get pods` montre que les redémarrages augmentent. Rétablissez la situation rapidement.

#### Points de vigilance {#watch-out-for-8}

- Un test de disponibilité n'est créé que lorsque le point de terminaison possède un hôte public stable : un service LoadBalancer avec `reserve_static_ip = true` (testé en tant que `<ip>.nip.io` via HTTP), un domaine personnalisé ou la Gateway avec `enable_custom_domain = true`. Sur une IP éphémère ou un service ClusterIP, le test est ignoré silencieusement.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- Un chemin de sonde qui renvoie 3xx ou 204 satisfait kubelet mais fait échouer le test de santé de la Gateway (qui exige un 200 explicite), et sur ce module, la Gateway est active dès le départ — un mauvais chemin se traduit par une erreur 503 de la Gateway derrière un pod Ready.

#### Rétablir {#revert-8}

```hcl
startup_probe_config = { enabled = true, type = "HTTP", path = "/api/v1/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }
health_check_config  = { enabled = true, type = "HTTP", path = "/api/v1/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }
uptime_check_config  = { enabled = false, path = "/api/v1/health" }
alert_policies       = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs de configuration ponctuelle dans un ordre contrôlé, un CronJob planifié, et un service compagnon que l'application atteint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'initialisation (en plus du `db-init` par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un pod compagnon `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs d'initialisation (Init Jobs). Jobs Kubernetes à exécuter avant le démarrage de l'application. NocoDB gère ses propres migrations de base de données lors du premier démarrage. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND le job (wait_for_completion), et cette option est définie par défaut sur false ici, si bien qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe, plutôt qu'après la réussite de ce job — les deux pods s'exécutent alors simultanément. Mesuré : un job de base effectuant une pause de 45s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les jobs d'initialisation s'y achèvent avant que le Service ne soit créé. |
| `cron_jobs` | `[]` | Yes | Tâches de cluster planifiées (par ex., '0 2 * * *') |
| `additional_services` | `[]` | **No** | Services GKE sidecar ou auxiliaires. La suppression d'une entrée disposant d'un persistent_volume entraîne la suppression de ce disque ainsi que de ses données. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
initialization_jobs = [
  {                                   # optional: a job named db-init replaces the built-in one
    name             = "db-init"
    image            = "postgres:15-alpine"
    script_path      = "scripts/create-db-and-user.sh"      # NocoDB's own script, as in the default
    secret_env_vars  = { DB_PASSWORD = "DB_PASSWORD", ROOT_PASSWORD = "ROOT_PASSWORD" }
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

**Mise à jour**. De nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, et un déploiement progressif (rollout) de l'application (qui gagne `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. ~8 minutes.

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
  "fetch(process.env.NGINX_URL).then(r=>r.text().then(b=>console.log(r.status,b.slice(0,40))))"
# 200 <!DOCTYPE html>...
```

*Vérifié sur `Odoo_GKE`, Groupe 11 ; non réexécuté sur NocoDB.* L'appel `node -e` suppose que le Node.js de l'image dispose de `fetch` (Node 18+) — *non vérifié sur cette image*. Sur NocoDB, les champs `needs_db` et `needs_secrets` que vous définissez sont **ignorés** par la configuration de NocoDB, de sorte que chaque job ici obtient tout de même le sidecar proxy Cloud SQL ainsi que les secrets de base de données (ce qui est inoffensif pour ces jobs).

#### Pour aller plus loin {#explore-further-9}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son paramètre `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` amène Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Les jobs que vous fournissez s'exécutent aux côtés du `db-init` par défaut de NocoDB ; un job portant le même nom le **remplace**, comme ci-dessus. Le chemin du script est relatif au répertoire de configuration de NocoDB ; `scripts/db-init.sh` n'y existe pas.
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans modification laisse les jobs terminés tranquilles.
- Les pods compagnons comptent pour une ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []          # empty: only NocoDB's default db-init job
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** activer Binary Authorization pour cette application, observer son fonctionnement et comprendre la configuration du pipeline Cloud Build déclenché par GitHub ainsi que du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et consulter les paramètres du cluster ainsi que la politique du projet ; constater que la politique par défaut ne bloque rien ; parcourir les paramètres de CI/CD et de Cloud Deploy.
**Temps :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un token d'accès personnel GitHub (Personal Access Token, `repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite aucun élément externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur Cloud Build qui compile et déploie automatiquement l'application lors d'un git push. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub à connecter à Cloud Build (ex. : 'https://github.com/my-org/my-repo'). |
| `github_token` | `""` | Oui | Jeton d'accès personnel GitHub (PAT) requis pour créer la connexion GitHub Cloud Build. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application GitHub Cloud Build. Préféré pour les dépôts au niveau de l'organisation. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée du déclencheur. Branches, fichiers, etc. Exemple : &#123; branch_pattern = "^main$", included_files = [], ignored_files = [], trigger_name = null, description = "Build trigger", substitutions = &#123; } }. |
| `enable_cloud_deploy` | `false` | **Non** | Bascule le pipeline CI/CD vers un pipeline Google Cloud Deploy géré. Nécessite que enable_cicd_trigger soit défini sur true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Étapes Cloud Deploy (Cloud Deploy Stages). Définit le pipeline de promotion. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les examine et que la politique du projet exige des attestation (attestations). Ces deux éléments sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true            # the policy's evaluation mode stays ALWAYS_ALLOW
```

#### Étape 2 — Appliquer {#step-2--apply-10}

`binauthz_evaluation_mode` est déclaré sur ce module mais **n'est pas transmis au socle**, de sorte que le `ALWAYS_ALLOW` par défaut du socle s'applique toujours ici.

**Update** (le formulaire avertit que l'opération n'est pas update-safe). Attendez-vous à ce que l'attestateur, la note (note) et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images sont refusées uniquement lorsque la politique du projet exige des attestation **et** que le cluster examine les images. Ces deux paramètres sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), puis s'appliquent à l'ensemble des pods du cluster.

*Vérifié sur `App_GKE`, Groupe 12 ; non retesté sur NocoDB.*

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un jeton, vous définiriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez à l'aide de `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, envoyez un commit (push) et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) ainsi qu'un espace de noms par étape ; les promotions vers `prod` nécessitent une approbation.

#### Pour aller plus loin {#explore-further-10}

- Une politique plus stricte (`REQUIRE_ATTESTATION`) est définie dans `Services_GCP`, et non ici. Elle s'applique à l'ensemble du projet et refuse toute image qui n'a pas été signée par chaque attestateur spécifié dans la politique, y compris lors des retours arrière.

#### Points de vigilance {#watch-out-for-10}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail de chaque espace de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD est rejeté au moment du plan — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms propres à chaque étape.

#### Rétablir {#revert-10}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** voir le montage du bucket `uploads` par défaut sur le répertoire de données local de NocoDB (ce qui permet aux pièces jointes importées de survivre au remplacement d'un pod et de les partager entre réplicas), monter le partage NFS partagé à côté et constater que la VM NFS fournit également Redis.

**Vous allez :** activer NFS sur `/mnt/nfs` · écrire, redémarrer, lire · importer une pièce jointes et voir qu'elle survit · comparer `NFS_SERVER_IP` à `REDIS_HOST`.
**Durée :** 25 min · **Coût :** nul (serveur NFS partagé) · **Prérequis / configuration externe :** une base dotée d'un champ **Attachment** (Tâche 2).

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le pod GKE. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Utilisé uniquement lorsque enable_nfs a la valeur true. (ex. : '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (ex. : 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour la VM GCE NFS intégrée (inline). L'ID de déploiement est ajouté pour garantir l'unicité. (par ex., 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est recherché ou créé par la plateforme. |

**Pourquoi c'est important sur NocoDB.** NocoDB conserve ses tables dans PostgreSQL, mais par défaut, il stocke les **pièces jointes** importées sous forme de fichiers dans son répertoire de données local, `/usr/app/data` (valeur par défaut documentée de NocoDB). Le module monte le bucket `uploads` (`gcs-<SERVICE>-uploads`) sur ce répertoire avec GCS Fuse, de sorte que les pièces jointes sont conservées dans le bucket lorsque le pod est remplacé. Vous n'avez pas besoin de NFS pour celles-ci. Le module injecte également `GCS_BUCKET_NAME` et `GCS_BASE_URL` (le bucket `uploads`), mais NocoDB ne lit pas ces variables.
*Testé sur ce module le 25 décembre 2026 : un fichier joint était toujours présent, identique, après un redémarrage et un nouvel apply. Le fait que les fichiers soient perdus sans le montage est le comportement par défaut documenté de NocoDB ; nous ne l'avons pas testé.*

**Si ce déploiement est antérieur au montage, téléchargez vos pièces jointes avant de mettre à jour.** Les fichiers importés avant la mise à jour se trouvent à l'intérieur du pod. La mise à jour remplace le pod et ils sont perdus. Rien ne les copie dans le bucket.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs      = true
nfs_mount_path  = "/mnt/nfs"          # the default; /usr/app/data already holds the uploads bucket
nfs_volume_name = "nfs-data-volume"
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour** (attention : `enable_nfs` ne gère pas la mise à jour en toute sécurité). Le modèle de pod change ; avec NFS monté, la stratégie inférée devient **Recreate**, de sorte que l'ancien pod s'arrête avant que le nouveau ne démarre (un court intervalle). ~5 minutes. Les pièces jointes se trouvent dans le bucket `uploads` et ne sont pas affectées.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /mnt/nfs        nfs-data-volume
# /usr/app/data   uploads            (the default GCS Fuse mount; it is there with NFS off too)
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /mnt/nfs             # an NFS filesystem (server:/share/<SERVICE>)
kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'   # Recreate

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /mnt/nfs/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /mnt/nfs/marker.txt        # lab13-marker
```

Importez ensuite un fichier dans un champ **Attachment** de NocoDB, redémarrez à nouveau le pod et rouvrez l'enregistrement : la pièce jointe se télécharge toujours et correspond au même fichier. Cela fonctionne que NFS soit activé ou désactivé, car le fichier est dans le bucket. `gcloud storage ls -r "gs://gcs-$SERVICE-uploads/" | head` indique où NocoDB l'a placé. Le montage NFS, la stratégie Recreate et le marqueur sont vérifiés sur `App_GKE` (Groupe 13) ; l'étape des pièces jointes a été testée sur NocoDB le 25 décembre 2026 (redémarrage et second apply, fichier identique).

#### Pour aller plus loin {#explore-further-11}

- Comparez les deux adresses : `kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'`. Avec `enable_redis = true` et sans `redis_host` (Lab 15), elles sont identiques : la VM NFS est le serveur Redis de NocoDB, et désactiver NFS supprimerait l'hôte de cache.
- Passez à deux réplicas (Lab 4) : les deux pods voient les mêmes pièces jointes, car ils montent le même bucket `uploads` (non testé).

#### Points de vigilance {#watch-out-for-11}

- NocoDB n'écrit pas sur le partage. Le `nfs_mount_path = "/mnt/nfs"` par défaut fournit à NocoDB un partage sain et vide qu'il n'utilise jamais.
- Avec `nfs_mount_path = "/usr/app/data"`, le montage du bucket `uploads` cède la place et les pièces jointes se trouvent alors sur le partage NFS. Les fichiers déjà présents dans le bucket ne sont pas copiés sur le partage. *Vérifié dans un plan, pas sur un site en cours d'exécution.*
- Les liens vers les pièces jointes sont temporaires (signés). Un lien enregistré cesse de fonctionner ; rouvrez l'enregistrement.
- NFS ne dispose pas du verrouillage nécessaire aux stockages de type SQLite. Les métadonnées de NocoDB se trouvent ici dans PostgreSQL (`NC_DB`) et ses pièces jointes sont dans le bucket `uploads`, de sorte que NocoDB ne place rien sur le partage.
- La description de `enable_nfs` indique "Cloud Filestore" ; le partage se trouve sur la VM NFS `Services_GCP`.
- `job_active_deadline_seconds` apparaît dans la version socle de ce lab mais n'est **pas transmis au socle** par ce module.

#### Rétablir {#revert-11}

```hcl
enable_nfs     = false
nfs_mount_path = "/mnt/nfs"
```

La stratégie revient à RollingUpdate. Les fichiers sur le partage (`/share/<SERVICE>`) persistent jusqu'à ce que le déploiement soit supprimé. Les pièces jointes se trouvent dans le bucket `uploads` et ne sont pas affectées.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur d'application non-root et le chiffrer à l'aide d'une clé gérée par le client (CMEK).

**Vous allez :** créer un bucket `assets` avec versionnage · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage du bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | voir `variables.tf` | **Non** | Configurations des buckets Cloud Storage. Exemple : [&#123; name_suffix = "uploads", location = "US", storage_class = "STANDARD", force_destroy = true }]. |
| `gcs_volumes` | `[]` | **Non** | Volumes GCS Fuse. Monte des buckets GCS via CSI. |
| `manage_storage_kms_iam` | `false` | **No** | Lorsque cette valeur est à true, crée un trousseau de clés KMS CMEK et accorde au compte de service GCS le rôle de chiffreur/déchiffreur Cloud KMS. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, crée une clé KMS Artifact Registry et active le chiffrement au repos des images de conteneurs. |
| `max_images_to_retain` | `7` | Yes | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry. Définir à 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Yes | Lorsque cette valeur est à true, supprime automatiquement les images de conteneur sans tag d'Artifact Registry.  REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de Services_GCP, soit 30. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées d'Artifact Registry. Définissez sur 0 pour désactiver. (par ex., 30) REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : la définition de 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },            # keep the default entry, or its bucket is deleted
  { name_suffix = "assets", versioning_enabled = true },   # -> gs://gcs-<SERVICE>-assets
]
gcs_volumes = [{
  name       = "assets"                # matches name_suffix, so bucket_name is derived
  mount_path = "/srv/gcs"
  readonly   = false
  # NocoDB runs as root in this image, so the default mount options are enough
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne gèrent pas la mise à jour en toute sécurité). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le montage supplémentaire (le sidecar Fuse est déjà présent pour le montage `uploads` par défaut). ~8 minutes.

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

*Vérifié sur `App_GKE`, Groupe 14 ; non retesté sur NocoDB.* Sur NocoDB, l'écriture réussit sans les options `uid`/`gid` car l'image wrapper exécute NocoDB en tant qu'`root` (`USER root` dans son Dockerfile) ; *code uniquement*.

#### Pour aller plus loin {#explore-further-12}

- Le bucket `uploads` créé par la configuration de NocoDB est monté par défaut sur `/usr/app/data`, de sorte que les pièces jointes sont stockées dans Cloud Storage sans aucun réglage ici (Lab 13). Il est également transmis à l'application en tant que `GCS_BUCKET_NAME` / `GCS_BASE_URL`, que NocoDB ne lit pas. Les entrées que vous placez dans `gcs_volumes` sont ajoutées à ce point de montage ; seule une entrée avec `mount_path = "/usr/app/data"` le remplace (vérifié dans un plan, pas sur un site en cours d'exécution). Avec `create_cloud_storage = false`, le module ne crée aucun bucket mais monte tout de même `gcs-$SERVICE-uploads` : créez d'abord un bucket portant ce nom, sinon le pod ne démarrera pas (d'après le code, non testé). GCS Fuse ne gère pas le verrouillage de fichiers, ce qui convient pour des pièces jointes sous forme de fichiers complets. *Survie des pièces jointes testée le 25 décembre 2026 ; le reste provient uniquement du code.*
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` **ne** résiste **pas** aux mises à jour et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **ainsi que son contenu**. La liste par défaut comporte une entrée (`data`) ; conservez-la lorsque vous ajoutez la vôtre, comme lors du retour arrière de l'étape 1. Les buckets `uploads` et `backups` proviennent d'ailleurs et ne sont pas affectés.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé possède sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage du PVC (vérification au moment du plan).

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = [{ name_suffix = "data" }]   # the default; DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé demeure (inutilisée) dans le projet.

---


---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** activer le cache Redis de NocoDB et comprendre exactement ce que le module injecte, avec et sans mot de passe Redis.

**Vous allez :** activer Redis sur la VM NFS partagée et voir `NC_REDIS_URL` apparaître · lire le log de démarrage de NocoDB · voir ce que change un mot de passe.
**Durée :** 15–20 min · **Coût :** nul · **Prérequis / configuration externe :** `enable_nfs = true` (Lab 13) ou votre propre hôte Redis — l'hôte Redis par défaut **est** le serveur NFS.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | Oui | Active Redis comme backend de cache pour NocoDB. Lorsqu'il est vrai (true), configurez redis_host et redis_port. |
| `redis_host` | `""` | Yes | Nom d'hôte ou adresse IP du serveur Redis. Requis lorsque enable_redis est défini sur true. (ex. '10.0.0.5') |
| `redis_port` | `"6379"` | Oui | Port TCP sur lequel le serveur Redis est à l'écoute (par ex. '6379'). |
| `redis_auth` | `""` | Yes | Mot de passe d'authentification du serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Définir une valeur MODIFIE également ce que le socle injecte : tant qu'il est vide, le socle injecte REDIS_URL (redis://host:port) ; dès qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et CESSE d'injecter REDIS_URL, de sorte que le mot de passe n'est jamais placé dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

NocoDB utilise Redis comme cache optionnel via `NC_REDIS_URL`. La configuration de NocoDB construit
cette URL elle-même : `redis://<host>:<port>`, où `<host>` est `redis_host` ou, lorsqu'il est vide, le
paramètre fictif `$(NFS_SERVER_IP)`, que le script de démarrage remplace par l'adresse du serveur NFS.
Le socle injecte séparément `REDIS_HOST`, `REDIS_PORT` et `REDIS_URL`, que NocoDB ne
lit pas. Lorsque `redis_auth` est défini, `NC_REDIS_URL` intègre le mot de passe et est par conséquent délivré en tant que
secret Secret Manager (`secret-<tenant><hash>-nocodb-redis-url`) plutôt qu'en tant que variable en clair.

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_nfs   = true           # provides the Redis host (Lab 13); skip if you set redis_host
enable_redis = true
redis_port   = "6379"
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Le pod bascule avec les nouvelles variables. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{"\n"}{end}' | grep -E "REDIS|NFS_SERVER"
# NC_REDIS_URL  redis://$(NFS_SERVER_IP):6379   (placeholder, resolved at start)
# REDIS_HOST    <nfs-ip>      NFS_SERVER_IP <nfs-ip>
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'cat /proc/1/environ | tr "\0" "\n" | grep ^NC_REDIS_URL='
# NC_REDIS_URL=redis://<nfs-ip>:6379
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/v1/health"     # 200
```

*Code uniquement sur NocoDB.* L'injection Redis du socle et le NFS en tant que Redis par défaut sont
vérifiés sur `App_GKE` (Groupe 15) ; la règle NetworkPolicy
pour Redis sur `Odoo_GKE` (Groupe 15).

#### Pour aller plus loin {#explore-further-13}

- Définissez `redis_auth = "lab-redis-password"` (le serveur Redis partagé de la VM NFS n'a pas de mot de passe, donc
  la connexion au cache de NocoDB échouera par la suite — ne testez ceci que contre votre propre Redis avec
  `redis_host`). `NC_REDIS_URL` passe d'une valeur en clair à un `secretKeyRef`, et le socle
  cesse de composer `REDIS_URL`.
- Pointez `redis_host` vers l'IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`).

#### Points de vigilance {#watch-out-for-13}

- **Le script de démarrage journalise l'URL Redis.** Lorsque `redis_host` est vide, le script de démarrage affiche
  `Expanded NC_REDIS_URL: …` après avoir substitué l'adresse NFS. Lorsque `redis_auth` est défini, cette ligne
  contient le **mot de passe** en clair dans les logs du conteneur. Définissez explicitement `redis_host` lorsque
  vous utilisez un mot de passe. *Lecture du code.*
- `enable_redis = true` avec `enable_nfs = false` et sans `redis_host` entraîne l'échec du plan : l'hôte
  Redis par défaut **est** le serveur NFS. Définissez l'un ou l'autre.
- Un seul serveur Redis dessert tout le locataire ; d'autres applications sur la même VM NFS partagent son espace de clés.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
redis_auth   = ""
enable_nfs   = false          # only if you turned it on for this lab
```

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** étendre la base de données PostgreSQL de NocoDB avec des extensions, exposer sa connexion sous des noms de variables d'environnement supplémentaires et faire pivoter son mot de passe sans casser NocoDB.

**Vous allez :** installer `pg_trgm` et `unaccent` ; ajouter des alias `LAB_DB_*` ; activer la rotation automatique et exécuter une rotation de bout en bout.
**Durée :** 40 min · **Coût :** faible (un job Cloud Run et un déclencheur Eventarc pour la rotation) · **Prérequis :** `NC_EMAIL` / `NC_PASSWORD` de la tâche 2.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES"` | **Non** | Moteur de base de données. NocoDB prend en charge PostgreSQL et MySQL. (par ex., 'POSTGRES_15', 'MYSQL_8_0', 'NONE') |
| `application_database_name` | `"nocodb"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL. (par ex., 'nocodb', 'nocodb_db') REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles déduisent le nom réel de la base de données du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservé pour compatibilité et INERTE : le modifier ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"nocodb"` | Oui | Nom d'utilisateur de la base de données créé pour l'application. (par ex., 'nocodb', 'nocodb_svc') REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles déduisent l'utilisateur réel du NOM DE SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé pour compatibilité et INERTE : le modifier ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **No** | Longueur en caractères du mot de passe de l'utilisateur de base de données généré aléatoirement. Plage valide : 16 à 64 caractères (par ex. 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, de sorte qu'aucun retour arrière n'est possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_postgres_extensions` | `false` | Oui | Active l'installation des extensions PostgreSQL listées dans postgres_extensions. S'applique uniquement aux types de bases de données PostgreSQL. |
| `postgres_extensions` | `[]` | Yes | Liste des extensions PostgreSQL à installer dans la base de données de l'application (par ex. ['uuid-ossp', 'pg_trgm']). |
| `enable_mysql_plugins` | `false` | Oui | Active l'installation des plugins MySQL listés dans mysql_plugins. S'applique uniquement aux types de bases de données MySQL. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application. |
| `enable_auto_password_rotation` | `false` | Oui | Active la rotation automatique du mot de passe de l'utilisateur de la base de données via un CronJob Kubernetes et un déclencheur Eventarc. |
| `rotation_propagation_delay_sec` | `90` | Yes | Temps en secondes à attendre après l'écriture d'un nouveau mot de passe de base de données dans Secret Manager avant de redémarrer les pods GKE (par ex. 90). |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le mot de passe de la base de données. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |

NocoDB n'a besoin d'aucune extension ; ce lab en installe deux courantes pour illustrer le mécanisme. Les alias
utilisent volontairement des noms neutres `LAB_DB_*` : le script de démarrage préfère `NC_DB_HOST`, `NC_DB_USER`,
`NC_DB_PASSWORD` et `NC_DB_NAME` aux valeurs `DB_*` de la plateforme, ne pointez donc jamais un alias vers
ces noms.

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
database_type                  = "POSTGRES"
enable_postgres_extensions     = true
postgres_extensions            = ["pg_trgm", "unaccent"]   # for demonstration; NocoDB does not need them
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
db_host_env_var_name           = "LAB_DB_HOST"
db_port_env_var_name           = "LAB_DB_PORT"
db_user_env_var_name           = "LAB_DB_USER"
db_password_env_var_name       = "LAB_DB_PASSWORD"
db_name_env_var_name           = "LAB_DB_NAME"
```

#### Étape 2 — Appliquer {#step-2--apply-14}

Crée le job d'extensions, le job de rotation `<service>-pw-rotator`, le déclencheur Eventarc
`<service>-pw-rot-trigger`, et déploie NocoDB avec les variables d'environnement d'alias. 8 à 15 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
# Aliases equal the standard variables
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "$DB_HOST=$LAB_DB_HOST $DB_NAME=$LAB_DB_NAME $DB_USER=$LAB_DB_USER"'
# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
kubectl get jobs -n "$NS" | grep -i ext                     # the extensions job, COMPLETIONS 1/1
```

L'image NocoDB n'a pas de `psql`. Pour voir les extensions, attachez un client PostgreSQL temporaire au
pod en cours d'exécution — il partage le réseau du pod, donc `127.0.0.1:5432` est le sidecar proxy :

```bash
POD=$(kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].metadata.name}')
kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'echo "user=$DB_USER db=$DB_NAME"'
kubectl debug -n "$NS" "$POD" -it --image=postgres:15-alpine -- sh
# inside: psql -h 127.0.0.1 -U <user> -d <db> -tAc "select extname from pg_extension order by 1"
#         password: gcloud secrets versions access latest --secret="$DB_SECRET" (DB_SECRET is set below)
```

*Code réservé au conteneur de débogage.*

Exécutez maintenant une rotation complète :

```bash
DB_SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)" \
  | grep -v -e master-password -e github -e rotation -e jwt -e redis | head -1)
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version, the old one DISABLED

# The Kubernetes Secret follows within ~2 minutes; compare fingerprints, not values
sleep 150
for s in $(kubectl get secret -n "$NS" -o name); do
  kubectl get "$s" -n "$NS" -o jsonpath='{.data.DB_PASSWORD}' 2>/dev/null | base64 -d | sha256sum | sed "s|-|$s|"; done | grep -v e3b0c442
gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT" | sha256sum

# Restart NocoDB so it reads the new password, then check it reconnects
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
curl -s -o /dev/null -w "%{http_code}\n" -H "Content-Type: application/json" \
  -d "{\"email\":\"${NC_EMAIL}\",\"password\":\"${NC_PASSWORD}\"}" "${URL}/api/v1/auth/user/signin"   # 200
```

Le script de démarrage de NocoDB reconstitue `NC_DB` à partir de `DB_PASSWORD` à chaque démarrage (en l'encodant en URL). Ainsi,
après le redémarrage, NocoDB se connecte avec le mot de passe pivoté. *Vérifié sur `Odoo_GKE`, Groupe 16 ; non re-exécuté sur NocoDB.* Le chemin de rotation a été
corrigé lors de ce test, puis validé par une vraie rotation et un redémarrage ; l'étape du script de démarrage de NocoDB est du *code uniquement*.

#### Pour aller plus loin {#explore-further-14}

- Testez `postgres_extensions = ["not_a_real_ext"]` et consultez le journal du job d'extensions pour voir l'échec
  clairement rapporté.

#### Points de vigilance {#watch-out-for-14}

- **Redémarrer après une rotation.** Le pod en cours conserve le mot de passe avec lequel il a démarré ; dès que l'ancien
  mot de passe est désactivé, les nouvelles connexions à la base de données issues de ce pod peuvent échouer jusqu'à son redémarrage.
- **Ne modifiez pas `database_password_length` sur un déploiement en cours d'exécution.** Cela écrit un nouveau mot de passe dans
  Secret Manager tandis que la base de données conserve l'ancien, et l'ancienne version du secret est détruite —
  les connexions à la base de données échouent tant que le job `db-init` n'est pas réexécuté. La rotation (ci-dessus) est la méthode prise en charge
  pour modifier le mot de passe.
- `application_database_name` / `application_database_user` ne changent rien ; la base de données et l'utilisateur
  portent systématiquement le nom du service (`printenv DB_NAME` indique le nom réel).
- `database_type = "NONE"` nécessiterait également `enable_cloudsql_volume = false` (une règle applicable lors du plan),
  et le script de démarrage de NocoDB génère toujours une connexion PostgreSQL — laissez-le `POSTGRES`.
- La description de `database_type` indique que NocoDB prend en charge MySQL. Le script de démarrage ne génère qu'une
  URL `pg://`, donc un moteur MySQL ne fonctionnerait pas avec ce module.

#### Rétablir {#revert-14}

`enable_postgres_extensions = false`, `postgres_extensions = []` (les extensions installées restent dans la
base — sans incidence), `enable_auto_password_rotation = false` (le job et le déclencheur sont supprimés ;
le mot de passe actuel reste valide), et réinitialisez les cinq `db_*_env_var_name` à `""`.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** Programmer l'export de la base de données, effectuer une sauvegarde à la demande et savoir en restaurer une.

**Ce que vous allez faire :** modifier la planification et la rétention du CronJob de sauvegarde · lancer un export immédiat et retrouver le fichier dans le bucket de sauvegarde · comprendre ce qu'implique une restauration.
**Temps :** 25 min · **Coût :** faible (stockage dans le bucket de sauvegarde) · **Prérequis / configuration externe :** aucun. Une restauration (étape 4) nécessite un second déploiement.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Fréquence cron des sauvegardes (par ex. '0 2 * * *' pour tous les jours à 2 h du matin) |
| `backup_retention_days` | `7` | Yes | Nombre de jours pendant lesquels conserver les fichiers de sauvegarde dans le bucket de sauvegarde GCS. (par ex., 7, 30) |
| `enable_backup_import` | `false` | **Non** | Exécute le job d'import `<SERVICE>-db-import`, en restaurant `backup_file` dans une base de données **vide**. L'opération est refusée si la base de données contient déjà des tables. Nécessite une base de données et un `backup_file` (vérifications au moment de la planification). |
| `backup_source` | `"gcs"` | Yes | Laisser sur `gcs` : sur GKE, l'importation lit exclusivement le bucket des sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_file` | `"backup.sql"` | Yes | Nom de fichier de la sauvegarde à importer. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde (par ex. 'sql', 'tar', 'gz', 'auto'). |

Tout ce que NocoDB conserve et qui a de l'importance — utilisateurs, bases, tables, lignes, vues, jetons d'API — se trouve dans sa
base de données PostgreSQL. Les pièces jointes sont des fichiers dans le bucket `uploads` (Lab 13) ; le job de sauvegarde les copie
dans le dossier `files/` du bucket de sauvegardes. NocoDB ne prépare aucun `backup.sql` d'exemple.

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mise à jour**. La planification du CronJob et le paramètre de rétention du job de sauvegarde sont mis à jour sur place. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"    # a new backup-<time>.tar.gz
```

*Vérifié sur `Odoo_GKE`, Groupe 17 ; non re-exécuté sur NocoDB.*

#### Étape 4 — Une restauration, si vous en avez besoin {#step-4--a-restore-if-you-need-one}

Une sauvegarde ne peut être restaurée que dans une base de données **vide** ; sur un site qui contient déjà des données, l'importation s'arrête et ne modifie rien. Restaurez donc dans un nouveau déploiement et conservez l'ancien jusqu'à ce que vous ayez vérifié le résultat.

1. Recherchez le fichier de sauvegarde le plus récent : `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Créez un deuxième déploiement avec **un autre `application_name`**, le `application_version` de l'ancien
   site et `deploy_application = false`. Cela crée la base de données vide et le bucket de sauvegardes, mais ne
   lance pas NocoDB.
3. Copiez le fichier d'un bucket à l'autre. `<NEW_SERVICE>` est le nom de service du nouveau
   déploiement :

   ```bash
   gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"
   gcloud storage rsync -r "gs://gcs-$SERVICE-backups/files" "gs://gcs-<NEW_SERVICE>-backups/files"   # the files from the buckets; leave this out if there is no folder files/
   ```

4. Mettez à jour le nouveau déploiement. Le job `<NEW_SERVICE>-db-import` restaure la sauvegarde avant le démarrage de NocoDB :

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Connectez-vous avec un compte de l' **ancien** site, ouvrez une base, ainsi qu'un enregistrement doté d'une pièce jointe. Les mots de passe de l'ancien site s'appliquent, de même que celui de l'administrateur ; le mot de passe du secret du nouveau site ne s'applique pas.
6. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour. Les données restaurées sont conservées.

*Ces étapes sont lues à partir du code ; la restauration n'a pas été exécutée sur NocoDB.*

#### Pour aller plus loin {#explore-further-15}

- Téléchargez l'export (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) et listez son contenu (`tar tzf <file>`) : `database.sql`. Les tables de métadonnées de NocoDB (`nc_*`) ainsi que vos propres tables y figurent toutes.
- Essayez `enable_backup_import = true` avec `backup_file = ""` : le plan échoue.

#### Points de vigilance {#watch-out-for-15}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour.
- `backup_file` est un nom de fichier, et non une URI `gs://`.
- Supprimez votre Job manuel ensuite : `kubectl delete job lab-export-now -n "$NS"`.
- L'archive ne contient **pas** les pièces jointes : elles se trouvent dans `files/uploads/` du bucket de sauvegardes, sous la forme d'une copie unique que chaque sauvegarde met à jour. Les sources de données externes de NocoDB ne figurent dans aucune sauvegarde.

#### Rétablir {#revert-15}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** Exécuter vos propres scripts SQL, dans un ordre garanti, sur la base de données de l'application pendant le déploiement.

**Vous allez :** préparer deux scripts dont l'ordre importe · les exécuter en tant qu'utilisateur de l'application · lire les logs du Job prouvant l'ordre.
**Temps :** 20 min · **Coût :** négligeable · **Prérequis / configuration externe :** un bucket GCS que vous créez (Étape 1). Le module accorde au compte de service de la charge de travail un accès en lecture à celui-ci.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Exécute des scripts SQL personnalisés depuis un bucket GCS sur la base de données de l'application après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL. Requis lorsque enable_custom_sql_scripts est défini sur true. |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe de chemin au sein du bucket GCS à partir duquel les scripts SQL sont exécutés. Requis lorsque enable_custom_sql_scripts est à true. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécute les scripts SQL personnalisés en tant qu'utilisateur racine de la base de données. Utilisé uniquement lorsque enable_custom_sql_scripts est à true. |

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

**Mise à jour** (avertissement sur `enable_custom_sql_scripts`). Une attribution IAM sur le bucket et le Job de scripts sont créés. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-16}

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

*Vérifié sur `Odoo_GKE`, Groupe 18 ; non re-exécuté sur NocoDB.* Les scripts s'exécutent en tant qu'utilisateur de l'application sur la base de données de NocoDB ; ne créez pas et ne modifiez pas les tables `nc_*` propres à NocoDB de cette manière.

#### Pour aller plus loin {#explore-further-16}

- Ajoutez `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) et modifiez n'importe quel script pour que le Job soit recréé ; le compteur augmente à chaque exécution car `02` n'est pas idempotent — concevez de vrais scripts pour qu'ils puissent être réexécutés sans risque.
- `custom_sql_scripts_use_root = true` et un script `CREATE EXTENSION IF NOT EXISTS pg_trgm;` montrent quand root est nécessaire.

#### Points de vigilance {#watch-out-for-16}

- Les scripts s'exécutent dans l'ordre des **noms de fichiers** ; préfixez-les avec `01-`, `02-`...
- Les scripts doivent exister avant la mise à jour ; un préfixe manquant fait en sorte que le Job ne trouve rien.

#### Rétablir {#revert-16}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le bucket préparé (la Tâche 6 le liste également) : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Comprendre l'équilibreur de charge global Gateway API par lequel NocoDB est publié par défaut — son certificat `nip.io`, sa sonde de santé et son IP statique — et le déplacer vers votre propre domaine.

**Vous allez :** relire la passerelle (Gateway) déjà créée par le socle · voir sa sonde de santé refléter la sonde de vivacité de NocoDB · ajouter votre propre domaine · comprendre l'impact du renommage de l'IP statique.
**Durée :** 40 min (l'émission du certificat représente la majeure partie) · **Coût :** un équilibreur de charge d'application externe global et une IP statique globale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Balises réseau appliquées aux nœuds et aux pods GKE. La balise 'nfsserver' est requise pour la connectivité NFS lorsque enable_nfs est à true. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine lui-même les balises de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Provisionne une ressource Ingress Kubernetes pour acheminer le trafic en utilisant les noms d'hôtes spécifiés dans application_domains. |
| `application_domains` | `[]` | **Non** | Noms de domaine personnalisés à associer à l'Ingress de l'application. Utilisé uniquement lorsque enable_custom_domain est à true (par ex. ['nocodb.example.com']). |
| `reserve_static_ip` | `true` | Oui | Provisionne une adresse IP externe statique globale pour l'équilibreur de charge. Recommandé pour les déploiements de production. |
| `static_ip_name` | `""` | **Non** | Nom de l'adresse IP statique. Laissez vide pour une génération automatique. |

#### Étape 1 — Configurer {#step-1--configure-17}

La configuration de base a déjà activé la Gateway (`enable_custom_domain = true`, `application_domains = []`, `reserve_static_ip = true`), commencez donc directement par l'étape 3 pour la relire. Pour ajouter votre propre domaine :

```hcl
enable_custom_domain = true
application_domains  = ["nocodb.example.com"]   # your domain
reserve_static_ip    = true
```

#### Étape 2 — Appliquer {#step-2--apply-17}

**Mise à jour**. Un certificat Certificate Manager pour votre domaine est ajouté à la mappe de certificats de la Gateway ; l'IP de la Gateway ne change pas. Après l'apply, créez un enregistrement `A` pour le domaine pointant vers l'IP de la Gateway (`$GW_IP`) et visitez le nouvel hôte une fois que le DNS s'est propagé. La Gateway de base se compose d'une IP globale `$SERVICE-gateway-ip`, d'une Gateway `$PREFIX-gateway`, d'un HTTPRoute `$PREFIX-route`, d'un `HealthCheckPolicy`, d'un `GCPBackendPolicy` et d'objets Certificate Manager `$SERVICE-cert-nipio` / `$SERVICE-cert-map`.

`NC_PUBLIC_URL` (l'adresse que NocoDB utilise dans les liens de vue partagée et les e-mails d'invitation) suit `GKE_SERVICE_URL`, l'URL de service unique de la plateforme. Vérifiez quel hôte elle désigne après l'ajout d'un domaine (étape 3) avant d'envoyer des liens.

#### Étape 3 — Vérifier {#step-3--verify-17}

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE for the nip.io name; PROVISIONING -> ACTIVE for yours

# The Gateway health check mirrors health_check_config
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/v1/health

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/v1/health"   # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'cat /proc/1/environ | tr "\0" "\n" | grep -E "^(GKE_SERVICE_URL|NC_PUBLIC_URL)="' 
```

Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et le certificat prend généralement 10 à 60 minutes. Ne diagnostiquez pas le module pendant cette fenêtre. *Les retours HTTP 200 via la Gateway et `NC_PUBLIC_URL` = `GKE_SERVICE_URL` ont été enregistrés dans le socle de référence 2026-09-10 ; les domaines personnalisés et le renommage d'IP statique sont vérifiés sur `App_GKE` (Groupe 19) et le certificat géré sur `Odoo_GKE` (Groupe 19) ; non re-exécuté sur NocoDB.*

#### Pour aller plus loin {#explore-further-17}

- **Confirmer l'absence de seconde porte d'entrée.** `kubectl get svc "$SERVICE" -n "$NS"` affiche désormais `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé comme `ClusterIP`, de sorte que rien n'atteint les pods contournant IAP ou Cloud Armor. L'ancienne IP L4 est libérée lorsque vous activez la Gateway, et une nouvelle lui est attribuée si vous la désactivez à nouveau. `NodePort` n'est pas converti et ses ports de nœud ne sont pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- **Désactiver la Gateway** (`enable_custom_domain = false`) : la Gateway, le certificat et l'IP globale sont supprimés, une `$SERVICE-lb-ip` régionale est réservée et le Service devient un `LoadBalancer` L4 en **HTTP simple** — les connexions à NocoDB et les jetons d'API transiteraient alors sur l'internet en clair, et `NC_PUBLIC_URL` change pour la nouvelle adresse. Réactivez-la ensuite. *Code uniquement sur NocoDB.*
- **Renommage d'IP statique (non sûr pour les mises à jour) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat. Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Définissez `network_tags = ["lab-tag", "nfsserver"]` et vérifiez que rien ne change (`kubectl get nodes -o wide` ne montre aucun nouveau tag). La description du champ indique que le tag `nfsserver` est *requis* pour NFS ; le socle n'applique jamais ces tags, il ne l'est donc pas.

#### Points de vigilance {#watch-out-for-17}

- Activer ou désactiver la Gateway modifie l'adresse publique : activée, l'IP du LB régional est libérée ; désactivée, une nouvelle IP régionale est réservée. Mettez à jour les enregistrements DNS et les favoris en conséquence.
- Utilisez la forme **avec tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points résout également l'adresse mais n'a pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-17}

```hcl
enable_custom_domain = true
application_domains  = []          # back to the nip.io host
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

Si vous avez renommé l'IP statique, le fait de revenir en arrière ré-adresse à nouveau la Gateway (nouvelle IP, nouvel hôte `nip.io`, nouveau certificat) — relisez `HOST` et `URL` (Tâche 1, étape 4). Supprimez tout enregistrement DNS que vous avez créé.

---


---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la Gateway · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée réussir.
**Durée :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est obsolète) ; la Gateway active (elle l'est dans la référence) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les gardes au moment du plan de l'étape 2 se déclenchent sans celle-ci.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google. Lorsqu'il est activé, fournissez iap_oauth_client_id et iap_oauth_client_secret. |
| `iap_authorized_users` | `[]` | Yes | Liste d'autorisation des utilisateurs IAP. Accorde l'accès aux utilisateurs via IAP. (par ex., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Liste d'autorisation des groupes IAP. Accorde l'accès aux groupes via IAP. (par ex., ['group:devs@example.com']) |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth 2.0 pour l'IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_oauth_client_secret` | `""` | Yes | Secret client OAuth 2.0 pour IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_support_email` | `""` | Yes | Adresse e-mail du support affichée sur l'écran de consentement OAuth. Requis lorsque enable_iap est défini sur true. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → OAuth consent screen** (APIs et services → Écran de consentement OAuth) : configurez-le (type *Internal* (Interne) si votre projet se trouve dans une organisation, sinon *External* (Externe)), avec votre e-mail de support.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID** (APIs et services → Identifiants → Créer des identifiants → ID client OAuth), type **Web application** (Application Web). Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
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

Testez d'abord **sans** l'ID/le secret client : le plan échoue avec le message *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* (Lorsque enable_iap est vrai, iap_oauth_client_id et iap_oauth_client_secret doivent tous deux être fournis. Sans identifiants, l'IAP est désactivée silencieusement et l'application est exposée sans authentification.) — ainsi que la vérification associée pour une identité autorisée. Renseignez-les ensuite et cliquez sur **Update** (Mettre à jour). Comptez environ 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous atteignez la page de connexion propre à NocoDB — IAP est une seconde barrière, pas un remplacement pour les comptes NocoDB. Un utilisateur ne figurant pas sur la liste voit une page d'accès refusé d'IAP. *IAP validé sur NocoDB lors de la rotation de base du 10-09-2026 ; les contrôles au moment de la planification sont vérifiés sur `App_GKE` (Groupe 20) et la redirection 302 vers la connexion Google sur `Odoo_GKE` (Groupe 20).*

#### Pour aller plus loin {#explore-further-18}

- **IAP protège également l'API et les vues partagées de NocoDB.** Les scripts utilisant un jeton d'API, les liens publics de vues partagées et de formulaires, ainsi que les webhooks vers NocoDB ne peuvent pas présenter d'identité Google, ils cessent donc de fonctionner. IAP convient à un NocoDB strictement interne. *Code uniquement.*
- Essayez `enable_cdn = true` avec l'IAP activée : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."* (Cloud CDN et IAP ne peuvent pas être activés ensemble.)

#### Points de vigilance {#watch-out-for-18}

- L'IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est activée, un service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de seconde adresse (voir le lab 19 *Pour aller plus loin*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière l'IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il donne donc également accès aux autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée lors du plan plutôt que de bloquer tout le monde.

#### Rétablir {#revert-18}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/v1/health"` renvoie à nouveau 200. Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

---


---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément ce que fait `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor sur la Gateway déjà présente dans le socle · trouver la politique associée au service backend de la Gateway · voir les sondes d'attaque SQLi/XSS passer de 200 à 403 · activer le CDN hors bande.
**Temps :** 35 min (propagation des règles ~5–10 min) · **Coût :** une politique Cloud Armor (frais mensuels + par règle) et l'équilibreur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Associe une règle de sécurité Cloud Armor au backend de l'Ingress GKE. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR admin. IP autorisées pour l'accès privilégié. (ex. : ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune politique n'est associée. |
| `enable_cdn` | `false` | Yes (Oui) | Active Cloud CDN sur le backend de l'Ingress GKE. S'applique uniquement lorsque enable_custom_domain est défini sur true. |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Update** (avertissement : `enable_cloud_armor` ne supporte pas les mises à jour). La politique est créée et attachée au backend de la Gateway ; la Gateway et son adresse ne changent pas. ~10 minutes.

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

Activez le CDN vous-même (le module ne peut pas le faire), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

*Vérifié sur `Odoo_GKE`, Groupe 21 ; non réexécuté sur NocoDB.* — XSS/SQLi 403 après ~7 min. Cloud Armor validé sur NocoDB lors de la rotation de base du 10-09-2026. Les règles OWASP inspectent les corps de requêtes et les chaînes de requête, et l'API de NocoDB véhicule des données utilisateur et des expressions de filtre dans les deux : la valeur d'une cellule ou un filtre `where` qui ressemble à du SQL peut être refusé avec une erreur 403. Si les enregistrements ou les filtres commencent à échouer, lisez le journal des requêtes de l'équilibreur de charge pour identifier la règle qui s'est déclenchée.

#### Pour aller plus loin {#explore-further-19}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/v1/health"; done | sort | uniq -c`) — dès que la règle basée sur le débit se déclenche, les réponses basculent sur `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles WAF.

#### Points de vigilance {#watch-out-for-19}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre du module est toujours associée.
- Armor ne protège que la Gateway. Une IP L4 externe restante sur le Service (section *Pour aller plus loin* du Lab 19) n'est pas protégée.
- La mise en cache CDN en amont de l'API de NocoDB peut servir la réponse d'un utilisateur à un autre si une réponse est cacheable ; laissez le CDN désactivé à moins d'avoir vérifié les en-têtes de cache.
- Un paramètre CDN ajouté hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors de la réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-19}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La politique est dissociée et supprimée. La Gateway reste, car `enable_custom_domain` est toujours `true`.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Temps :** 15 min · **Coût :** volume de Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Applique les périmètres VPC Service Controls autour des API GCP utilisées par ce module. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC. Découvertes automatiquement si le champ est vide. (par ex., ['10.0.0.0/16']) |
| `vpc_sc_dry_run` | `true` | Oui | Lorsque cette option est activée (true), les violations VPC-SC sont consignées dans les logs mais ne sont pas bloquées — recommandé pour un déploiement initial. |
| `organization_id` | `""` | Oui | ID de l'organisation GCP pour la règle Access Context Manager de VPC-SC. Découvert automatiquement à partir du projet si le champ est vide. |
| `enable_audit_logging` | `false` | **No** | Active Cloud Audit Logs de manière détaillée pour tous les services GCP pris en charge dans le projet. |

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

kubectl rollout restart "$WL" -n "$NS"   # a new pod reads its secrets, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

*Vérifié sur `App_GKE`, Groupe 22 ; non réexécuté sur NocoDB.* La journalisation d'audit a été validée sur NocoDB lors de la rotation de base du 10-09-2026.

#### Pour aller plus loin {#explore-further-20}

- Dans **IAM et administration → Journaux d'audit**, consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violations avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-20}

- Les configurations d'audit sont **à l'échelle du projet** : elles affectent la journalisation (et le coût) pour chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux en mode simulation (dry-run) peut bloquer simultanément les récupérations d'images, le proxy Cloud SQL et les lectures Secret Manager.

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

2. **Mettez à l'échelle (scale)** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, de sorte que la mise à l'échelle est une modification de configuration, pas un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le nouvel apply suivant). Le HPA ne réduit jamais la mise à l'échelle en dessous de 1 réplica, donc `min_instance_count = 0` ne met pas l'application en veille ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettez à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; l'image du wrapper est reconstruite avec Cloud Build et les pods sont remplacés (RollingUpdate par défaut ; Recreate tant que NFS est monté). NocoDB migre ses tables au démarrage — exportez la base de données au préalable (Lab 17).

4. **Redémarrez les pods** pour prendre en compte les secrets renouvelés ou une image repoussée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # db-init, db-export, your own jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Relancez le job de configuration de la base de données** (par exemple après une modification de `database_password_length`, Lab 16) : supprimez le Job `db-init` terminé et cliquez sur **Update** sans effectuer de modifications. Terraform détecte l'absence du Job et le recrée ; `create-db-and-user.sh` est idempotent.

   ```bash
   kubectl get jobs -n "$NS" | grep db-init
   kubectl delete job "$SERVICE-db-init" -n "$NS"      # use the name shown above
   ```

   *Code uniquement.*

7. **Gérez les utilisateurs de NocoDB.** Les comptes résident dans la base de données de NocoDB, et non dans Secret Manager. Le super administrateur invite et supprime les utilisateurs sous **Team & Settings**. Si vous perdez le mot de passe du super administrateur et qu'aucun SMTP n'est configuré pour la réinitialisation du mot de passe, la seule issue est la base de données (restaurer une sauvegarde antérieure dans un nouveau déploiement, Lab 17).

8. **Inspectez la base de données** — l'instance partagée utilise une IP privée, vérifiez-la donc du côté de la plateforme plutôt que de vous y connecter depuis votre poste de travail :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep "$APP"
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # start script ("Found NocoDB entry point: …"), then NocoDB's log
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="nocodb"` pour l'application seule, ou `severity>=ERROR` pour les échecs.

2. **Surveillance** — avec `support_users` défini (Lab 2), ouvrez **Monitoring → Dashboards → NocoDB - GKE Dashboard**, et consultez **Alerting → Policies** (utilisation du CPU et de la mémoire, ainsi que votre alerte du Lab 10) et **Uptime checks** (Lab 10). La page **Kubernetes Engine → Workloads** affiche le CPU, la mémoire et le nombre de redémarrages par pod.

3. **Vue de l'équilibreur de charge** — une fois la Gateway active (labs 19 à 21), **Network services → Load balancing** affiche le taux de requête, la latence et l'état des serveurs backend, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance observés lorsque le socle App_GKE a été testé groupe par groupe sur un projet en direct, et ceux propres à NocoDB.

- **L'apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son état en empruntant l'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Les versions précédentes considéraient cela comme « pas de cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan** avec le message *"Cluster '…' was discovered … but its status could not be read"* (Le cluster '…' a été découvert… mais son état n'a pas pu être lu) et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'autorisation d'emprunt d'identité ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` est un **arrêt par la sonde** (probe kill), et non un manque de mémoire (out-of-memory, qui signale `OOMKilled`). Vérifiez que le chemin de la sonde renvoie un 200 littéral au niveau du pod (tâche 2, étape 3).
- **NocoDB échoue au démarrage avec `ENOENT … /usr/app/data/noco.db` :** NocoDB n'a trouvé aucun `NC_DB` et a basculé sur SQLite. Le script de démarrage construit `NC_DB` à partir de `DB_*` ; vérifiez que `DB_HOST`, `DB_USER`, `DB_NAME` et `DB_PASSWORD` sont présents dans le pod et que l'image a été construite à partir du Dockerfile du module (`container_image_source = "custom"`).
- **NocoDB ne peut pas joindre la base de données / la connexion échoue :** confirmez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que le Job `db-init` a réussi et que `$PREFIX-secrets` existe. Si la segmentation réseau est activée (Lab 6), vérifiez la règle Cloud SQL de la NetworkPolicy. Après une rotation de mot de passe, redémarrez les pods (Lab 16).
- **`Cannot locate NocoDB entry point` :** l'image en amont a déplacé son fichier de démarrage. Le script de démarrage essaie plusieurs chemins connus, puis recherche et affiche la structure des répertoires ; épinglez `application_version` à un tag qui fonctionnait et signalez le nouveau chemin.
- **Des pièces jointes manquent après un redémarrage :** les fichiers téléversés avant que le montage `uploads` n'existe se trouvaient dans l'ancien pod et sont perdus (Lab 13). Les fichiers téléversés depuis se trouvent dans le bucket. Si seul un lien enregistré ne fonctionne plus, il a expiré : les liens sont signés et temporaires, veuillez donc réouvrir l'enregistrement.
- **Les liens de vues partagées ou les invitations pointent vers le mauvais hôte :** vérifiez `NC_PUBLIC_URL` dans `/proc/1/environ` (Tâche 2, étape 3).
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` renvoie `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de s'exécuter silencieusement en arrière-plan.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (lab 8 ; augmentez le quota ou utilisez des suffixes binaires pour la mémoire), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota de processeur du projet — réduisez la taille des autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La Gateway renvoie 503 / 404 / pas de TLS :** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du pod — la vérification de santé de la Gateway nécessite un `200` littéral, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'est pas instructif ; fiez-vous à la réponse HTTP passant par l'équilibreur de charge.
- **Un paramètre a été "applied" mais rien n'a changé :** consultez la section *Attention à* (Watch out for) du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (création uniquement), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (sans effet sur un module socle), et les clés d'objet mal orthographiées (ignorées silencieusement).
- **La mise à jour du StatefulSet échoue avec l'erreur "Missing Resource Identity After Update" :** un bug du fournisseur. Relancez **Update** sans modification ; lors des tests, la deuxième exécution a fonctionné dans les deux cas.
- **La construction ou la mise en miroir de l'image a échoué :** consultez **Cloud Build → History** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / d'autorisation provenant de l'application :** le pod s'exécute en tant que compte de service (SA) Kubernetes lié via Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce SA `secretAccessor` (le module le fait pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de **Trash** (Corbeille) (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (à partir de la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé : la charge de travail Kubernetes
et l'espace de noms, la base de données et l'utilisateur de NocoDB (avec chaque base et chaque ligne), les secrets Secret Manager,
les buckets GCS, les jobs Kubernetes, la passerelle et les IP statiques, la règle Cloud Armor, les objets de surveillance
et le répertoire du déploiement sur le partage NFS si le lab 13 était activé. Les ressources possédées par **Services_GCP**
(le VPC, le cluster GKE, le Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne sont
pas supprimées ici.

**Ce que laissent les labs de fonctionnalités — supprimez-les vous-même :**

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées/inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 18 | Votre bucket SQL étagé | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les chez votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** (APIs et services > Identifiants) |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lors de la suppression de la Gateway |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; politique de projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une adresse IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son répartiteur de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

---

### Notes spécifiques à NocoDB pour les tâches 3 à 6 {#nocodb-specific-notes-for-tasks-36}

- **La base de données est le déploiement.** Les utilisateurs, bases, tables, lignes, vues et jetons API résident dans
  la base de données PostgreSQL de NocoDB ; exportez-la avant les mises à niveau (lab 17). Les pièces jointes sont des fichiers situés dans le
  bucket `uploads` (lab 13) ; le job de sauvegarde les copie dans `files/uploads/` du bucket de sauvegardes.
- **Premier administrateur.** Connectez-vous en tant que `admin@example.com` avec le mot de passe lu par
  `gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"`.
  NocoDB crée le compte à son démarrage, avant que le site ne soit public. Un site qui a
  déjà des utilisateurs n'est pas modifié : sur un site existant, vérifiez la liste des utilisateurs à la recherche de comptes que vous ne
  connaissez pas.
- **Le mot de passe généré ne permet pas de se connecter :** c'est le *premier* mot de passe. Le déploiement
  ne modifie jamais un compte existant, et le secret ne suit pas un mot de passe que vous choisissez dans
  NocoDB.
- **Chemin de santé.** `/api/v1/health` répond 200 sans connexion ; utilisez-le pour les sondes, la vérification de santé
  de la passerelle et les tests de disponibilité (uptime checks).
- **Le secret JWT signe les sessions.** Remplacer `secret-<tenant><hash>-nocodb-jwt-secret` déconnecte tous
  les utilisateurs ; ne le touchez pas.
- **Suppression.** La suppression du déploiement supprime la base de données de NocoDB et les buckets
  (`force_destroy`). Exportez d'abord si vous souhaitez conserver quoi que ce soit.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objet et les fonctionnalités du module. Utilisé pour la documentation et l'affichage dans l'interface. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe pour ce module. Affiché dans l'interface utilisateur de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | `110` | **No** | Nombre de crédits de la plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Applique une vérification du solde des crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Compte de service du créateur (Creator SA). Attributions IAM. (ex. : 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `network_name` | `""` | Oui | Nom du réseau VPC à utiliser. Laissez vide pour une découverte automatique. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `gke_cluster_selection_mode` | `"primary"` | Yes | Sélection du cluster. Stratégie de choix du cluster cible. Non référencé — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pods` | `""` | Yes | Nombre maximal de pods autorisés dans l'espace de noms. Non référencé. |
| `quota_max_services` | `""` | Yes | Nombre maximal de Services Kubernetes autorisés dans l'espace de noms. Non référencé. |
| `quota_max_pvcs` | `""` | Yes | Nombre maximal de PersistentVolumeClaims autorisés dans l'espace de noms. Non référencé. |
| `sql_instance_name` | `""` | **No** | Nom d'une instance Cloud SQL existante à utiliser. Non référencé. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Nom de base pour l'instance Cloud SQL intégrée (inline). Non référencé. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | Plage CIDR pour le sous-réseau GKE intégré. Non référencé. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Mode d'application pour la politique Binary Authorization. Non référencé. |
| `explicit_secret_values` | `{}` | Yes | Valeurs sensibles brutes à injecter directement dans les Secrets Kubernetes, en contournant les lectures de sources de données Secret Manager. Non référencé. |
| `scripts_dir` | `""` | Yes | Chemin d'accès au répertoire contenant les scripts d'initialisation et utilitaires. Non référencé. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend la fin du job de configuration de la base de données (db-create) avant d'avorter, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de rester suspendu jusqu'à l'expiration du délai d'attente global du build. Définissez-le au moins sur la durée d'exécution propre du job augmentée d'une marge. |
| `prereq_subnet_cidr_override` | `""` | **No** (Non) | Remplacement du sous-réseau VPC intégré. Intégré (inline) uniquement. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reprend la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc sa modification n'a aucun effet ici. Valeur par défaut : une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré (inline). Intégré (inline) uniquement. |
| `job_active_deadline_seconds` | `3600` | Yes | Budget de temps réel pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non à partir du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, de sorte que le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le socle (Foundation) ; main.tf ne le transmet pas, donc la valeur par défaut propre à App_GKE s'applique - le même schéma inerte que job_execution_wait_timeout. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Acheminez les alertes de surveillance vers des personnes et apposez des libellés d'attribution des coûts sur chaque ressource, puis consultez le tableau de bord et les alertes qui s'affichent |
| Lab 3 — Identité de l'application | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms de ressources, et comprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime & Scaling | Ajustez la taille et la mise à l'échelle de NocoDB avec le HPA, comparez VPA et HPA, et découvrez quels paramètres de runtime ne prennent effet qu'à la création |
| Lab 5 — Variables d'environnement et secrets | Injectez une configuration en clair et des secrets Secret Manager dans le pod, et observez les valeurs ayant l'apparence d'identifiants être automatiquement déplacées vers un Secret Kubernetes |
| Lab 6 — GKE Backend & Cluster | Isolez l'espace de noms NocoDB à l'aide d'une NetworkPolicy et ajustez les délais d'arrêt et de déploiement, tout en vérifiant que NocoDB accède toujours à Cloud SQL et que le chemin de la Gateway fonctionne |
| Lab 7 — StatefulSet / PVC | Convertissez la charge de travail en un StatefulSet avec un disque persistant par pod et **prouvez** la persistance avec un enchaînement écriture-redémarrage-lecture |
| Lab 8 — Quota de ressources | Plafonnez la consommation de l'espace de noms avec une ResourceQuota dimensionnée pour que les rolling updates continuent de fonctionner |
| Lab 9 — Fiabilité | Maintenez l'application disponible pendant les mises à niveau des nœuds avec un PodDisruptionBudget et répartissez les réplicas entre les zones |
| Lab 10 — Observabilité | Ajustez les sondes de démarrage, de vivacité et de disponibilité (readiness) (qui pilotent également la sonde de santé de la Gateway), et ajoutez un test de disponibilité et une alerte personnalisée |
| Lab 11 — Automatisation des charges de travail | Exécutez des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application atteint via une URL injectée |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la politique ; parcourez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Découvrez le montage du bucket `uploads` par défaut qui conserve les pièces jointes, prouvez qu'une pièce jointe survit à un redémarrage, montez le partage NFS partagé et comprenez pourquoi NFS fournit également Redis |
| Lab 14 — Cloud Storage | Provisionnez un bucket, montez-le dans le pod avec GCS Fuse, écrivez-y en tant qu'utilisateur applicatif non root et chiffrez-le avec une clé CMEK |
| Lab 15 — Redis Cache | Turn on NocoDB's Redis cache and see how a Redis password changes what is injected |
| Lab 16 — Backend de base de données | Ajouter des extensions PostgreSQL, exposer la connexion sous des noms de variables d'environnement supplémentaires et faire pivoter le mot de passe de la base de données sans interrompre NocoDB |
| Lab 17 — Backup & Maintenance | Programmer le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et voir ce qu'une restauration nécessite |
| Lab 18 — Scripts SQL personnalisés | Exécutez vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données de l'application |
| Lab 19 — Accès et réseau | Lire le répartiteur de charge Gateway API par lequel NocoDB est publié par défaut, son certificat `nip.io` et sa sonde de santé, et ajouter votre propre domaine |
| Lab 20 — Proxy conscient de l'identité (IAP) | Exiger une connexion Google devant NocoDB avec IAP |
| Lab 21 — Cloud Armor et CDN | Attachez un WAF Cloud Armor qui bloque les injections SQL/XSS et limite le débit, et observez ce que `enable_cdn` fait et ne fait pas |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activez la journalisation d'audit du projet ; parcourez un périmètre de contrôles de service VPC en mode simulation (dry-run) |
