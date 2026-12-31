---
title: "Memos on GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Memos sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Memos_GKE.md @ ce7fdd13 sha256:f080b53e5e8d -->

# Memos on GKE Autopilot — Guide de lab {#memos-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Memos_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 et 2) environ 40 à 60 minutes, dont la majeure partie passée à attendre le premier déploiement et le certificat `nip.io` ; chaque lab thématique 10 à 40 minutes ; l'ensemble des labs de bout en bout environ 8 à 9 heures.

Memos est un service de prise de notes open source, auto-hébergé et natif Markdown — un unique binaire Go doté d'une interface web. Le module **Memos on GKE Autopilot** l'exécute sous forme de Deployment Kubernetes sur le cluster GKE Autopilot partagé, en écoute sur le port 5230, avec un sidecar Cloud SQL Auth Proxy relié à Cloud SQL for PostgreSQL et un équilibreur de charge Gateway API protégé par un certificat géré par Google `nip.io` en façade. Il s'agit d'un mince wrapper : les éléments spécifiques à Memos proviennent de la configuration applicative partagée de Memos — une image personnalisée construite à partir de `ghcr.io/usememos/memos` (le tag provient de `application_version` ; `latest` est associé à la version épinglée `0.28.0`) qui ajoute un point d'entrée (entrypoint) assemblant l'unique chaîne de connexion `MEMOS_DSN` de Memos à partir des variables `DB_*` de la plateforme (en encodant le mot de passe dans l'URL ; sur GKE, l'hôte est le proxy sur `127.0.0.1`, d'où `sslmode=disable`) avant de déléguer au point d'entrée propre de l'image ; ainsi que les jobs `db-init` et `create-admin` qui créent le rôle de base de données et la base, puis le premier administrateur. Memos crée son propre schéma au démarrage. Le seul secret spécifique à Memos est le **premier mot de passe généré de l'utilisateur `admin`**, afin qu'aucun visiteur ne puisse s'approprier le site. Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_GKE.

Memos conserve ses notes dans PostgreSQL, mais **les pièces jointes importées sont des fichiers** situés sous `/var/opt/memos`, et non des lignes dans la base de données. Le module y monte par conséquent le partage NFS partagé (`enable_nfs = true`, `nfs_mount_path = "/var/opt/memos"`) et, le NFS étant monté, le socle met à jour le Deployment avec la stratégie `Recreate`. Aucun bucket applicatif n'est créé et Redis est désactivé.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités de prise de notes de Memos. C'est de nombreux labs en un : tout le monde déploie et vérifie une base de référence (baseline), puis vous choisissez les labs thématiques qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (tâches 1 et 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris se connecter en tant qu'administrateur et créer une pièce jointe. Tout le monde réalise cette étape.
- **Partie 2 — Labs thématiques.** Un lab par groupe de variables sur le formulaire de déploiement, numérotés par groupe (Lab 4 = Groupe 4). Ce module regroupe certains paramètres différemment des autres modules GKE : l'IAP est le Groupe 5, les variables d'environnement partagent le Groupe 6 avec les paramètres du cluster, le calendrier de sauvegarde se trouve dans le Groupe 7 et les scripts SQL personnalisés dans le Groupe 9. Il n'y a pas de Groupes 18 ni 20. Après la base de référence, les labs sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes de configuration, d'apply, de vérification, d'exploration et de retour arrière.
- **Partie 3 — Exploiter, observer, dépanner et supprimer (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été conçu à partir de tests du code du socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *Vérification* précise sur quoi elle s'appuie :

- *Vérifié sur* un autre module : l'étape y a été exécutée et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous saurez faire) | Durée | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Memos avec les valeurs par défaut, y accéder en HTTPS, vous connecter en tant qu'administrateur, créer une pièce jointe et identifier chaque ressource créée | 40–60 min | Référence | Aucune |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers les équipes et appliquer des libellés d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes générés | 15 min | Non (alerte / tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Épingler `application_version` au lieu de `latest`, définir le nom du tableau de bord et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, comparer VPA et HPA, et comprendre quels paramètres d'exécution ne prennent effet qu'à la création | 30 min | Oui (plus de pods) | Aucune |
| [Lab 5](#lab-5--identity-aware-proxy-group-5) | 5 | Exiger une authentification Google devant Memos grâce à l'IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Injecter des variables d'environnement en clair et secrètes, isoler l'espace de noms Memos avec une NetworkPolicy, et ajuster les délais d'arrêt et de déploiement | 30 min | Non | Aucune (vous créez un secret) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en StatefulSet avec un disque persistant par pod, **prouver** la persistance avec un cycle écriture-redémarrage-lecture, et localiser l'emplacement du calendrier de sauvegarde | 35 min | Oui (un disque de 10 Go par pod) | Aucune |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner la consommation de l'espace de noms avec un ResourceQuota dimensionné pour que les mises à jour progressives continuent de fonctionner | 15 min | Non | Aucune |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Maintenir Memos disponible lors des mises à niveau des nœuds grâce à un PodDisruptionBudget, répartir les réplicas sur plusieurs zones et exécuter vos propres scripts SQL depuis un bucket | 20 min | Oui (un deuxième pod) | Aucune |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes HTTP de Memos sur `/` (qui pilotent également la vérification de santé du Gateway), et ajouter un test de disponibilité et une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucune |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service complémentaire joint par l'application via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucune |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Localiser l'emplacement où Memos stocke les pièces jointes importées et prouver qu'une pièce jointe survit au remplacement d'un pod sur le partage NFS | 20 min | Non | Aucune |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur applicatif non root et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucune |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Découvrir quelles variables Redis le module injecterait (Memos n'en lit aucune) et vérifier que `redis_auth` n'est pas transmis | 15 min | Non | Aucune |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Identifier l'identité de la base de données de Memos, repérer les paramètres de base de données inerts et exécuter une rotation automatique des mots de passe de bout en bout | 40 min | Faible (job de rotation et déclencheur) | Aucune |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifier le CronJob d'export de la base de données, exécuter une sauvegarde à la demande, examiner le contenu d'une sauvegarde et les prérequis d'une restauration | 25 min | Faible (bucket de sauvegarde) | Aucune |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspecter l'équilibreur de charge Gateway API derrière lequel Memos s'exécute déjà, le basculer vers votre propre domaine et contrôler son IP statique | 30 min | Déjà inclus dans la base de référence | Domaine personnel facultatif (enregistrement DNS) |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Associer un WAF Cloud Armor qui bloque les injections SQL, les failles XSS et limite le taux de requêtes, et observer le rôle exact de `enable_cdn` | 35 min | Oui (règle Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit du projet ; étudier un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Memos depuis la plateforme RAD, y accéder en HTTPS, vous y connecter en tant qu'administrateur et localiser toutes les ressources qu'il provisionne.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a bien pris effet en relisant l'objet Kubernetes, le job, le bucket, le secret ou la règle de sécurité déployés.
- Prouver qu'un fichier joint téléversé survit au remplacement d'un pod, et expliquer pourquoi.
- Reconnaître les paramètres que ce module affiche mais n'utilise pas, ainsi que ceux qui ne s'appliquent qu'au moment de la création de la charge de travail.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, le serveur NFS, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable : la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- La **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et
  `gcloud auth application-default login` terminés.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet, afin de pouvoir lire le cluster, Cloud SQL, Secret Manager et Monitoring. `kubectl` requiert au moins le rôle **Développeur Kubernetes Engine**.
- **Vous venez avec votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Toute autre saisie — y compris chaque paramètre des labs de fonctionnalités ci-dessous — se modifie ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="memos"              # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
export LOCATION=$(gcloud container clusters list --project="$PROJECT" --format="value(location)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --region="$LOCATION" --project="$PROJECT"

# Derived names. The module names everything after the SERVICE NAME:
#   service_name = application_name + tenant_id + an 8-character hash
# and, unless you set namespace_name, the namespace has the same name.
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"                       # Deployment / Service / job prefix
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, PDB, NetworkPolicy)
export WL="deploy/$SERVICE"                # becomes sts/$SERVICE in Lab 7
# If the project has several database servers, this takes the first: compare it with
# the site's output database_instance_name.
export INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
export DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
  --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX  SQL=$INSTANCE"
```

`NS`, `SERVICE`, `PREFIX` et `DB_SECRET` sont vides tant que le premier déploiement n'est pas terminé ; réexécutez le bloc après la Tâche 1. La Tâche 1 ajoute `HOST` et `URL` (l'adresse HTTPS publique). Plusieurs labs ci-dessous ont été écrits pour le formulaire générique du socle et font référence à `LB_IP` ; sur ce module, l'équivalent est l'adresse de la Gateway, de sorte que la Tâche 1 définit également `LB_IP` sur cette dernière.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plans) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Mise à jour sécurisée ou non.** Le tableau des paramètres de chaque lab contient une colonne **Update-safe** issue des métadonnées propres au module. Un champ marqué comme sécurisé pour les mises à jour peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce marqueur affiche un avertissement avant toute modification, car celle-ci peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non marqués sont en lecture seule — il s'agit d'une protection de la plateforme pour un déploiement de production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis continuez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel (bring-your-own).
- **La validation au moment du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue au stade du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en montrent délibérément un exemple.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis effectuez un **Revert** (ou conservez les modifications si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause de chaque changement.
- **Vérifier en relisant la ressource déployée.** Chaque étape de vérification (Verify) lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'URL de terminaison (endpoint), ou un test d'écriture, redémarrage et lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres sont passés au vert sans rien modifier (ce cas est signalé dans la section *Watch out for* de chaque lab). Une application réussie au vert ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

Le socle de référence (baseline) correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer ; il est donc traité ici plutôt que dans son propre lab.

Ce que les valeurs par défaut vous apportent : un pod Memos (1 vCPU / 512 Mio) — `min_instance_count = 0` est limité à un seul réplica par le socle, et `max_instance_count = 1` s'y arrête ; un Deployment utilisant la stratégie `Recreate` (déduite car NFS est monté) ; un conteneur secondaire (sidecar) Cloud SQL Auth Proxy permettant à Memos d'atteindre PostgreSQL sur `127.0.0.1` ; le partage NFS monté sur `/var/opt/memos` ; des sondes HTTP de démarrage et de vivacité sur `/` ; une Gateway dotée d'une IP globale réservée, d'un certificat géré par Google et d'un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; une base de données PostgreSQL et un utilisateur nommés d'après le service ; le secret du mot de passe de la base de données dans Secret Manager ; le bucket `gcs-<service>-backups` du socle ; un CronJob nocturne d'exportation de la base de données ; et aucun bucket applicatif. Redis est désactivé.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Memos (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id` et laissez tout le reste à sa valeur par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'a pas, puis compile l'image Memos avec Cloud Build, crée les secrets de mot de passe de base de données et de mot de passe administrateur, l'espace de noms et les Kubernetes Secrets synchronisés depuis Secret Manager, et exécute les jobs ponctuels : le `db-create` du socle, puis le `db-init` et le `create-admin` de Memos (qui demande à Memos de créer son schéma, puis crée l'utilisateur `admin`). Enfin, elle crée le Deployment et la Gateway. Un premier déploiement prend environ **20 à 35 minutes**.

   > Sur un cluster tout neuf, la première application (apply) peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement une seconde application compatible avec Kubernetes ; attendez-vous à deux phases d'application dans les journaux.

3. Lorsque le déploiement indique un succès, réexécutez le bloc de variables d'environnement de la section **Prerequisites** afin que `NS`, `SERVICE`, `PREFIX` et `DB_SECRET` soient renseignés, puis listez le contenu de l'espace de noms et trouvez l'adresse publique :

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "$URL"
   ```

   La Gateway constitue le seul point d'entrée public : lorsqu'elle est activée, le service Memos est créé en tant que `ClusterIP` bien que `service_type` ait pour valeur par défaut `LoadBalancer`, de sorte que rien ne peut contourner IAP (Lab 5) ou Cloud Armor (Lab 21). Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le protocole TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et le certificat `nip.io` met généralement 10 à 60 minutes à devenir `ACTIVE` ; patientez avant de poser un diagnostic.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par ex., 'us-central1'). |
| `project_id` | *(obligatoire)* | **No** | ID du projet GCP où les ressources sont déployées (par ex., 'my-project-123'). |
| `tenant_id` | `"demo"` | **No** | Identifiant de locataire utilisé pour nommer les ressources. Partagé par tous les modules déployés pour le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms séparé. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (par ex., prod, dev, t1) — la limite est imposée par la règle des 30 caractères maximum de GCP pour l'ID de compte de service. |

`region` n'est **pas sécurisé pour les mises à jour** : les ressources régionales du module (adresses statiques, bucket de sauvegarde, jobs exécutés en tant que Cloud Run jobs) sont créées dans cette région. Par conséquent, la modifier sur un déploiement en cours d'exécution entraîne leur recréation plutôt que leur déplacement. Choisissez cette valeur une seule fois, lors du premier déploiement. (La référence du 10/09/2026 n'a pas testé le changement de région.)

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que Memos fonctionne via la passerelle (Gateway) :

   ```bash
   kubectl get pods -n "$NS" -l app="$APP"                   # 2/2 Running (memos + cloud-sql-proxy), 0 restarts
   curl -s -o /dev/null -w "%{http_code} %{size_download}\n" "$URL/"   # expect 200 and a non-zero size
   ```

   `/` est le chemin de la sonde, et le test de santé (health check) de la passerelle attend un code 200 littéral (Lab 10) ; l'enregistrement du 10-09-2026 a mesuré exactement cela, avec le backend `HEALTHY`.

2. Vérifiez ce que le câblage de démarrage a transmis à Memos. `MEMOS_DSN` ne figure pas dans la spécification du pod (pod spec) — le point d'entrée le construit au démarrage et affiche une bannière sans le mot de passe :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" | grep -A4 "Starting Memos"
   # DB host : 127.0.0.1:5432 / DB name : <tenant-prefixed> / DB user : <tenant-prefixed> / Port : 5230
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "$DB_HOST $DB_NAME $DB_USER"'
   ```

   `DB_NAME` et `DB_USER` sont les noms créés par le socle à partir du nom du service, et non `memos`.

3. Vérifiez le chemin de la sonde au niveau du pod, de la même manière que le kubelet l'appelle (l'image est basée sur Alpine, BusyBox `wget` est donc présent) :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- wget -S -O /dev/null http://127.0.0.1:5230/ 2>&1 | grep HTTP/
   # HTTP/1.1 200 OK
   kubectl exec -n "$NS" "$WL" -c "$APP" -- wget -q -O - http://127.0.0.1:5230/healthz; echo
   # Service ready.   (Memos's purpose-built health endpoint; the module probes / instead)
   ```

4. **Connectez-vous en tant qu'administrateur.** Les **Sorties** (Outputs) du déploiement affichent `admin_password_secret`, le nom du secret Secret Manager qui contient le premier mot de passe de l'utilisateur `admin` :

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Ouvrez `$URL` dans un navigateur et connectez-vous en tant que `admin` avec ce mot de passe. Vous pourrez ensuite modifier le mot de passe dans Memos. Les visiteurs peuvent toujours créer des comptes ordinaires : pensez à désactiver l'inscription publique dans les paramètres de Memos si personne d'autre ne doit s'enregistrer.

5. Rédigez une note et joignez un petit fichier à une seconde note — le Lab 13 l'utilise pour prouver que les pièces jointes survivent au remplacement d'un pod. Vérifiez ensuite où le fichier a été enregistré et ce que le socle a créé d'autre :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /var/opt/memos          # an NFS filesystem
   kubectl exec -n "$NS" "$WL" -c "$APP" -- ls -la /var/opt/memos/assets   # your attachment
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"   # gcs-<service>-backups
   kubectl get jobs,cronjobs -n "$NS"
   ```

   L'enregistrement du 10-09-2026 a également révélé que l'API de cette version de Memos utilise Connect-RPC (`/memos.api.v1.<Service>/<Method>`, authentifiée par un jeton d'accès Bearer), et non les chemins REST de la documentation plus ancienne de Memos — une information utile si vous écrivez des scripts s'y connectant.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objective :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à toutes les ressources créées par le module.

**Ce que vous allez faire :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms (namespace), un Deployment et un compartiment (bucket) **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs devant se voir accorder l'accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Oui | Paires clé-valeur de libellés appliquées à toutes les ressources créées par ce module (ex. &#123; environment = "dev", team = "platform" }). |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que des canaux de notification, deux stratégies d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour sur place** sur l'espace de noms, le Deployment, les objets de compte de service et les compartiments (buckets). Rien n'est remplacé. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié le `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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

Attendu : les deux libellés présents sur les trois ressources ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `Memos - GKE Dashboard (…)` (nommé d'après `application_display_name`). Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une seconde adresse et confirmez qu'un second canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/" >/dev/null; done`) pour voir bouger les panneaux de requêtes et de CPU.

#### Points de vigilance {#watch-out-for}

- Les libellés doivent comporter des clés et des valeurs en minuscules (règles des libellés GCP). Un libellé invalide provoque l'échec du apply sur la première ressource GCP qui le rejette.
- `support_users` sert uniquement aux alertes. L'accès à l'application est contrôlé par IAP (Lab 5), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

La rétrogradation (revert) supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance active).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objective :** Modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, et savoir quel champ d'identité ne doit jamais changer.

**Ce que vous allez faire :** définir un nom d'affichage et une description et trouver où ils apparaissent · comprendre pourquoi `application_name` est fixe · voir ce que fait `application_version` sur un build personnalisé.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** `support_users` du Lab 2 permet l'existence du tableau de bord, qui est l'endroit où le nom d'affichage s'affiche.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"memos"` | **Non** | Identifiant interne de l'application (ex. 'memos', 'memos-analytics'). |
| `application_display_name` | `"Memos"` | Oui | Nom lisible par l'homme pour l'application (ex. 'Memos', 'Memos Analytics'). |
| `application_description` | `"Memos note-taking service on GKE"` | Oui | Brève description de l'objectif de l'application (ex. 'Memos on GKE'). |
| `application_version` | `"latest"` | Oui | Tag de version appliqué à l'image conteneur (ex. 'latest', '0.28.0'). |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Lab Memos"                         # shows up in the dashboard title
application_description  = "Memos lab deployment"              # documentation only
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Seul le tableau de bord est mis à jour sur place ; aucune modification de la charge de travail. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié le `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab Memos"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

#### Pour aller plus loin {#explore-further-1}

- **Changement de version (version bump) :** définissez `application_version` sur un tag de version Memos existant en amont (consultez les releases `usememos/memos`). La valeur devient l'argument de build `MEMOS_VERSION`, qui sélectionne l'image de base `ghcr.io/usememos/memos` ; `latest` est mappé sur `0.28.0`. Surveillez **Cloud Build → History** pour observer un nouveau build, puis confirmez le nouveau tag : `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. Les pods utilisent `imagePullPolicy: Always` pour les images personnalisées, de sorte qu'une image reconstruite sous un tag réutilisé est tout de même récupérée (pulled).
- `application_name` n'est **pas** update-safe : le service, l'espace de noms, la base de données et tous les noms dérivés sont construits à partir de celui-ci.

#### Points de vigilance {#watch-out-for-1}

- Un changement de version reconstruit l'image — cela teste Cloud Build autant que le module. Si le build échoue, la charge de travail conserve l'image précédente. Un tag qui n'existe pas en amont fait échouer le build au niveau de `FROM`.
- Memos met à jour son schéma de base de données (migration) au démarrage ; passer à une version **plus ancienne** face à une base de données migrée par une version plus récente n'est pas pris en charge par Memos. Effectuez d'abord un export (Lab 17).
- Le socle utilise la stratégie **Recreate** (NFS est monté), de sorte qu'un déploiement de version entraîne une brève interruption pendant que l'ancien pod s'arrête avant que le nouveau ne démarre.

#### Rétablir {#revert-1}

```hcl
application_display_name = "Memos"
application_description  = "Memos note-taking service on GKE"
application_version      = "latest"     # only if you bumped it; triggers another build
```

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** contrôler le nombre de pods en cours d'exécution et leur taille, choisir entre l'autoscaling horizontal (HPA) et vertical (VPA), et comprendre quels paramètres de runtime ne sont appliqués qu'à la création de la charge de travail.

**Vous allez :** augmenter les limites basse et haute du HPA et observer l'apparition d'un deuxième pod · allonger le délai d'attente (timeout) de l'équilibreur de charge · modifier la taille du pod et le voir remplacé · constater que le plan refuse un VPA avec un minimum supérieur à 1.
**Durée :** 30 min · **Coût :** chaque pod supplémentaire est facturé pour les demandes (requests) de CPU/mémoire qu'il spécifie (Autopilot facture les demandes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si la charge de travail Kubernetes est déployée. Définissez sur false pour provisionner uniquement l'infrastructure de support. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active l'autoscaling vertical des pods (VPA). Recommandé pour les clusters GKE Autopilot afin de réduire les coûts. |
| `container_image_source` | `"custom"` | **Non** | Détermine la source de l'image de conteneur. Utilisez 'custom' (par défaut) pour builder une image wrapper via Cloud Build, ou 'prebuilt' pour déployer directement l'image Memos officielle. |
| `min_instance_count` | `0` | Oui | Nombre minimal de réplicas de pods. Définit le champ minReplicas du HPA. (ex. : 1, 2) |
| `max_instance_count` | `1` | Oui | Nombre maximal autorisé de réplicas de pods. Définit le champ maxReplicas du HPA. (ex. : 10, 20) |
| `container_image` | `""` | Oui | URI de l'image déployée sur GKE. (ex. : 'us-docker.pkg.dev/cloudrun/container/hello') |
| `container_port` | `5230` | Oui | Port TCP sur lequel l'application écoute à l'intérieur du conteneur. Memos utilise 5230 par défaut. |
| `container_resources` | voir `variables.tf` | Oui | Limites CPU/Mémoire pour le conteneur Memos. Exemple : &#123; cpu_limit = "1000m", memory_limit = "512Mi", cpu_request = null, mem_request = null }. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pendant laquelle l'équilibreur de charge attend la réponse d'un pod backend. Plage valide : 0 à 3600. (ex. : 300) |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Utilisez 'http1' pour HTTP/1.1 ou 'h2c' pour HTTP/2. |
| `container_build_config` | voir `variables.tf` | Oui | Configuration du build. Dockerfile/Contexte pour les builds personnalisés. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", dockerfile_content = null, context_path = ".", build_args = &#123;}, artifact_repo_name = null }. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image de conteneur de son registre source vers Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux des registres. |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un conteneur sidecar Cloud SQL Auth Proxy dans le pod GKE pour des connexions sécurisées par socket Unix vers Cloud SQL. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix Cloud SQL Auth Proxy est monté. (ex. : '/cloudsql') |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués à la ressource Service Kubernetes. |
| `workload_type` | `"Deployment"` | **Non** | Type de contrôleur de charge de travail Kubernetes. Utilisez 'Deployment' pour les charges de travail sans état (par défaut pour Memos). |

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

**Mise à jour**. Le HPA est mis à jour sur place et met à l'échelle le Deployment à 2 pods en une ou deux minutes. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods, 2/2 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Attendu : le HPA affiche `2/5` et deux pods s'exécutent. Les colonnes de ressources affichent les tailles que vous avez définies (Autopilot peut arrondir une taille à l'une de celles qu'il autorise) : les pods sont remplacés par la nouvelle taille. *Lu à partir du code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.*

#### Pour aller plus loin {#explore-further-2}

- **Prouvez la protection du plan :** définissez `enable_vertical_pod_autoscaling = true` pendant que `min_instance_count = 2`. La mise à jour échoue lors du plan avec l'erreur *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : cela s'applique, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` affiche **No resources found**.
- **Image préconstruite :** `container_image_source = "prebuilt"` avec un `container_image` vide fait échouer le plan — essayez pour voir le message. Une véritable image préconstruite doit écouter sur `container_port` et répondre au chemin de la sonde, sinon le déploiement ne devient jamais Ready.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` ne s'appliquent qu'à la **création** sur un déploiement en cours d'exécution : apply vert, pas de diff, pas de changement.
- Sur Autopilot, vous payez pour les **demandes (requests)**. Laisser les demandes non définies les rend égales aux limites.
- `max_instance_count` × les connexions à la base de données par pod doit rester inférieur à la limite `max_connections` de Cloud SQL.

#### Module-specific notes {#module-specific-notes}

- `min_instance_count = 0` ne signifie **pas** zéro pod sur GKE : le socle fixe un plancher pour le nombre de réplicas
  et le minimum du HPA à 1 (l'enregistrement du 2026-09-10 l'a vérifié). Pour arrêter de payer pour le pod,
  supprimez le déploiement (Tâche 6).
- `workload_type = "Deployment"` est la valeur par défaut. `"StatefulSet"` est ce vers quoi le Lab 7 bascule pour un
  disque par pod ; ce n'est pas update-safe car le Deployment est supprimé et un StatefulSet
  est créé à la place.
- `container_image_source = "custom"` (par défaut) build l'image Memos avec le point d'entrée
  de ce module, qui est le seul élément transformant les variables `DB_*` de la plateforme en
  variables `MEMOS_DSN` de Memos. `"prebuilt"` déploie `container_image` **sans** ce point d'entrée, de sorte qu'aucune
  chaîne de connexion n'est fournie à Memos pour la base de données créée par le module — conservez `custom`.
- `container_build_config` est **superposé aux** paramètres de build de Memos : tout champ non vide que
  vous définissez remplace la valeur Memos, les `build_args` que vous ajoutez sont fusionnés (le socle ajoute ensuite
  `enabled` en dernier), et `APP_VERSION` ne peut pas être désactivé car la configuration de Memos requiert
  son propre build. La valeur par défaut ne change rien ; un argument de build `MEMOS_VERSION` ici surchargerait
  la version choisie par `application_version`.
- `container_port` doit rester `5230` : le point d'entrée démarre Memos sur le port 5230 (`MEMOS_PORT`) quel que
  soit ce que dit ce champ, donc toute autre valeur oriente les sondes et le Service vers un port où rien n'écoute.
- `enable_cloudsql_volume = true` (par défaut) ajoute le conteneur sidecar proxy, et le point d'entrée
  utilise ensuite un DSN de boucle locale (loopback) avec `sslmode=disable`. Avec `false`, il n'y a pas de sidecar, `DB_HOST` est l'IP
  privée de l'instance, et le point d'entrée bascule vers `sslmode=require` ; ce chemin n'a pas été
  testé sur ce module.

#### Rétablir {#revert-2}

```hcl
min_instance_count = 0
max_instance_count = 1
timeout_seconds    = 300
container_resources = { cpu_limit = "1000m", memory_limit = "512Mi" }   # the module default
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

Le HPA repasse à un seul pod.

---

### Lab 5 — Identity-Aware Proxy (Groupe 5) {#lab-5--identity-aware-proxy-group-5}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant qu'quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la Gateway · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée aboutir.
**Durée :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est obsolète) ; la Gateway active (elle l'est par défaut : `enable_custom_domain = true`) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les vérifications au moment du plan de l'étape 2 se déclenchent sans celle-ci.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Active l'Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google avant que les utilisateurs ne puissent accéder à Memos. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés à accéder via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (ex. : ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés à accéder via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (ex. : ['group:engineering@example.com']) |
| `iap_oauth_client_id` | `""` | Oui | ID de client OAuth 2.0 pour IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_oauth_client_secret` | `""` | Oui | Secret client OAuth 2.0 pour IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_support_email` | `""` | Oui | E-mail de support affiché sur l'écran de consentement IAP. Requis lorsque enable_iap est défini sur true. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs et services → Écran de consentement OAuth** : configurez-le (type *Interne* si votre projet est dans une organisation, sinon *Externe*), avec votre e-mail de support.
2. **APIs et services → Identifiants → Créer des identifiants → ID client OAuth**, type **Application Web**. Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
3. Copiez l'ID client et le secret.

#### Étape 2 — Configurer {#step-2--configure}

```hcl
enable_custom_domain    = true                       # the default: Gateway with HTTPS
enable_cdn              = false                      # IAP and CDN are mutually exclusive
enable_iap              = true
iap_authorized_users    = ["user:<your-email>"]
iap_authorized_groups   = []
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
iap_support_email       = "<your-email>"
```

Essayez d'abord **sans** l'ID client / le secret : le plan échoue avec l'erreur *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* — ainsi que la vérification associée pour une identité autorisée. Renseignez-les ensuite et faites un **Update**. Environ 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous arrivez sur la propre page de connexion de Memos — IAP est un filtre supplémentaire, les comptes Memos s'appliquent toujours. Un utilisateur ne figurant pas sur la liste voit une page d'accès refusé par IAP.

#### Pour aller plus loin {#explore-further-3}

- IAP convient bien à l'inscription ouverte de Memos : lorsqu'il est activé, seules les personnes figurant sur la liste d'autorisation peuvent atteindre la page d'inscription et créer un compte ordinaire.
- Essayez `enable_cdn = true` avec IAP activé : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."*

#### Points de vigilance {#watch-out-for-3}

- IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est activée, un service `LoadBalancer` est créé sous le nom `ClusterIP`, il n'y a donc pas de deuxième adresse (voir Lab 19 *Explore further*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il ouvre donc également d'autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisation vide est refusée au moment du plan plutôt que de bloquer tout le monde.

#### Rétablir {#revert-3}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` vers `https://$HOST/` renvoie à nouveau le code 200. Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

---

### Lab 6 — Backend GKE et cluster (Groupe 6) {#lab-6--gke-backend--cluster-group-6}

> **Objectif :** injecter des variables d'environnement en clair et secrètes dans le pod Memos, isoler l'espace de noms Memos avec une NetworkPolicy et ajuster les délais d'arrêt et de déploiement, tout en maintenant le fonctionnement du chemin de la Gateway.

**Vous allez :** ajouter une variable en clair et un secret Secret Manager et observer une valeur d'apparence confidentielle se déplacer dans un Secret Kubernetes ; activer la segmentation réseau et prouver que Memos accède toujours à Cloud SQL et que le chemin de la Gateway fonctionne toujours ; ajuster la période de grâce et le délai d'attente du déploiement.
**Durée :** 30 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (vous créez un secret). Multi-Cluster Services nécessite un fleet enregistré et le service mesh nécessite Cloud Service Mesh — tous deux facultatifs et non utilisés ici.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans le pod au moment de l'exécution. À utiliser pour la configuration non sensible de Memos (ex. : &#123; DISABLE_TELEMETRY = "1" }). |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation des secrets gérés par Secret Manager. Spécifiée sous forme de durée en secondes avec un suffixe 's'. Définissez sur null pour désactiver les notifications de rotation. (ex. : '2592000s' pour 30 jours) |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création d'un secret avant de continuer. Plage valide : 0–300. (ex. : 30) |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE Autopilot cible. Laissez vide pour découvrir automatiquement un cluster géré par Services_GCP. |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes dans lequel la charge de travail Memos est déployée. Laissez vide pour générer automatiquement à partir de application_name et tenant_id. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site avec ses disques. Pour le déplacer, effectuez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de Service Kubernetes. (ex. : 'ClusterIP', 'NodePort', 'LoadBalancer') |
| `session_affinity` | `"None"` | Oui | Affinité de session du Service Kubernetes. Utilisez 'None' pour le sans état (stateless) ou 'ClientIP' pour épingler les requêtes au même pod. |
| `enable_multi_cluster_service` | `false` | Oui | Enregistre le service auprès de GKE Multi Cluster Services pour le routage inter-cluster. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **Non** | Injecte des proxys sidecar Anthos Service Mesh (Istio) dans le pod. |
| `termination_grace_period_seconds` | `30` | Oui | Secondes pendant lesquelles Kubernetes attend que le pod se termine avant de le supprimer de force. (ex. : 30) |
| `deployment_timeout` | `1800` | Oui | Secondes maximales à attendre pour que le déploiement GKE atteigne un état sain avant de signaler un échec. (ex. : 600) |
| `network_tags` | `[]` | Oui | Tags réseau GCE appliqués aux nœuds GKE du cluster. Utilisés pour les règles de pare-feu. Non affichés dans le formulaire : ce paramètre n'a aucun effet ; le cluster décide des tags de ses machines. |
| `enable_network_segmentation` | `false` | **Non** | Applique les règles de NetworkPolicy Kubernetes pour restreindre le trafic de pod à pod au sein de l'espace de noms. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de démarrer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-3}

Memos lit ses propres paramètres à partir des variables `MEMOS_*`, mais le point d'entrée **définit lui-même `MEMOS_DSN`, `MEMOS_DRIVER`, `MEMOS_MODE` et `MEMOS_PORT`** à chaque démarrage, de sorte que les valeurs que vous fournissez pour ces quatre éléments sont écrasées. Utilisez les variables ci-dessous pour observer les mécanismes d'injection ; elles ne modifient pas le comportement de Memos. Créez d'abord un secret :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
environment_variables = {
  LAB_PLAIN       = "hello"          # stays a plain env var
  LAB_API_TOKEN   = "not-a-secret"   # name ends in TOKEN -> moved into a Kubernetes Secret
}
secret_environment_variables = {
  LAB_FROM_SM = "lab-gke-api-key"     # env name -> Secret Manager secret name
}
protect_sensitive_environment_variables = true   # the default
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 60      # let in-flight requests finish
deployment_timeout               = 2400    # first boots and big images take time
session_affinity                 = "ClientIP"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Crée une NetworkPolicy et met à jour le Secret explicite (explicit-secrets) ; le modèle de pod change (variables d'env, période de grâce), donc Memos redémarre — avec `Recreate`, une courte interruption. 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Environment variables: plain, moved, and synced from Secret Manager
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep LAB_
# LAB_PLAIN      hello
# LAB_API_TOKEN  <PREFIX>-explicit-secrets
# LAB_FROM_SM    <a synced Kubernetes Secret>
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "$LAB_PLAIN ${#LAB_API_TOKEN} ${#LAB_FROM_SM}"'   # hello 12 16

# Network segmentation
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# Memos still reaches the database through the proxy, and the Gateway path still works
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"                                       # 200
kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20                              # new connections accepted
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 60
```

Connectez-vous à Memos et ouvrez une note : cette lecture passe par le proxy vers Cloud SQL. La politique autorise le trafic à l'intérieur de l'espace de noms, depuis les plages de l'équilibreur de charge et des sondes de santé de Google, le DNS, l'IP privée de l'instance Cloud SQL, le serveur NFS et Redis.

#### Pour aller plus loin {#explore-further-4}

- Démarrez un pod jetable dans un autre espace de noms et essayez d'atteindre Memos directement — cela doit expirer (timeout) : `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/`.
- Définissez `protect_sensitive_environment_variables = false` (uniquement pour un projet apporté par vos soins — le champ est masqué dans les projets gérés par RAD) et observez `LAB_API_TOKEN` devenir une valeur en clair dans la spécification du pod.
- Lisez les règles de trafic sortant (egress) et notez que la règle Cloud SQL cible la véritable IP privée de l'instance.

#### Points de vigilance {#watch-out-for-4}

- `gke_cluster_name` et `namespace_name` ne sont pas modifiables en toute sécurité : les modifier relocalise l'application (et recrée la Gateway ainsi que son IP réservée). Si vous les épinglez un jour, épinglez-les aux valeurs dérivées que vous voyez aujourd'hui (`$CLUSTER`, `$NS`).
- `deployment_strategy` **est** transmis au socle, bien que sa description sur le formulaire indique "Non référencé". Laissé vide, il est déduit comme étant `Recreate` car NFS est monté. `"RollingUpdate"` exécute brièvement deux pods Memos sur le même partage NFS et la même base de données lors d'une mise à jour ; ne le remplacez que si vous acceptez ce chevauchement. Vérifiez le résultat avec `kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}'`.
- `network_tags` ne change rien sur les nœuds Autopilot ; NFS n'en dépend pas.
- `secret_rotation_period` programme uniquement des **notifications** de rotation Secret Manager ; `secret_propagation_delay` est un temps d'attente après la création d'un secret. Aucun des deux ne modifie Memos.
- Activer `configure_service_mesh` ou `enable_multi_cluster_service` sans la fonctionnalité de plateforme sous-jacente fait échouer l'apply ou ne fait rien d'utile.

#### Rétablir {#revert-4}

```hcl
environment_variables            = {}
secret_environment_variables     = {}
enable_network_segmentation      = false
termination_grace_period_seconds = 30
deployment_timeout               = 1800
session_affinity                 = "None"
```

Supprimez le secret si vous n'en avez plus besoin : `gcloud secrets delete lab-gke-api-key --project="$PROJECT"`.

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** Attribuer à chaque réplica son propre disque persistant par blocs en basculant la charge de travail vers un StatefulSet, et prouver que les données survivent au remplacement d'un pod.

**Vous allez :** convertir le Deployment en StatefulSet avec un PVC HDD de 10 Gio · ajouter un Service sans tête (headless) · écrire un fichier marqueur, supprimer le pod, puis relire le marqueur depuis le réplica de remplacement.
**Durée :** 35 min · **Coût :** un disque persistant standard de 10 Gio par réplica (conservé jusqu'à sa suppression) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron pour le job de sauvegarde automatisé de la base de données. Laissez vide pour désactiver. (ex. '0 2 * * *' pour tous les jours à 02:00 UTC) |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket GCS de sauvegarde. (ex. 7, 30) |
| `stateful_pvc_enabled` | `null` | **Non** | Active les modèles de PersistentVolumeClaim dans la spécification du StatefulSet. Inutile pour Memos (sans état). |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille de stockage pour chaque PVC provisionné par le StatefulSet. Utilisé uniquement lorsque stateful_pvc_enabled est défini sur true. (ex. '20Gi') |
| `stateful_pvc_mount_path` | `"/var/opt/memos"` | **Non** | Chemin du système de fichiers à l'intérieur de chaque conteneur de pod où le PVC par pod est monté. (ex. '/var/lib/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes utilisée pour provisionner les PVC du StatefulSet. (ex. 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un Service Kubernetes sans tête (headless) aux côtés du StatefulSet. |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre dans lequel les pods sont créés, mis à jour et supprimés dans le StatefulSet. (ex. 'OrderedReady' ou 'Parallel') |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet. 'RollingUpdate' ou 'OnDelete'. |
| `stateful_fs_group` | `0` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Définissez sur 0 pour laisser fsGroup non défini. |

Memos n'en a pas besoin : ses pièces jointes se trouvent déjà sur le partage NFS (Lab 13) et ses notes sont dans PostgreSQL. Le lab monte le disque à un chemin distinct afin de démontrer le mécanisme sans déplacer les données de Memos. `stateful_pvc_mount_path` a pour valeur par défaut `/var/opt/memos` — le même chemin que `nfs_mount_path` — de sorte que l'activation du PVC **sans** modifier l'un d'eux fait échouer le plan avec le message *"A container cannot mount two volumes at one path."* (et la description du champ, "Not needed for Memos (stateless)", minimise le fait que les fichiers de pièces jointes de Memos nécessitent l'un ou l'autre).

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
workload_type                  = "StatefulSet"   # explicit, though stateful_pvc_enabled implies it
stateful_pvc_enabled           = true
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/srv/appdata"  # NOT /var/opt/memos (the NFS path) — one path, one volume
stateful_pvc_storage_class     = "rad-hdd-rwo"      # HDD: keeps SSD_TOTAL_GB quota free
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
stateful_fs_group              = 1000            # any non-zero GID makes the PVC group-writable
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Le formulaire prévient : `workload_type` et `stateful_pvc_enabled` ne peuvent pas être mis à jour en toute sécurité. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une brève interruption. ~10 minutes. Ensuite :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `App_GKE`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 1000
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/appdata /var/opt/memos   # a real block device + the NFS share

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"      # 200, still serving
```

#### Pour aller plus loin {#explore-further-5}

- Essayez `stateful_pvc_mount_path = "/var/opt/memos"` (le chemin NFS) : le plan échoue — *"A container cannot mount two volumes at one path."* Pour placer les pièces jointes de Memos sur un disque par pod au lieu du NFS, vous définiriez d'abord `enable_nfs = false` ; cela ne déplace aucun fichier existant (ils restent sur le partage), et cela n'a pas été exercé sur ce module.
- **Planning de sauvegarde (Group 7) :** `backup_schedule` et `backup_retention_days` se trouvent dans ce groupe sur le formulaire mais appartiennent à l'exportation de la base de données — ils définissent le planning du CronJob `$SERVICE-db-export` et la durée de conservation de ses archives. Le lab 17 les modifie et les vérifie.
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue en même temps que les éléments associés de taille/chemin s'ils sont manquants.
- Augmentez `min_instance_count` à 2 : un second pod `$SERVICE-1` ne démarre qu'après que `-0` est Ready (`OrderedReady`) et obtient son **propre** PVC `data-$SERVICE-1` — le stockage par pod n'est pas un stockage partagé (utilisez le NFS, Lab 13, pour cela).

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` ne s'applique qu'à la création sur un StatefulSet : le modifier ultérieurement apparaît en vert dans le plan mais ne change rien.
- Modifier `stateful_pvc_storage_class` ultérieurement n'affecte que les nouveaux PVC ; les disques existants conservent leur classe sans différence dans le plan.
- La classe par défaut utilise des SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ; un passage à l'échelle à zéro **conserve** les PVC.
- Une mise à jour de StatefulSet échoue parfois avec le message *"Missing Resource Identity After Update"* (un bug du provider). Le changement a généralement bien pris effet : relancez **Apply** à l'identique ; l'opération se termine.

#### Rétablir {#revert-5}

```hcl
workload_type                  = "Deployment"       # back to Deployment
stateful_pvc_enabled           = null
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/var/opt/memos"
stateful_pvc_storage_class     = "standard-rwo"
stateful_headless_service      = null
stateful_pod_management_policy = null
stateful_update_strategy       = null
stateful_fs_group              = 0
```

Le StatefulSet est remplacé par un Deployment (`export WL="deploy/$SERVICE"`). **Les PVC ne sont pas supprimés avec le StatefulSet** — supprimez-les pour cesser de payer : `kubectl delete pvc -n "$NS" -l app="$APP"` (ou `kubectl delete pvc data-$SERVICE-0 -n "$NS"`).

---

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** Plafonner la consommation totale de CPU, de mémoire et le nombre d'objets que l'espace de noms peut utiliser, avec une marge dimensionnée pour que les déploiements normaux passent toujours.

**Vous allez :** créer un ResourceQuota avec une marge de sécurité · lire l'utilisation en direct par rapport à ce quota · constater que le plan rejette une valeur de mémoire sous forme de nombre entier brut.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée un ResourceQuota Kubernetes dans l'espace de noms de l'application. |
| `quota_cpu_requests` | `""` | Oui | Requêtes de CPU totales autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas définir de quota. (ex. '4', '4000m') |
| `quota_cpu_limits` | `""` | Oui | Limites de CPU totales autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas définir de quota. (ex. '8', '8000m') |
| `quota_memory_requests` | `""` | Oui | Requêtes de mémoire totales autorisées sur l'ensemble des pods de l'espace de noms. Doit utiliser des suffixes d'unités binaires (ex. '4Gi', '8192Mi'). |
| `quota_memory_limits` | `""` | Oui | Limites de mémoire totales autorisées sur l'ensemble des pods de l'espace de noms. Doit utiliser des suffixes d'unités binaires (ex. '8Gi', '16384Mi'). |

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
enable_resource_quota = true
quota_cpu_requests    = "4"       # >= 2x what the app + sidecar + jobs request,
quota_cpu_limits      = "8"       # so a surge pod or a Job can still be admitted
quota_memory_requests = "8Gi"     # binary suffix: "8Gi", never "8"
quota_memory_limits   = "16Gi"
```

Ce module n'expose que les quatre champs CPU/mémoire ; les limites de comptage d'objets (pods, services, PVC) ne figurent pas sur son formulaire.

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_GKE`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.cpu, limits.memory
```

Attendu : `Used` montre le ou les pods en cours d'exécution — application plus sidecar proxy — largement en dessous de `Hard`.

#### Pour aller plus loin {#explore-further-6}

- Définissez `quota_memory_requests = "8"` : le plan échoue lors de la validation des variables avant toute modification.
- Serrez le quota juste au-dessus de l'utilisation actuelle (par ex. `quota_cpu_requests` égal à la valeur utilisée) et effectuez une modification de version ou un `kubectl rollout restart "$WL" -n "$NS"`. Memos utilise `Recreate` (NFS), de sorte qu'un redémarrage ne nécessite pas de marge de surcapacité (surge) ; configurez `deployment_strategy = "RollingUpdate"` (Lab 6) pour observer le refus d'un pod de surcapacité (`kubectl get events -n "$NS" | grep -i quota` affiche `exceeded quota`) ; c'est pourquoi le lab dimensionne le quota à environ deux fois l'état stable.

#### Points de vigilance {#watch-out-for-6}

- Le quota comptabilise **chaque** pod de l'espace de noms, y compris les jobs d'initialisation, le CronJob de sauvegarde et les services supplémentaires (Lab 11). Dimensionnez pour le pic, pas pour l'état stable.
- Un quota ajusté exactement à l'ensemble des pods en cours d'exécution bloque les mises à jour progressives (rolling updates).

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** maintenir le service de l'application malgré des perturbations volontaires telles que les mises à niveau des nœuds Autopilot, répartir les réplicas entre les domaines de défaillance et exécuter vos propres scripts SQL sur la base de données Memos.

**Vous allez :** exécuter deux réplicas avec un PDB autorisant exactement une éviction · ajouter des contraintes de répartition par topologie (topology spread constraints) et les observer sur la spécification du pod · découvrir quelles valeurs de PDB bloquent indéfiniment les drains.
**Temps :** 20 min (+20 min pour les scripts SQL) · **Coût :** un second pod · **Prérequis / configuration externe :** aucun pour le PDB ; vous préparez un bucket pour les scripts SQL.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés provenant d'un bucket GCS sur la base de données de l'application après le provisioning. |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL. Requis lorsque enable_custom_sql_scripts est à true. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin au sein du bucket GCS pour les scripts SQL. Requis lorsque enable_custom_sql_scripts est à true. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur de base de données root. |
| `enable_pod_disruption_budget` | `true` | Oui | Crée un objet Kubernetes PodDisruptionBudget (PDB) qui limite le nombre de pods pouvant être indisponibles simultanément lors de perturbations volontaires. |
| `pdb_min_available` | `"1"` | Oui | Nombre ou pourcentage minimal de pods qui doivent rester disponibles lors de perturbations volontaires (par ex., '1', '50%'). |
| `enable_topology_spread` | `false` | Oui | Ajoute des contraintes Kubernetes TopologySpreadConstraints pour répartir uniformément les pods entre les zones de nœuds GKE. |
| `topology_spread_strict` | `false` | Oui | Contrôle le comportement whenUnsatisfiable de la contrainte de répartition par topologie. Quand il est défini sur true, les pods sont rejetés si la contrainte de répartition ne peut pas être satisfaite. |

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
min_instance_count           = 2      # Group 4: two replicas so one can be evicted
max_instance_count           = 5
enable_pod_disruption_budget = true
pdb_min_available            = "1"    # 1 of 2 must stay up -> 1 disruption allowed
enable_topology_spread       = true
topology_spread_strict       = false  # safe with few replicas/zones
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Le PDB est créé (le module l'ignore tant que `max_instance_count` vaut 1), le modèle de pod reçoit les contraintes de répartition (un rollout) et le HPA effectue la mise à l'échelle (scale) à 2. Environ 5 à 10 minutes. Sur un StatefulSet (si vous avez conservé le lab 7), vous risquez de voir l'erreur « Missing Resource Identity » du provider — relancez un **Update**.

Deux pods Memos partagent alors le partage NFS et la base de données. L'exécution de Memos avec plus d'un réplica n'a pas été testée sur ce module, conservez donc le second pod uniquement le temps d'observer le PDB, puis effectuez un retour arrière.

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

#### Pour aller plus loin {#explore-further-7}

- Définissez `pdb_min_available = "50%"` avec `min_instance_count = 1` : `ALLOWED DISRUPTIONS` est `0` — 50 % d'un réplica donne un arrondi supérieur à un, de sorte qu'un seul pod ne peut jamais être évincé volontairement.
- Définissez `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant tous les réplicas bloquerait définitivement les drains de nœuds.
- `topology_spread_strict = true` avec deux réplicas est généralement planifié sans problème sur Autopilot ; avec plus de réplicas que de zones, surveillez les événements `FailedScheduling`.

#### Points de vigilance {#watch-out-for-7}

- Un PDB dont le minimum est égal au nombre de réplicas bloque chaque drain et chaque mise à niveau GKE. Conservez une marge.
- `pdb_min_available = "1"` sur un seul réplica autorise zéro perturbation ; c'est pourquoi le module ignore le PDB lorsque `max_instance_count` vaut 1.

#### Rétablir {#revert-7}

```hcl
min_instance_count     = 0
max_instance_count     = 1
pdb_min_available      = "1"
enable_topology_spread = false
```

#### Part B — Custom SQL scripts {#part-b--custom-sql-scripts}

Les quatre champs `custom_sql_scripts_*` exécutent chaque fichier `.sql` situé sous un préfixe de bucket, triés par
nom, sous forme de job Kubernetes sur la base de données Memos. Préparez deux scripts où `02` échoue s'il
s'exécute avant `01` :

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

**Update** (avertissement sur `enable_custom_sql_scripts`). Une attribution IAM sur le bucket et le job des scripts sont
créés. Environ 5 minutes.

*Vérifié sur `Odoo_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

N'utilisez pas les scripts sur les tables propres à Memos — Memos gère et migre son propre schéma au démarrage. Les scripts
doivent exister avant la mise à jour, s'exécuter par ordre de **nom de fichier** et pouvoir être exécutés plusieurs fois sans risque (le job est
recréé lorsque sa définition change). Effectuez un retour arrière avec `enable_custom_sql_scripts = false` ; la
table `lab_order_check` reste dans la base de données jusqu'à ce que vous la supprimiez, et supprimez le bucket avec
`gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** affiner les sondes qui déterminent quand le pod Memos est démarré, vivant et prêt (ready) — ce qui, sur ce module, pilote également la vérification de santé (health check) de la Gateway — et ajouter une surveillance synthétique et basée sur des métriques.

**Vous allez :** configurer les deltas des sondes et les observer sur le pod en cours d'exécution · créer un test de disponibilité (uptime check) ciblant l'hôte `nip.io` par défaut · ajouter une règle d'alerte personnalisée.
**Temps :** 25 min · **Coût :** faible (exécutions de tests de disponibilité) · **Prérequis / configuration externe :** le composant `support_users` du lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (Liveness Probe). Memos expose /health pour les vérifications de santé. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité (Uptime Check). Exemple : &#123; enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |

Sur ce module, les deux champs de sonde sont **actifs** : le wrapper associe `startup_probe_config` à la
sonde de démarrage et `health_check_config` à la sonde de vivacité, et le socle réplique la
sonde de vivacité dans la sonde de disponibilité (readiness) **ainsi que** dans l'élément `HealthCheckPolicy` de la Gateway. Toutes deux utilisent par défaut
HTTP `/`, auquel Memos répond par un littéral 200 — ce dont la vérification de santé de la Gateway a besoin. Les
exemples dans les descriptions de champs mentionnent `/health` ; Memos ne possède pas un tel chemin (son point de terminaison dédié
est `/healthz`), conservez donc `/`.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
startup_probe_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/"
  initial_delay_seconds = 5
  timeout_seconds       = 4
  period_seconds        = 8
  failure_threshold     = 12      # up to ~100 s for a slow start
}
health_check_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/"          # must return a literal 200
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

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Le modèle de pod change (un rollout), un test de disponibilité et une règle d'alerte sont créés. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: initialDelaySeconds 20, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
# startup:            initialDelaySeconds 5,  timeoutSeconds 4, periodSeconds 8,  failureThreshold 12
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <LB_IP>.nip.io   /   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** (Surveillance → Tests de disponibilité) indique que le test réussit depuis plusieurs régions.

#### Pour aller plus loin {#explore-further-8}

- Remplacez `uptime_check_config.path` par `/healthz` et comparez — sur GKE, il atteint Memos (`Service ready.`), contrairement à Cloud Run où le front-end intercepte `/healthz` ; mais un chemin dédié uniquement aux sondes prouve moins de choses que la vraie page.
- Provoquez intentionnellement une panne de la sonde de vivacité (`path = "/nope"`) : le kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds`, `kubectl get pods` montre l'augmentation des redémarrages, et comme la vérification de santé de la Gateway emprunte le même chemin, le site devient `503`. (Une application monopage peut répondre aux chemins inconnus par sa page d'index ; lisez le résultat de la sonde avec `kubectl describe pod` plutôt que de supposer un 404.) Rétablissez la situation sans tarder.

#### Points de vigilance {#watch-out-for-8}

- Un test de disponibilité n'est créé que lorsque le point de terminaison dispose d'un hôte public stable : un service LoadBalancer avec `reserve_static_ip = true` (testé en tant que `<ip>.nip.io` via HTTP), un domaine personnalisé, ou la Gateway avec `enable_custom_domain = true`. Sur une IP éphémère ou un service ClusterIP, le test est ignoré silencieusement.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- Un chemin de sonde qui renvoie 3xx ou 204 maintient le kubelet satisfait mais fait échouer la vérification de santé de la Gateway (qui requiert un littéral 200) dès que vous arrivez au lab 19.

#### Rétablir {#revert-8}

```hcl
startup_probe_config = { enabled = true, path = "/" }     # the module defaults
health_check_config  = { enabled = true, path = "/" }
uptime_check_config  = { enabled = false, path = "/" }
alert_policies       = []
```

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** exécuter des jobs de configuration ponctuels dans un ordre contrôlé, un CronJob planifié et un service auxiliaire que l'application atteint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'init (en plus des valeurs par défaut `db-init` et `create-admin`) · ajouter un CronJob et l'exécuter à la demande · ajouter un service auxiliaire `nginx` et l'appeler depuis le conteneur de l'application.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Jobs d'init. Jobs Kubernetes à exécuter avant le démarrage de l'application. Memos initialise son schéma automatiquement au démarrage ; cette liste est utilisée pour le job db-init qui pré-crée la base de données et l'utilisateur. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND le job (wait_for_completion), et sa valeur par défaut est ici fausse, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe plutôt qu'après la réussite de ce job — les deux pods s'exécutent alors en même temps. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les jobs d'init s'y achèvent avant que le Service ne soit créé. |
| `cron_jobs` | `[]` | Yes | Tâches de cluster planifiées (par ex., '0 2 * * *'). |
| `additional_services` | `[]` | **No** | Services GKE sidecar ou d'assistance. La suppression d'une entrée dotée d'un persistent_volume entraîne la suppression de ce disque ainsi que de ses données. |

**What the defaults are.** La configuration de Memos fournit deux jobs, et Terraform attend les deux
(`execute_on_apply = true`) : `db-init` (`postgres:15-alpine`, exécutant son `create-db-and-user.sh`)
crée le rôle et la base de données s'ils manquent ; `create-admin` crée ensuite l'utilisateur `admin` si
Memos ne possède pas encore d'utilisateur. Il n'y a pas de job de migration : Memos crée et migre son schéma au démarrage. Les jobs
que vous transmettez dans `initialization_jobs` s'exécutent en parallèle de ceux-ci ; un job portant le même nom remplace
le job intégré.

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
initialization_jobs = [
  {                                   # same name: replaces the built-in job
    name             = "db-init"
    image            = "postgres:15-alpine"
    script_path      = "../Memos_Common/scripts/create-db-and-user.sh"
    secret_env_vars  = { DB_PASSWORD = "DB_PASSWORD", ROOT_PASSWORD = "ROOT_PASSWORD" }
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

Un chemin `script_path` relatif se résout à côté du module socle, c'est pourquoi l'entrée
réaffirmée commence par `../Memos_Common` ; il s'agit du même script que celui utilisé par défaut.

#### Étape 2 — Appliquer {#step-2--apply-8}

**Mise à jour**. Nouveaux jobs, CronJob, Deployment + Service pour `nginx`, et déploiement de l'application (elle reçoit `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. Environ 8 minutes.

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
kubectl exec -n "$NS" "$WL" -c "$APP" -- python3 -c \
  "import os,urllib.request; r=urllib.request.urlopen(os.environ['NGINX_URL']); print(r.status, r.read(60))"
# 200 b'<!DOCTYPE html>...'   (the Memos image ships python3 for its entrypoint)
```

#### Pour aller plus loin {#explore-further-9}

- Supprimez `execute_on_apply = true` de `lab-base` et réexécutez (modifiez son `args` pour que le Job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` fait en sorte que Terraform attende l'**achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → chaîné → profond). Un cinquième niveau ou un cycle provoque l'échec du plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Un job nommé `db-init` ou `create-admin` dans `initialization_jobs` **remplace** le job intégré.
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans modification laisse les jobs terminés tranquilles.
- Les pods auxiliaires sont pris en compte dans un ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []      # back to the Memos default (db-init and create-admin)
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** activer Binary Authorization pour cette application, voir ce qu'il fait et ne fait pas, et comprendre la configuration du pipeline Cloud Build déclenché par GitHub et du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre du cluster ainsi que la politique du projet ; constater que la politique par défaut ne bloque rien ; parcourir les paramètres de CI/CD et de Cloud Deploy.
**Durée :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous possédez un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un jeton d'accès personnel GitHub (PAT) (`repo`, `admin:repo_hook`) ou une installation de l'application Cloud Build GitHub. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Active un déclencheur Cloud Build qui compile et déploie automatiquement l'application lorsque du code est poussé vers le dépôt GitHub configuré. |
| `github_repository_url` | `""` | Yes | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Yes | Jeton d'accès personnel GitHub (PAT) utilisé pour authentifier Cloud Build auprès du dépôt GitHub. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application Cloud Build GitHub. Préféré pour les dépôts au niveau de l'organisation. |
| `cicd_trigger_config` | voir `variables.tf` | Yes | Configuration avancée pour le déclencheur Cloud Build. Utilisé uniquement lorsque enable_cicd_trigger est à true. |
| `enable_cloud_deploy` | `false` | **No** | Bascule le pipeline CI/CD vers un pipeline Google Cloud Deploy géré. Nécessite que enable_cicd_trigger soit à true. |
| `cloud_deploy_stages` | voir `variables.tf` | **No** | Stages Cloud Deploy. Définit le pipeline de promotion. La suppression d'un stage de la liste supprime la base de données et les buckets de ce stage. |
| `enable_binary_authorization` | `false` | **No** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) laisse s'exécuter chaque image. Les images ne sont refusées que lorsque le cluster les vérifie et que la politique du projet exige des attestations. Les deux sont définis dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` est répertorié dans l'annexe mais **ce wrapper ne le transmet pas**, si bien
que la valeur par défaut du socle, `ALWAYS_ALLOW` (chaque image s'exécute), s'applique toujours.

#### Étape 2 — Appliquer {#step-2--apply-9}

**Mise à jour** (le formulaire prévient : non update-safe). Attendez-vous à ce que l'attestateur, la note et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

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

**This blocks nothing by itself.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations **et** que le cluster vérifie les images. Les deux sont définis dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et comptent ensuite pour chaque pod du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un jeton, vous définiriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez un commit et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par stage ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-10}

- Un mode d'évaluation plus strict (`REQUIRE_ATTESTATION`, `ALWAYS_DENY`) ne peut pas être choisi depuis ce module, car `binauthz_evaluation_mode` n'est pas transmis. Durcir manuellement la politique du projet affecte toutes les charges de travail du projet — voir *Watch out for*.

#### Points de vigilance {#watch-out-for-10}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail de chaque espace de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD est refusé au moment du plan — les versions (releases) proviennent uniquement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms par stage.

#### Rétablir {#revert-10}

```hcl
enable_binary_authorization = false
```

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Vérifier que le partage NFS est monté là où Memos écrit ses pièces jointes, et prouver qu'une pièce jointe survit au remplacement d'un pod.

**Ce que vous allez faire :** lire le point de montage depuis le pod en cours d'exécution · importer une pièce jointe, remplacer le pod et la récupérer · voir ce que modifierait le déplacement du point de montage.
**Durée :** 20 min · **Coût :** nul (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `true` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le pod GKE. |
| `nfs_mount_path` | `"/var/opt/memos"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Utilisé uniquement lorsque enable_nfs est vrai. (par ex. '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (par ex. 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). L'ID de déploiement y est ajouté pour garantir l'unicité. (par ex. 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

#### Étape 1 — Configurer {#step-1--configure-10}

Rien à modifier : les valeurs par défaut correspondent à la configuration que ce lab démontre.

```hcl
enable_nfs      = true                 # the default
nfs_mount_path  = "/var/opt/memos"     # Memos's data directory; attachments go to assets/ under it
nfs_volume_name = "nfs-data-volume"
```

Memos écrit les pièces jointes importées sous forme de fichiers dans `/var/opt/memos/assets` ; seule leur ligne de métadonnées va dans PostgreSQL. Avant le correctif du 2026-09-10, rien n'était monté à cet endroit, et une pièce jointe renvoyait un code 200 avant un redémarrage de pod et 404 après — tandis que la note l'affichait toujours, sous forme de pièce jointe cassée.

#### Étape 2 — Appliquer {#step-2--apply-10}

Rien à appliquer pour les valeurs par défaut. Assurez-vous que la tâche 2, étape 5 a bien laissé une pièce jointe en place.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur la version de référence de ce module* (2026-09-10) : la même séquence écriture-remplacement-lecture a été exécutée sur cette variante GKE et la pièce jointe est revenue avec des octets identiques. La mécanique de montage est également vérifiée sur `App_GKE`.

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /var/opt/memos   nfs-data-volume
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /var/opt/memos        # an NFS filesystem (<nfs-ip>:/share/...)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'ls -la /var/opt/memos/assets; md5sum /var/opt/memos/assets/* 2>/dev/null' | tee /tmp/before.txt

# Replace the pod, then read the same files back
kubectl delete pod -n "$NS" -l app="$APP"
kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'md5sum /var/opt/memos/assets/* 2>/dev/null'   # same checksums as before
```

Ouvrez ensuite dans le navigateur la note contenant la pièce jointe et téléchargez-la : elle doit toujours s'ouvrir. Une correspondance de checksum sur le partage ainsi qu'un téléchargement fonctionnel constituent la preuve ; dire que « le montage existe » n'en est pas une.

#### Pour aller plus loin {#explore-further-11}

- **Ne déplacez pas réellement le point de montage.** Le paramètre `nfs_mount_path = "/srv/shared"` vous donnerait un partage sain et vide tandis que les pièces jointes de Memos retournent sur le disque éphémère du pod — exactement le défaut corrigé lors de la passe du 2026-09-10. Si vous testez cela dans un déploiement jetable, importez une pièce jointe, remplacez le pod et observez l'échec du téléchargement, puis faites un retour arrière (rollback).
- `kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'`
  affiche l'IP du serveur NFS et un `REDIS_HOST` vide : Redis est désactivé sur ce module (Lab 15), le partage est donc sollicité uniquement pour les pièces jointes.

#### Points de vigilance {#watch-out-for-11}

- `enable_nfs = false` ne peut pas être modifié sans risque et fait à nouveau écrire les pièces jointes de Memos sur le disque propre du pod ; elles disparaissent à chaque remplacement de pod.
- Le partage est par service (`/share/<service>`) sur la VM NFS de Services_GCP ; il est supprimé lors de la suppression du déploiement, pièces jointes comprises. La sauvegarde (Lab 17) contient les fichiers, mais son compartiment (bucket) est également supprimé avec le déploiement.
- La description de `enable_nfs` le qualifie de « Cloud Filestore » ; le partage provient en réalité de la VM NFS de Services_GCP.

#### Rétablir {#revert-11}

Rien à annuler sauf si vous avez déplacé le point de montage ; le cas échéant, configurez à nouveau `nfs_mount_path = "/var/opt/memos"`
et `nfs_volume_name = "nfs-data-volume"`.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** Provisionner un compartiment (bucket) applicatif, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur applicatif non root et le chiffrer avec une clé gérée par le client.

**Ce que vous allez faire :** créer un compartiment `assets` avec gestion des versions · le monter sur `/srv/gcs` avec des options de montage définissant la propriété · écrire un fichier depuis le pod et le retrouver dans le compartiment · activer CMEK sur les compartiments.
**Durée :** 30 min · **Coût :** faible (stockage en compartiment, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Indique si le module provisionne les compartiments GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **Non** | Configurations des compartiments Cloud Storage. Memos ne nécessite pas de stockage de fichiers ; conservez la valeur par défaut sauf si vous avez besoin de compartiments supplémentaires. |
| `gcs_volumes` | `[]` | **Non** | Volumes GCS Fuse. Monte les compartiments GCS via CSI. |
| `manage_storage_kms_iam` | `false` | **Non** | Si vrai, crée un trousseau de clés (keyring) KMS CMEK et accorde au compte de service GCS le rôle Chiffreur/dechiffreur Cloud KMS. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si vrai, crée une clé KMS Artifact Registry et active le chiffrement au repos des images de conteneurs. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneurs les plus récentes à conserver dans Artifact Registry. Définissez à 0 pour désactiver. (par ex. 7) |
| `delete_untagged_images` | `true` | Oui | Si vrai, supprime automatiquement d'Artifact Registry les images de conteneurs sans étiquette. REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement avec un module socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : configurer 7 jours laisse la politique du dépôt à la valeur de 30 jours définie par Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneurs peuvent être supprimées d'Artifact Registry. Définissez à 0 pour désactiver. (par ex. 30) REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement avec un module socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : configurer 7 jours laisse la politique du dépôt à la valeur de 30 jours définie par Services_GCP. |

#### Étape 1 — Configurer {#step-1--configure-11}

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
  # writable by Memos's non-root user (the image's entrypoint drops to uid 10001)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=10001", "gid=10001", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne peuvent pas être modifiés sans risque). Un compartiment et éventuellement une clé KMS sont créés, et le pod est recréé avec le conteneur secondaire (sidecar) Fuse. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **compartiment** et ne pas seulement réussir dans le conteneur — la dernière commande le prouve. `kubectl exec` s'exécute en tant que root dans cette image, cela prouve donc le chemin d'accès et non les permissions propres de Memos ; ce sont les options `uid`/`gid` qui font du point de montage celui de Memos.

Memos n'utilise pas ce compartiment : ses pièces jointes restent sur NFS (Lab 13). Le montage illustre le mécanisme ; ne le pointez pas vers `/var/opt/memos`.

#### Pour aller plus loin {#explore-further-12}

- Supprimez les options `uid`/`gid`/mode : le montage appartiendra alors à root, et un processus non root (tel que l'UID 10001 de Memos) obtiendra généralement `Permission denied` — le pilote GKE Fuse ne configure pas par défaut un propriétaire inscriptible pour les utilisateurs non root. (Sur un StatefulSet avec `stateful_fs_group` configuré, fsGroup permet à la place une écriture de groupe — c'est ainsi que cela fonctionnait lors des tests sur le module de référence.)
- Importez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache stat (60 s).
- Notez que le compartiment de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` n'est **pas** modifiable sans risque et `force_destroy` a pour valeur par défaut `true` : supprimer une entrée supprime le compartiment **avec son contenu**. Sa description (« Memos ne nécessite pas de stockage de fichiers ») n'est vraie que parce que les pièces jointes sont sur NFS.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé gère sa propre politique.
- Un chemin de montage GCS ne doit pas être identique au chemin de montage PVC (vérification lors du plan).

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** voir exactement quelles variables Redis le module injecte et comprendre pourquoi Memos n'en a pas besoin.

**Vous allez :** activer Redis et lire les variables injectées · modifier le port · confirmer que `redis_auth` n'est pas transmis.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun. Memos n'a pas de client Redis, ce lab inspecte donc uniquement la configuration injectée.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | Oui | Injecte `REDIS_HOST`, `REDIS_PORT` et (sans mot de passe) `REDIS_URL`. Nécessite un hôte : `redis_host`, ou NFS (vérification au plan). Définissez `false` pour les applications qui n'utilisent pas Redis. |
| `redis_host` | `""` | Oui | Hôte Redis ; vide = IP du serveur NFS (Redis est hébergé conjointement sur la VM NFS de Services_GCP). |
| `redis_port` | `"6379"` | Oui | Port ; validé en tant que nombre au moment du plan. |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
enable_redis = true
redis_port   = "6380"     # a visible change in the pod env
# redis_host left empty -> the NFS server's IP (Redis is co-hosted on the Services_GCP NFS VM)
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Update**. Le pod redémarre avec les nouvelles variables. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{"\n"}{end}' | grep REDIS
# REDIS_HOST  <nfs-ip>
# REDIS_PORT  6380
# REDIS_URL   redis://<nfs-ip>:6380
```

Memos ne lit aucune d'entre elles ; l'application se comporte exactement comme avant.

#### Pour aller plus loin {#explore-further-13}

- `redis_auth` se trouve dans l'annexe, mais **ce wrapper ne la transmet pas** : sa modification ne change
  rien dans le pod — aucun `REDIS_AUTH` n'apparaît et `REDIS_URL` reste.
- `enable_redis = true` avec `enable_nfs = false` et sans `redis_host` échoue lors du plan, car l'hôte Redis par
  défaut **est** le serveur NFS.

#### Points de vigilance {#watch-out-for-13}

- Laissez `enable_redis = false` pour Memos. Son activation ajoute des variables que rien ne lit.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
redis_port   = "6379"
```

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** trouver l'identité de la base de données de Memos, exposer sa connexion sous des noms de variables d'environnement supplémentaires, voir quelles configurations de base de données sont inertes et faire pivoter son mot de passe sans perturber Memos.

**Vous allez :** ajouter des alias `MYAPP_DB_*` ; prouver que `application_database_name`/`user` sont inertes ; activer la rotation automatique et exécuter une rotation de bout en bout.
**Temps :** 40 min · **Coût :** faible (un job Cloud Run et un déclencheur Eventarc pour la rotation) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES"` | **Non** | Moteur de base de données Cloud SQL à provisionner. Memos requiert PostgreSQL. (ex. 'POSTGRES_15') |
| `application_database_name` | `"memos"` | Oui | Nom de la base de données à créer dans l'instance Cloud SQL. (ex. 'memos') REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles déduisent le vrai nom de la base de données à partir du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservée pour des raisons de compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"memos"` | Oui | Nom d'utilisateur de l'utilisateur de base de données créé pour l'application. (ex. 'memos') REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles déduisent le vrai utilisateur à partir du NOM DE SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservée pour des raisons de compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Longueur en caractères du mot de passe de l'utilisateur de base de données généré aléatoirement. Plage valide : 16 à 64 caractères. (ex. 32) AVERTISSEMENT : modifier ceci sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc aucun retour arrière. Chaque connexion à la base de données échoue alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même chemin que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_postgres_extensions` | `false` | Oui | Active l'installation des extensions PostgreSQL listées dans postgres_extensions. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application. (ex. ['uuid-ossp', 'pg_trgm']) |
| `enable_mysql_plugins` | `false` | Oui | Active l'installation des plugins MySQL. Non applicable à Memos (PostgreSQL uniquement). |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL. Non applicable à Memos (PostgreSQL uniquement). |
| `enable_auto_password_rotation` | `false` | Oui | Active la rotation automatique du mot de passe de l'utilisateur de base de données. |
| `rotation_propagation_delay_sec` | `90` | Oui | Temps en secondes à attendre après l'écriture d'un nouveau mot de passe de base de données dans Secret Manager avant de redémarrer les pods GKE. (ex. 90) |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le nom de la base de données. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le mot de passe de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le port de la base de données. |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'utilisateur de la base de données. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
application_database_name      = "labgkedb"          # set to prove it is inert
application_database_user      = "labgkeuser"
db_host_env_var_name           = "MYAPP_DB_HOST"     # aliases for an app expecting other names
db_user_env_var_name           = "MYAPP_DB_USER"
db_name_env_var_name           = "MYAPP_DB_NAME"
db_port_env_var_name           = "MYAPP_DB_PORT"
db_password_env_var_name       = "MYAPP_DB_PASSWORD"
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

Memos ne lit aucun des alias — son point d'entrée construit `MEMOS_DSN` à partir des noms
standard `DB_*` — ils montrent donc uniquement le mécanisme. Memos n'a besoin d'aucune extension PostgreSQL ;
`enable_postgres_extensions` installerait celles que vous listez par le biais d'un
job `$SERVICE-db-extensions`, et les champs MySQL ne s'appliquent pas.

#### Étape 2 — Appliquer {#step-2--apply-13}

**Update**. Le pod bascule avec les nouvelles variables d'environnement ; le job de rotation `<service>-pw-rotator`, un
répartiteur et le déclencheur Eventarc `<service>-pw-rot-trigger` sont créés. 8 à 15 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Aliases carry the same values as the standard names
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'for v in HOST USER NAME PORT; do echo "$v: $(printenv DB_$v) / $(printenv MYAPP_DB_$v)"; done; [ "$DB_PASSWORD" = "$MYAPP_DB_PASSWORD" ] && echo "password alias matches"'
# HOST: 127.0.0.1 / 127.0.0.1 ...

# application_database_name/user created nothing
gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep -c labgkedb   # 0

# Rotation machinery
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-pw-rotator" --format="value(metadata.name)"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~$SERVICE"
```

Faites maintenant pivoter le mot de passe pour de vrai, puis faites en sorte que Memos le prenne en compte :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)"   # note the latest version
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)"   # new ENABLED version, old DISABLED

sleep 150   # the Secret Manager -> Kubernetes Secret sync rotates about every 120 s
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
kubectl logs -n "$NS" "$WL" -c "$APP" --tail=100 | grep -i -E "password authentication|failed to connect" || echo "no database auth errors"
```

Connectez-vous ensuite à Memos et ouvrez une note — cela lit la base de données avec le nouveau mot de passe, que le
point d'entrée a placé dans `MEMOS_DSN` au démarrage du pod redémarré.

#### Pour aller plus loin {#explore-further-14}

- `database_type = "NONE"` avec `enable_cloudsql_volume = true` fait échouer le plan — lisez l'erreur,
  mais n'appliquez pas un `NONE` fonctionnel : Memos est configuré pour PostgreSQL uniquement, et le job
  `db-init` a besoin d'une base de données.

#### Points de vigilance {#watch-out-for-14}

- **Redémarrage après une rotation.** Le pod en cours d'exécution conserve le mot de passe avec lequel il a démarré ; une fois l'ancien
  mot de passe désactivé, les nouvelles connexions à la base de données depuis ce pod peuvent échouer jusqu'à son redémarrage.
- **Ne modifiez pas `database_password_length` sur un déploiement en cours d'exécution.** Cela écrit un nouveau mot de passe dans
  Secret Manager alors que la base de données conserve l'ancien, et l'ancienne version du secret est détruite —
  les connexions à la base de données échouent jusqu'à ce que le job de configuration de la base de données soit réexécuté (Tâche 3, étape 6). La rotation est
  la méthode prise en charge pour modifier le mot de passe.
- Sur GKE, chaque variable d'hôte de base de données, y compris `DB_IP` et l'alias d'hôte, se résout en `127.0.0.1`
  (le proxy). Sur Cloud Run, le même alias se résout en l'IP privée de l'instance.

#### Rétablir {#revert-14}

`application_database_name = "memos"`, `application_database_user = "memos"`,
`enable_auto_password_rotation = false` (le job et le déclencheur sont supprimés ; le mot de passe actuel
reste valide), les cinq `db_*_env_var_name` renvoyés à `""`.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** planifier l'export de la base de données, effectuer une sauvegarde à la demande et comprendre ce que contient une sauvegarde Memos.

**Vous allez :** modifier le planning du CronJob de sauvegarde et sa durée de rétention · exécuter un export immédiat et retrouver le fichier dans le bucket de sauvegarde · voir ce qu'une restauration implique.
**Temps :** 25 min · **Coût :** faible (stockage dans le bucket de sauvegarde) · **Prérequis / configuration externe :** aucun. Une restauration (étape 4) nécessite un second déploiement.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_backup_import` | `false` | **No** | Exécute le job d'import `<SERVICE>-db-import`, qui restaure `backup_file` dans une base de données **vide**. Cette opération est refusée si la base de données contient déjà des tables. Nécessite une base de données et `backup_file` (vérifications au moment du plan). |
| `backup_source` | `"gcs"` | Yes | Conserver `gcs` : sur GKE, l'import ne lit que le bucket des sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_file` | `"backup.sql"` | Yes | Nom du fichier de sauvegarde à importer. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde (ex. : 'sql', 'tar', 'gz', 'auto'). |

#### Étape 1 — Configurer {#step-1--configure-14}

`backup_schedule` et `backup_retention_days` sont des champs du groupe 7 sur le formulaire de ce module (Lab 7) ;
ils pilotent le CronJob de ce lab : son planning et la durée de conservation de ses archives.

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Update**. Le planning du CronJob et le paramètre de rétention du job de sauvegarde sont mis à jour sur place. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Vérifié sur `App_GKE`*, qui fait appel au même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"    # a new backup-<time>.tar.gz
```

**Ce que contient l'export :** `database.sql` avec la base de données Memos (utilisateurs, notes, paramètres et la ligne de métadonnées de chaque pièce jointe), et sous `nfs_files/` le disque partagé contenant les fichiers des pièces jointes
(`/var/opt/memos/assets`, lab 13). Si vous souhaitez uniquement une copie des pièces jointes :

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- tar -C /var/opt/memos -czf - assets > memos-assets.tgz
```

#### Étape 4 — Une restauration, si vous en avez besoin {#step-4--a-restore-if-you-need-one}

Une sauvegarde ne peut être restaurée que dans une base de données **vide** ; sur un site contenant déjà des données, l'import s'arrête et ne modifie rien. Restaurez donc dans un nouveau déploiement et conservez l'ancien tant que vous n'avez pas vérifié le résultat.

1. Recherchez le fichier de sauvegarde le plus récent : `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Créez un second déploiement avec **un autre `application_name`**, le `application_version` de l'ancien
   site et `deploy_application = false`. Cela crée la base de données vide et le bucket de sauvegardes, mais ne
   démarre pas Memos.
3. Copiez le fichier d'un bucket à l'autre. `<NEW_SERVICE>` est le nom de service du nouveau
   déploiement :
   `gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"`
4. Mettez à jour le nouveau déploiement. Le job `<NEW_SERVICE>-db-import` restaure la sauvegarde avant le démarrage de Memos :

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Connectez-vous avec un compte de l' **ancien** site et ouvrez une note comportant une pièce jointe. Les mots de passe de l'ancien site s'appliquent, de même que celui de l'administrateur ; le mot de passe figurant dans le secret du nouveau site ne s'applique pas.
6. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour. Les données restaurées sont conservées.

*Ces étapes sont lues à partir du code ; la restauration n'a pas été exécutée sur Memos.*

#### Pour aller plus loin {#explore-further-15}

- Téléchargez l'export (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) et listez son contenu (`tar tzf <file>`) : `database.sql`, ainsi que les fichiers de pièces jointes sous `nfs_files/`.
- Essayez `enable_backup_import = true` avec `backup_file = ""` : le plan échoue.

#### Points de vigilance {#watch-out-for-15}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"* (« contient déjà des tables, la sauvegarde n'a donc pas été restaurée ») et la mise à jour échoue. Définissez `enable_backup_import = false` et relancez la mise à jour.
- Supprimez votre job manuel par la suite : `kubectl delete job lab-export-now -n "$NS"`.

#### Rétablir {#revert-15}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** comprendre l'équilibreur de charge de l'API Gateway derrière lequel Memos s'exécute déjà, le déplacer vers votre propre domaine si vous en possédez un, et contrôler son IP statique.

**Vous allez :** inspecter la Gateway, le certificat et la sonde de santé créés par la ligne de base · basculer éventuellement sur votre propre domaine · comprendre l'effet du renommage de l'IP statique.
**Temps :** 30 min · **Coût :** un équilibreur de charge d'application externe global et une IP statique globale — déjà inclus dans la ligne de base · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement `A` DNS si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_custom_domain` | `true` | **No** | Provisionne une ressource Ingress Kubernetes pour acheminer le trafic en utilisant les noms d'hôtes spécifiés dans application_domains. |
| `application_domains` | `[]` | **No** | Noms de domaine personnalisés à associer à l'Ingress de l'application. Utilisé uniquement lorsque enable_custom_domain est défini sur true (ex. : ['analytics.example.com']). |
| `reserve_static_ip` | `true` | Yes | Provisionne une adresse IP externe statique globale pour l'équilibreur de charge. Recommandé pour les déploiements de production. |
| `static_ip_name` | `""` | **No** | Nom de l'adresse IP statique. Laisser vide pour une génération automatique. |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

**Ce sont les valeurs par défaut de Memos : la ligne de base s'exécute déjà derrière la Gateway** (tâche 1, étape 3), de sorte que
leur application ne change rien. Utilisez ce lab pour inspecter la Gateway, puis soit la déplacer vers
votre propre domaine (`application_domains = ["notes.example.com"]`, puis un enregistrement `A` pointant vers
l'IP de la Gateway), soit, dans la section *Pour aller plus loin*, la désactiver.

#### Étape 2 — Appliquer {#step-2--apply-15}

Uniquement si vous avez défini un domaine : **Update** (attention : `enable_custom_domain` n'est pas sécurisé pour les mises à jour). La
Gateway `$PREFIX-gateway`, l'objet HTTPRoute, `HealthCheckPolicy`, `GCPBackendPolicy` et l'IP globale
`$SERVICE-gateway-ip` existent déjà ; un certificat pour votre domaine est ajouté. ~10 minutes, puis jusqu'à
une heure pour le certificat.

#### Étape 3 — Vérifier {#step-3--verify-16}

*Vérifié sur `App_GKE`*, qui fait appel au même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE

# The Gateway health check mirrors health_check_config (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /

curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"                    # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'          # https://<a-b-c-d>.nip.io
```

L'enregistrement du 2026-09-10 a mesuré `/` à 200 avec le backend `HEALTHY`. Memos construit ses liens à partir
de l'adresse utilisée par le navigateur, il ne nécessite donc aucun paramètre d'URL de la part du module.

#### Pour aller plus loin {#explore-further-16}

- **Confirmer qu'il n'existe pas de seconde porte d'entrée.** `kubectl get svc "$SERVICE" -n "$NS"` affiche `ClusterIP`
  avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé sous
  la forme `ClusterIP`, de sorte que rien n'atteint les pods autour d'IAP ou de Cloud Armor. `NodePort` n'est pas converti
  et ses ports de nœud ne sont pas situés derrière la Gateway — à éviter avec IAP ou Cloud Armor.
- **Désactiver la Gateway** avec `enable_custom_domain = false` : le Service devient un véritable
  `LoadBalancer` doté de sa propre IP régionale, et les navigateurs accèdent à Memos en HTTP standard sur le port 80 —
  non testé sur ce module.
- **Renommage de l'IP statique (non sécurisé pour les mises à jour) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway
  — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat et nouvelle URL publique pour Memos.

#### Points de vigilance {#watch-out-for-16}

- Modifier l'adresse publique déplace l'URL de Memos ; les signets (favoris) et les clients d'API configurés avec
  l'ancienne adresse cessent de fonctionner.
- Utilisez la forme **avec tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points résout également le nom mais ne possède pas
  de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers
  l'IP de la Gateway.

#### Rétablir {#revert-16}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
```

Supprimez tout enregistrement DNS que vous auriez créé.

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément le rôle de `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor sur la Gateway exécutée par le socle · trouver la politique attachée au service de backend de la Gateway · observer les sondes SQLi/XSS passer de 200 à 403 · activer Cloud CDN hors bande.
**Durée :** 35 min (propagation des règles ~5–10 min) · **Coût :** une politique Cloud Armor (frais mensuels + par règle) et l'équilibreur de charge mondial · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Attache une politique de sécurité Cloud Armor au backend GKE Ingress. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR admin. IP autorisées pour l'accès privilégié. (par ex. ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et attache toujours sa propre `<SERVICE>-waf-policy` ; lorsqu'Armor est désactivé, aucune politique n'est attachée. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur le backend GKE Ingress. S'applique uniquement lorsque enable_custom_domain est à true. |

#### Étape 1 — Configurer {#step-1--configure-16}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 5) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Mise à jour** (avertissement : `enable_cloud_armor` n'est pas modifiable en toute sécurité). La Gateway existe déjà, seule la politique est donc créée et attachée. ~10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-17}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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

#### Pour aller plus loin {#explore-further-17}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"; done | sort | uniq -c`) — une fois la règle basée sur le débit déclenchée, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles du WAF.

#### Points de vigilance {#watch-out-for-17}

- Les règles mettent **5 à 10 minutes** à se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre du module est toujours attachée.
- Armor protège uniquement la Gateway. Une IP externe de niveau 4 (L4) restante sur le service (Lab 19 *Pour aller plus loin*) n'est pas protégée.
- Un paramètre CDN ajouté hors bande est géré par le contrôleur de passerelle (Gateway controller) de GKE, qui peut le réinitialiser lors de la réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-17}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La politique est détachée et supprimée. La Gateway reste en place, car `enable_custom_domain = true` est la valeur par défaut du module.

---

### Lab 22 — VPC Service Controls & Journaux d'audit (Group 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module crée — ou refuse honnêtement de créer — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Durée :** 15 min · **Coût :** volume Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, l'opérateur du déploiement a besoin du rôle Administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Applique des périmètres VPC Service Controls autour des API GCP utilisées par ce module. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. Découvertes automatiquement si vide. (par ex. ['10.0.0.0/16']) |
| `vpc_sc_dry_run` | `true` | Oui | Si défini sur true, les violations VPC-SC sont consignées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la politique Access Context Manager de VPC-SC. Découvert automatiquement à partir du projet s'il est vide. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge dans le projet. |

#### Étape 1 — Configurer {#step-1--configure-17}

```hcl
enable_audit_logging = true
# Only in a bring-your-own project inside an organisation:
# enable_vpc_sc    = true
# vpc_sc_dry_run   = true
# admin_ip_ranges  = ["<your-ip>/32"]     # Group 21 field; required for VPC-SC
# organization_id  = "<your-org-id>"      # if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-17}

**Mise à jour** (avertissement sur `enable_audit_logging`). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

curl -s "$URL/" >/dev/null             # generate a secret read on the next pod start, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'application contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et violations en mode simulation sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-18}

- Dans **IAM & Admin → Journaux d'audit** (IAM & Admin → Audit Logs), consultez les cases à cocher par service configurées par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violation avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-18}

- Les configurations d'audit sont **globales au projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux en mode simulation (dry-run) peut interrompre simultanément les récupérations d'images, le proxy Cloud SQL et les lectures de Secret Manager.

#### Rétablir {#revert-18}

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

---

## Tâche 3 — Exploiter et maintenir en conditions opérationnelles (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — contrôleur, pods, autoscaler, budget de perturbation et volumes :

   ```bash
   kubectl get deploy,sts,pods,hpa,pdb,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Mettre à l'échelle** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, la mise à l'échelle est donc une modification de configuration et non un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le apply suivant). Le HPA ne réduit jamais la taille en dessous de 1 réplica, par conséquent `min_instance_count = 0` ne met pas l'application en veille ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; une nouvelle image est construite et les pods sont remplacés (Recreate tant que NFS est monté, attendez-vous donc à une brève interruption).

4. **Redémarrer les pods** pour intégrer des secrets pivotés ou une image redéployée :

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

7. **Inspecter la base de données** — l'instance partagée utilise une adresse IP privée, vérifiez-la donc depuis la vue propre de l'application plutôt qu'en vous connectant depuis votre poste de travail :

   ```bash
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20    # the app's connections through the proxy
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep "${SERVICE//-/_}"
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Memos's own log, after the entrypoint banner
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="memos"` pour l'application seule, ou `severity>=ERROR` pour les échecs.

2. **Monitoring** — avec `support_users` configuré (Lab 2), ouvrez **Monitoring → Dashboards → Memos - GKE Dashboard**, et examinez **Alerting → Policies** (utilisation du processeur et de la mémoire, ainsi que votre alerte du Lab 10) et **Uptime checks** (Lab 10). La page **Kubernetes Engine → Workloads** affiche le processeur, la mémoire et le nombre de redémarrages par pod.

3. **Vue du répartiteurs de charge** — une fois la passerelle (Gateway) active (Labs 19–21), **Network services → Load balancing** affiche le taux de requêtes, la latence et l'intégrité des backends, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes du répartiteur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance observés lorsque ce module a été testé groupe par groupe sur un projet en direct.

- **Le apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son statut en empruntant l'identité (impersonation) de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture du statut échoue. Les versions précédentes considéraient cela comme « pas de cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan (fail the plan)** avec le message *"Cluster '…' was discovered … but its status could not be read"* et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'attribution de l'emprunt d'identité ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` est un **arrêt par la sonde (probe kill)**, et non une saturation de la mémoire (out-of-memory, qui signale `OOMKilled`). Vérifiez que le chemin de la sonde renvoie un littéral 200 au niveau du pod (Task 2, étape 3).
- **Memos quitte au démarrage ou journalise des erreurs de base de données :** lisez la bannière du point d'entrée (`kubectl logs … | grep -A4 "Starting Memos"` — `DB host` doit être `127.0.0.1` sur GKE), puis confirmez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Avec la segmentation réseau activée (Lab 6), vérifiez la règle Cloud SQL de la NetworkPolicy. Après une rotation de mot de passe, redémarrez les pods (Lab 16).
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` signale `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de ne rien faire silencieusement.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (Lab 8 ; augmentez le quota ou utilisez des suffixes binaires pour la mémoire), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota de processeur du projet — réduisez la taille des autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'adresse IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La passerelle renvoie 503 / 404 / pas de TLS :** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du pod — la vérification de santé de la passerelle nécessite un littéral `200`, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'apporte aucune information utile ; fiez-vous à la réponse HTTP passant par le répartiteur de charge (LB).
- **Un paramètre a été appliqué mais rien n'a changé :** vérifiez la section *Watch out for* du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (uniquement à la création), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (sans effet sur un module socle), et les clés d'objet mal orthographié (ignorées silencieusement).
- **La mise à jour du StatefulSet échoue avec « Missing Resource Identity After Update » :** un bug du fournisseur. Relancez **Update** sans modifier les paramètres ; lors des tests, la deuxième tentative a réussi dans les deux cas.
- **Le build ou la mise en miroir d'image a échoué :** examinez **Cloud Build → History** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / de permission provenant de l'application :** le pod s'exécute en tant que compte de service Kubernetes associé via Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce compte de service `secretAccessor` (le module le fait pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue de suppression **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — la charge de travail et l'espace de noms Kubernetes, la base de données et l'utilisateur, les secrets Secret Manager, les buckets GCS, les jobs Kubernetes, la passerelle et les adresses IP statiques, la politique Cloud Armor et les objets de surveillance. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le serveur Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne sont pas supprimées ici.

**Ce que les labs de fonctionnalités laissent derrière eux — supprimez-les vous-même :**

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 6 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant de le supprimer | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées ou inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 9 | Votre bucket SQL intermédiaire et la table `lab_order_check` | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les auprès de votre fournisseur DNS |
| Lab 5 | Client OAuth et écran de consentement | **APIs & Services → Credentials** |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lorsque la passerelle est supprimée |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; politique de projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une adresse IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son répartiteur de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

---

### Memos-specific notes {#memos-specific-notes}

- **Jour 2 (Day-2) :** conservez `enable_nfs = true` — c'est ce qui permet de conserver les pièces jointes téléchargées lors des remplacements de pods (Lab 13). La sauvegarde (Lab 17) contient la base de données et les fichiers de pièces jointes. Décidez si l'inscription publique doit rester active : elle permet aux visiteurs de créer des comptes ordinaires.
- **Le mot de passe généré ne permet pas de se connecter :** il s'agit du *premier* mot de passe. Le déploiement ne modifie jamais un compte existant, et le secret ne suit pas un mot de passe que vous choisissez dans Memos.
- **Dépannage — pièce jointe corrompue, note intacte :** le fichier est absent de `/var/opt/memos/assets` ; vérifiez le point de montage avec `df -h /var/opt/memos` dans le pod. C'est la signature exacte du défaut corrigé le 10/09/2026.
- **Dépannage — passerelle 503 avec un pod Ready :** le chemin de la sonde ne renvoie plus un littéral 200 (Lab 10) ; `/` est la valeur sûre.
- **Dépannage — l'échec du build d'image :** généralement, `application_version` désigne un tag qui n'existe pas pour `ghcr.io/usememos/memos`.
- **Suppression (Teardown) :** la suppression du déploiement supprime le répertoire du partage NFS pour ce service, et avec lui toutes les pièces jointes. Copiez d'abord `/var/opt/memos/assets` si vous en avez besoin.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif et les fonctionnalités du module. Utilisé pour la documentation et l'affichage dans l'UI. |
| `module_documentation` | voir `variables.tf` | **Non** | URL pointant vers la documentation externe de ce module. Affiché dans l'UI de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Catalogue explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut des variables de Services_GCP. La plateforme lit ce catalogue (et non module_services, qui est une liste lisible par l'humain pour l'UI de confirmation de déploiement) pour déterminer quels basculements create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet cible. Les clés correspondent 1:1 aux noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester à false pour le chemin de déploiement automatisé : la VM NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que reçoit tout déploiement automatisé ; basculer vers Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, ce qu'une chaîne de dépendances automatisée ne doit jamais demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | `75` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Applique une vérification du solde de crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. Lorsqu'il est défini sur true, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez-le sur false pour autoriser un déploiement autonome avec des ressources prérequises intégrées. |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Métadonnées uniquement. |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante à utiliser. Laissez vide pour une découverte automatique. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour l'instance Cloud SQL intégrée. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Compte de service (SA) du créateur. Liaisons IAM (par ex., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com'). |
| `impersonation_service_account` | `""` | Oui | Adresse e-mail du compte de service à emprunter lors des appels aux API GCP depuis des scripts shell. Laissez vide pour utiliser les propres identifiants du runner. |
| `network_name` | `""` | Oui | Nom du réseau VPC à utiliser. Laissez vide pour une découverte automatique. |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Stratégie de choix du cluster cible. Non référencé. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | Plage CIDR pour le sous-réseau GKE intégré. Non référencé. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application de la politique Binary Authorization. Non référencé. |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les Secret Kubernetes, en contournant les lectures de sources de données Secret Manager. Non référencé. |
| `scripts_dir` | `""` | Oui | Chemin d'accès au répertoire contenant les scripts d'initialisation et utilitaires. Non référencé. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend que le job de configuration de la base de données (db-create) se termine avant d'abandonner, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de se bloquer jusqu'au timeout global du build. Définissez-le au moins sur le temps d'exécution propre du job plus une marge. |
| `prereq_subnet_cidr_override` | `""` | **Non** | Remplacement du sous-réseau VPC intégré. Intégré uniquement. |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec AUTH activé, définissez cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie peut être stockée dans l'état Terraform, restreignez donc l'accès à l'état. La définition d'une valeur MODIFIE également ce que le socle (Foundation) injecte : tant qu'il est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que variable d'environnement simple et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le Service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reprend la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, sa définition n'a donc aucun effet ici. Par défaut, une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré. Intégré uniquement. |
| `job_active_deadline_seconds` | `3600` | Oui | Budget de temps réel pour un Job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, le premier job après une période d'inactivité attend donc qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le socle ; main.tf ne le transmet pas, la valeur par défaut propre à App_GKE s'applique donc - le même schéma inerte que job_execution_wait_timeout. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Identity | Router les alertes de surveillance vers des personnes et apposer des étiquettes d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes qui apparaissent |
| Lab 3 — Application Identity | Épingler `application_version` au lieu de `latest`, définir le nom du tableau de bord et comprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime & Scaling | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et apprendre quels paramètres d'exécution ne prennent effet qu'à la création |
| Lab 5 — Identity-Aware Proxy | Exiger une connexion Google devant Memos avec IAP |
| Lab 6 — GKE Backend & Cluster | Injecter des variables d'environnement simples et secrètes, isoler l'espace de noms Memos avec une NetworkPolicy, et ajuster les délais d'arrêt et de déploiement |
| Lab 7 — StatefulSet / PVC | Convertir la charge de travail en StatefulSet avec un disque persistant par pod, **prouver** la persistance avec une séquence écriture–redémarrage–lecture, et voir où réside le calendrier de sauvegarde |
| Lab 8 — Resource Quota | Plafonner ce que l'espace de noms peut consommer avec une ResourceQuota dimensionnée pour que les mises à jour glissantes fonctionnent toujours |
| Lab 9 — Reliability | Maintenir Memos disponible lors des mises à niveau des nœuds avec un PodDisruptionBudget, répartir les réplicas entre les zones et exécuter vos propres scripts SQL à partir d'un bucket |
| Lab 10 — Observability | Ajuster les sondes HTTP de Memos sur `/` (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité et une alerte personnalisée |
| Lab 11 — Workload Automation | Exécuter des Jobs d'initialisation ordonnés, un CronJob planifié et un service connexe que l'application atteint par une URL injectée |
| Lab 12 — CI/CD | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Voir où Memos conserve les pièces jointes téléchargées et prouver que l'une d'elles survit au remplacement d'un pod sur le partage NFS |
| Lab 14 — Cloud Storage | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur non root de l'application et le chiffrer avec CMEK |
| Lab 15 — Redis Cache | Voir quelles variables Redis le module injecterait (Memos n'en lit aucune) et que `redis_auth` n'est pas transmis |
| Lab 16 — Database Backend | Trouver l'identité de la base de données de Memos, voir quels paramètres de base de données sont inertes et exécuter une rotation automatique de mot de passe de bout en bout |
| Lab 17 — Backup & Maintenance | Programmer le CronJob d'exportation de la base de données, exécuter une sauvegarde à la demande, et voir ce que contient une sauvegarde et ce dont a besoin une restauration |
| Lab 19 — Access & Networking | Inspecter l'équilibreur de charge Gateway API derrière lequel Memos s'exécute déjà, le déplacer vers votre propre domaine et contrôler son IP statique |
| Lab 21 — Cloud Armor & CDN | Attacher un WAF Cloud Armor qui bloque les injections SQL/XSS et limite le débit, et voir ce que `enable_cdn` fait et ne fait pas |
| Lab 22 — VPC Service Controls & Audit Logging | Activer l'historique d'audit du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) |
