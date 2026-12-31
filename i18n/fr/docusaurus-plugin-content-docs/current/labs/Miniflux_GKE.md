---
title: "Miniflux sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Miniflux sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/Miniflux_GKE.md @ ce7fdd13 sha256:833b09cf51d7 -->

# Miniflux sur GKE Autopilot — Guide de lab {#miniflux-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Miniflux_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1–2) environ 40 à 60 minutes, l'essentiel consistant à attendre le premier déploiement et le certificat `nip.io` ; chaque lab de fonctionnalité 10 à 40 minutes ; chaque lab de bout en bout environ 8 à 9 heures.

Miniflux est un lecteur de flux RSS/Atom minimaliste et open source — un unique binaire Go qui conserve les flux, les entrées, leur contenu et leurs favicons dans PostgreSQL. Le module **Miniflux on GKE Autopilot** l'exécute sous forme de Deployment Kubernetes sur le cluster GKE Autopilot partagé, en écoute sur le port 8080, avec un sidecar Cloud SQL Auth Proxy vers Cloud SQL pour PostgreSQL 15 et un équilibreur de charge Gateway API avec un certificat `nip.io` géré par Google en façade. C'est un wrapper léger : les éléments spécifiques à Miniflux proviennent de la configuration d'application Miniflux partagée —

- une image personnalisée construite à partir de `miniflux/miniflux` (le tag provient de `application_version`,
  par défaut `latest`, ce qui signifie `2.3.7`) qui ajoute un point d'entrée (entrypoint). Le point d'entrée construit le paramètre `DATABASE_URL` de Miniflux à partir des variables `DB_*` de la plateforme (sur GKE, l'hôte est le proxy sur `127.0.0.1`, d'où `sslmode=disable`), définit `BASE_URL` à partir de l'URL de service injectée par la plateforme, attend jusqu'à 90 secondes que la base de données accepte les connexions, puis démarre Miniflux ;
- des paramètres d'environnement qui font exécuter à Miniflux ses migrations de schéma au démarrage
  (`RUN_MIGRATIONS=1`) et créer un compte administrateur nommé `admin` au premier démarrage
  (`CREATE_ADMIN=1`), avec un mot de passe généré conservé dans Secret Manager ;
- un job `db-init` qui crée le rôle de base de données, la base de données et l'extension `hstore`.

Tout le reste — mise en réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_GKE. Miniflux n'écrit aucun fichier : le module laisse NFS désactivé et Redis désactivé. Les flux sont actualisés par un planificateur (scheduler) **à l'intérieur du processus Miniflux**, ce qui explique pourquoi le module maintient au moins un réplica (pod) en cours d'exécution.

Ce lab consiste à exploiter le **module GKE et la plateforme Google Cloud**, et non les fonctionnalités de lecture de Miniflux. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie un socle de référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Fondamentaux (Tâches 1 à 2).** Déployez un socle de référence avec les valeurs par défaut et vérifiez-le, notamment en vous connectant en tant qu'administrateur généré et en vous abonnant à un flux. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Miniflux avec les valeurs par défaut, y accéder en HTTPS, se connecter en tant qu'administrateur généré, s'abonner à un flux et identifier chaque ressource créée | 40–60 min | Socle de référence | Aucun |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et attribuer des labels d'imputation des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générées | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que les opérateurs voient (tableau de bord, descriptions) sans toucher aux noms des ressources, et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et apprendre quels paramètres de runtime prennent effet uniquement à la création | 30 min | Oui (plus de pods) | Aucun |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets de Secret Manager dans le pod, et observer la conversion automatique des valeurs ressemblant à des identifiants en Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Isoler l'espace de noms Miniflux avec une NetworkPolicy, prouver que Miniflux accède toujours à sa base de données et que la Gateway dessert toujours les requêtes, et ajuster les délais d'arrêt et de déploiement (rollout) | 25 min | Non | Aucun |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en StatefulSet avec un disque persistant par pod et **prouver** le mécanisme avec une séquence écriture–redémarrage–lecture (Miniflux lui-même n'a pas besoin de disque) | 35 min | Oui (un disque de 10 Gio par pod) | Aucun |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner ce que l'espace de noms peut consommer avec une ResourceQuota dimensionnée pour que les mises à jour progressives (rolling updates) fonctionnent toujours | 15 min | Non | Aucun |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Maintenir l'application disponible pendant les mises à niveau des nœuds avec un PodDisruptionBudget et répartir les réplicas entre les zones | 20 min | Oui (un deuxième pod) | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes de vivacité de Miniflux (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité et une alerte personnalisée | 25 min | Petit (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés autour de `db-init` de Miniflux, un CronJob planifié et un service auxiliaire que l'application atteint via une URL injectée | 30 min | Petit (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Monter le partage NFS partagé, prouver que les fichiers survivent à un redémarrage, et comprendre pourquoi Miniflux le désactive | 20 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur applicatif non-root et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucun |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Découvrir quelles variables Redis le module injecte (Miniflux n'en lit aucune) et comment la définition d'un mot de passe les modifie | 15 min | Non | Aucun |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Identifier l'identité de la base de données de Miniflux, voir quels paramètres de base de données sont inactifs, et exécuter une rotation automatique de mot de passe de bout en bout | 40 min | Petit (job de rotation et déclencheur) | Aucun |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifier le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et identifier les prérequis d'une restauration | 25 min | Faible (bucket de sauvegarde) | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données de l'application | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspecter l'équilibreur de charge Gateway API derrière lequel Miniflux s'exécute déjà, le déplacer vers votre propre domaine et contrôler son IP statique | 30 min | Déjà présent dans le socle de référence | Propre domaine optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google en amont de l'application avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les injections SQL et les attaques XSS et applique une limitation du taux de requêtes, et observer le rôle de `enable_cdn` | 35 min | Oui (règle Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployez Miniflux depuis la plateforme RAD, accédez-y en HTTPS, connectez-vous en tant qu'administrateur généré et localisez chaque ressource provisionnée.
- Expliquez comment le point d'entrée (entrypoint) connecte Miniflux à sa base de données et à son URL publique, et lisez cette configuration à partir du pod.
- Modifier un groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en relisant l'objet Kubernetes, le job, le bucket, le secret ou la politique déployé.
- Reconnaître les paramètres affichés par ce module mais non utilisés, ainsi que ceux qui ne s'appliquent qu'au moment de la création de la charge de travail.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la Tâche 1).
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
export APP="miniflux"           # application_name (Group 3) — change if you chose another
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
export ADMIN_SECRET="secret-${PREFIX}-${APP}-admin-password"   # the generated admin password
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX  SQL=$INSTANCE"
```

`NS`, `SERVICE`, `PREFIX`, `DB_SECRET` et `ADMIN_SECRET` sont vides ou incomplets tant que le premier déploiement n'est pas terminé ; réexécutez le bloc après la Tâche 1. La Tâche 1 ajoute `HOST` et `URL` (l'adresse HTTPS publique). Plusieurs labs ci-dessous ont été rédigés pour la forme générique du socle et font référence à `LB_IP` ; sur ce module, l'équivalent est l'adresse de la Gateway, la Tâche 1 définit donc également `LB_IP` sur cette valeur.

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

Ce que les valeurs par défaut vous procurent : un pod Miniflux (limites de 2 vCPU / 4 Gio) avec un HorizontalPodAutoscaler compris entre 1 et 5 réplicas ; un Deployment avec la stratégie `RollingUpdate` (déduite, car NFS est désactivé) ; un sidecar Cloud SQL Auth Proxy, permettant à Miniflux d'atteindre PostgreSQL sur `127.0.0.1` ; des sondes HTTP de démarrage et de vivacité sur `/` ; un PodDisruptionBudget (`min available 1`) ; une Gateway dotée d'une IP globale réservée, d'un certificat géré par Google et d'un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; une base de données PostgreSQL et un utilisateur nommés d'après le service ; le secret du mot de passe de la base de données et le secret du mot de passe administrateur dans Secret Manager ; un bucket `gcs-<service>-data` que Miniflux n'utilise pas ; le bucket `gcs-<service>-backups` du socle ; et un CronJob nocturne d'export de base de données. NFS et Redis sont désactivés.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Miniflux (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id` et laissez tout le reste sur ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'inclus pas, puis compile l'image Miniflux avec Cloud Build, crée les secrets, l'espace de noms et les Secrets Kubernetes synchronisés depuis Secret Manager, et exécute les jobs ponctuels : `db-create` du socle, puis `db-init` de Miniflux. Enfin, elle crée le Deployment — Miniflux effectue la migration de son schéma et crée le compte `admin` lors de son premier démarrage — ainsi que la Gateway. Un premier déploiement prend environ **20 à 35 minutes**.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply tenant compte de Kubernetes ; attendez-vous à deux phases d'apply dans les logs.

3. Lorsque le déploiement indique un succès, relancez le bloc de variables de shell depuis **Prerequisites** afin
   que `NS`, `SERVICE`, `PREFIX`, `DB_SECRET` et `ADMIN_SECRET` soient renseignés, puis listez le contenu
   de l'espace de noms et trouvez l'adresse publique :

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "$URL"
   ```

   La Gateway est le seul point d'entrée public : lorsqu'elle est activée, le service Miniflux est créé en tant
   que `ClusterIP` bien que `service_type` ait pour valeur par défaut `LoadBalancer`, de sorte que rien ne peut contourner IAP
   (Lab 20) ou Cloud Armor (Lab 21). Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le protocole TLS pendant
   5 à 15 minutes après avoir signalé `PROGRAMMED`, et le certificat `nip.io` prend généralement
   10 à 60 minutes pour devenir `ACTIVE` ; attendez avant de poser un diagnostic.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP où les ressources sont déployées. (ex. 'mon-projet-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |

`region` n'est **pas sécurisé pour les mises à jour** : les ressources régionales du module (le bucket de sauvegarde, les réplicas des secrets, les jobs exécutés en tant que jobs Cloud Run) sont créées dans cette région, de sorte que la modifier sur un déploiement en cours de fonctionnement les recrée au lieu de les déplacer. Choisissez cette valeur une seule fois, lors du premier déploiement. (Les baselines n'ont pas testé le changement de région.)

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que Miniflux fonctionne via la Gateway :

   ```bash
   kubectl get pods -n "$NS" -l app="$APP"     # 2/2 Running (miniflux + cloud-sql-proxy), 0 restarts
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/"          # 200 — the sign-in page
   curl -s "$URL/healthcheck"; echo                            # OK
   ```

   L'absence de redémarrage est importante : avant le correctif du 09-09-2026, chaque premier déploiement présentait un redémarrage, car
   Miniflux démarrait avant que le proxy sidecar n'écoute.

2. Lisez la manière dont le point d'entrée a configuré Miniflux. Les variables `DATABASE_URL` et `BASE_URL` qu'il construit ne se trouvent pas dans
   la spécification du pod ; le point d'entrée journalise le chemin de base de données qu'il a choisi (jamais le mot de passe) et exporte
   les valeurs vers le processus Miniflux :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" | grep "cloud-entrypoint"
   # DATABASE_URL: loopback proxy TCP (127.0.0.1:5432)
   # RUN_MIGRATIONS=1 CREATE_ADMIN=1 LISTEN_ADDR=0.0.0.0:8080
   # Database endpoint is reachable.
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'tr "\0" "\n" < /proc/1/environ | grep -E "^(BASE_URL|DB_NAME|DB_USER)="'
   ```

   `BASE_URL` est l'adresse `https://<a-b-c-d>.nip.io` (le point d'entrée la copie depuis
   `GKE_SERVICE_URL`) ; `DB_NAME` et `DB_USER` sont les noms créés par le socle à partir du
   nom du service, et non `miniflux`.

3. Vérifiez le chemin de la sonde au niveau du pod, de la manière dont kubelet l'appelle — la vérification de santé de la Gateway nécessite un
   code 200 littéral (Lab 10) :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- wget -S -O /dev/null http://127.0.0.1:8080/ 2>&1 | grep HTTP/
   kubectl exec -n "$NS" "$WL" -c "$APP" -- wget -q -O - http://127.0.0.1:8080/healthcheck; echo
   ```

   Attendez-vous à `HTTP/1.1 200 OK` pour `/` et `OK` depuis `/healthcheck` (l'endpoint dédié de Miniflux,
   qui vérifie également la connexion à la base de données). Un code `302` sur `/` constituerait une anomalie : kubelet l'accepte, mais pas la Gateway.

4. Connectez-vous. L'administrateur est `admin` ; son mot de passe a été généré au moment du déploiement :

   ```bash
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"; echo
   ```

   Ouvrez `$URL`, connectez-vous en tant que `admin` avec ce mot de passe, et modifiez le mot de passe sous
   **Settings** (Paramètres) si vous le souhaitez (le secret est uniquement utilisé pour créer le compte au premier démarrage ; il n'est
   pas maintenu synchronisé avec les modifications ultérieures). Contrairement aux applications dont le premier visiteur devient l'administrateur,
   il n'y a pas de fenêtre d'inscription ouverte susceptible de créer une course aux conditions.

5. Abonnez-vous à un flux (**Feeds → Add feed**, n'importe quelle URL RSS/Atom publique) et ouvrez-le. Le planificateur de Miniflux vérifie les flux de manière autonome toutes les 60 minutes par défaut, utilisez donc **Refresh** (Actualiser) pour les récupérer immédiatement.
   Examinez ensuite ce que la baseline a également créé :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$PREFIX" --format="value(name)"   # DB password + admin password
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"   # gcs-<service>-data, gcs-<service>-backups
   kubectl get jobs,cronjobs -n "$NS"
   ```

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
| `resource_labels` | `{}` | Oui | Libellés clé-valeur appliqués à toutes les ressources. (ex. &#123; environment = "dev", team = "support" }) |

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

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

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

Attendu : les deux étiquettes présentes sur les trois ressources ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `Miniflux - GKE Dashboard (…)` (nommé d'après `application_display_name`). Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/" >/dev/null; done`) pour voir les panneaux de requête et de processeur (CPU) bouger.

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
| `application_name` | `"miniflux"` | **Non** | Identifiant interne de l'application. Doit être en minuscules. (par ex., 'miniflux') |
| `application_display_name` | `"Miniflux"` | Oui | Nom lisible par l'homme pour l'application. (par ex., 'Miniflux') |
| `application_description` | `"Miniflux RSS reader on GKE Autopilot"` | Oui | Brève description de l'application. (par ex., 'Miniflux RSS reader on GKE Autopilot') |
| `application_version` | `"latest"` | Oui | Version de Miniflux à exécuter, sous forme de tag exact de son image. 'latest' désigne la version testée '2.3.7', afin qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et appliquez. |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Lab Miniflux"                      # shows up in the dashboard title
application_description  = "Miniflux lab deployment"           # documentation only
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour**. Seul le tableau de bord est mis à jour sur place ; aucune modification de la charge de travail. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab Miniflux"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

#### Pour aller plus loin {#explore-further-1}

- **Épinglage de version (Version pin) :** la valeur par défaut `application_version = "latest"` se construit à partir de `miniflux/miniflux:2.3.7`, la version testée. Pour exécuter une autre version, définissez cette propriété sur un tag de version Miniflux publié (consultez les tags `miniflux/miniflux` sur Docker Hub). La valeur devient l'argument de build `MINIFLUX_VERSION`, qui sélectionne l'image de base. Surveillez **Cloud Build → History** (Historique) pour observer un nouveau build, puis confirmez le nouveau tag : `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`.
- `application_name` n'est **pas** sécurisé pour les mises à jour : le service, l'espace de noms, la base de données, le secret du mot de passe administrateur et chaque nom dérivé sont construits à partir de cette valeur.

#### Points de vigilance {#watch-out-for-1}

- Une mise à niveau de version reconstruit l'image — cela teste Cloud Build autant que le module. Si le build échoue, la charge de travail conserve l'image précédente. Un tag qui n'existe pas en amont fait échouer le build à l'étape `FROM`.
- **Une reconstruction sous le même tag ne redémarre pas les pods.** Lorsqu'un nouveau build pousse un nouveau digest sous un tag inchangé, le Deployment fait toujours référence à ce tag, de sorte que rien ne déclenche de téléchargement (pull) ; la série du 09-09-2026 a touché exactement ce cas. Exécutez `kubectl rollout restart "$WL" -n "$NS"` et confirmez le digest en cours d'exécution avec `kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].status.containerStatuses[0].imageID}'`.
- Miniflux met à niveau son schéma de base de données à chaque démarrage (`RUN_MIGRATIONS=1`). Le passage à une version **plus ancienne** face à une base de données migrée par une version plus récente n'est pas pris en charge. Effectuez d'abord un export (Lab 17).
- La configuration de base utilise la stratégie **Recreate** (NFS étant monté), de sorte qu'un déploiement de version entraîne une brève interruption pendant que l'ancien pod s'arrête avant que le nouveau ne démarre.

#### Rétablir {#revert-1}

```hcl
application_display_name = "Miniflux"
application_description  = "Miniflux RSS reader on GKE Autopilot"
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
| `deploy_application` | `true` | **Non** | Détermine si la charge de travail Kubernetes est déployée. Définissez sur false pour provisionner uniquement l'infrastructure. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active Vertical Pod Autoscaling pour l'ajustement automatique des requêtes de CPU et de mémoire. |
| `container_image_source` | `"custom"` | **Non** | Détermine l'origine de l'image de conteneur. 'prebuilt' ou 'custom'. |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pod. (ex. 1) |
| `max_instance_count` | `5` | Oui | Nombre maximal de réplicas de pod. (ex. 5) |
| `container_image` | `""` | Oui | URI de l'image déployée sur GKE. Laissez vide pour utiliser l'image compilée ou l'image par défaut. |
| `container_port` | `8080` | Oui | Port TCP sur lequel Miniflux écoute à l'intérieur du conteneur. Le point d'entrée cloud définit LISTEN_ADDR=0.0.0.0:8080 (sur GKE, la variable d'environnement PORT n'est PAS injectée, elle revient donc à 8080) — le port du conteneur (container_port) et les sondes Kubernetes (K8s) DOIVENT par conséquent être configurés sur 8080, sous peine de voir les sondes cibler un port inactif et le pod ne jamais passer à l'état Ready (Prêt) bien que l'application soit saine. |
| `container_resources` | voir `variables.tf` | Oui | Limites et requêtes de CPU/mémoire pour le conteneur Miniflux. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pour la réponse d'un pod backend. (par ex., 300) |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP pour le backend du Service Kubernetes. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image du conteneur depuis son registre source vers Artifact Registry. Toujours vrai pour Miniflux (image de Docker Hub). |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un sidecar Cloud SQL Auth Proxy pour les connexions PostgreSQL. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin pour le socket Unix Cloud SQL Auth Proxy. (par ex., '/cloudsql') |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués à la ressource Service Kubernetes. |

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

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods, 2/2 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Attendu : le HPA affiche `2/5` et deux pods s'exécutent. Les colonnes de ressources affichent les tailles que vous avez définies (Autopilot peut arrondir une taille à la valeur autorisée) : les pods sont remplacés par la nouvelle taille. *Lu à partir du code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.*

#### Pour aller plus loin {#explore-further-2}

- **Démontrer la protection du plan (plan guard) :** définissez `enable_vertical_pod_autoscaling = true` tout en activant `min_instance_count = 2`. La mise à jour échoue au plan avec le message *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : l'apply réussit, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` affiche **No resources found**.
- **Image préconstruite :** `container_image_source = "prebuilt"` avec un `container_image` vide fait échouer le plan — essayez-le pour voir le message. Une véritable image préconstruite doit écouter sur `container_port` et répondre au chemin de la sonde, sinon le déploiement n'atteint jamais l'état Ready.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` sont applicables **uniquement à la création** sur un déploiement en cours d'exécution : apply vert, pas de diff, aucun changement.
- Sur Autopilot, vous payez pour les **requêtes**. Laisser les requêtes non définies les rend égales aux limites.
- `max_instance_count` × les connexions à la base de données par pod doit rester inférieur à la limite `max_connections` de Cloud SQL.

#### Remarques spécifiques au module {#module-specific-notes}

- **Plusieurs réplicas fonctionnent sans risque pour l'actualisation des flux.** Chaque pod Miniflux exécute le planificateur de flux, mais le cycle du 16-09-2026 a montré, d'après le binaire, que chacun revendique les flux avec `FOR UPDATE SKIP
  LOCKED`, de sorte que les réplicas se partagent la charge au lieu de récupérer chaque flux plusieurs fois. Un scale-out sous charge ne pose donc aucun problème ; aucun souci n'a été observé avec cinq réplicas actifs.
- **Gardez `min_instance_count` à 1 ou plus.** Le planificateur ne s'exécute que tant qu'un pod tourne (sur GKE, le module socle impose de toute façon un minimum d'un réplica).
- **Mises à niveau lors d'un scale-out.** Miniflux exécute des migrations à chaque démarrage sans verrou de base de données, si bien que deux nouveaux pods démarrant en même temps sur une nouvelle version peuvent entrer en concurrence pour migrer. Le cycle du 16-09-2026 a qualifié ce comportement de rare et d'auto-réparateur ; c'est l'une des raisons de procéder aux mises à niveau avec un seul réplica.
- `container_image_source = "custom"` (la valeur par défaut) build l'image avec le point d'entrée de ce module, qui est le seul moyen de transformer les variables `DB_*` de la plateforme en `DATABASE_URL` pour Miniflux et de définir `BASE_URL`. `"prebuilt"` déploie `container_image` **sans** ce point d'entrée, ce qui fait que Miniflux ne reçoit aucune chaîne de connexion pour la base de données créée par le module — conservez `custom`. Non testé sur ce module ; cela découle de l'image et du point d'entrée.
- `container_port` doit rester `8080` : le point d'entrée fait écouter Miniflux sur le port 8080 (la plateforme n'injecte aucun `PORT` sur GKE), et sur ce module, ce champ définit également le port utilisé par les sondes et le Service. Toute autre valeur les redirigerait vers un port où rien n'écoute.
- La valeur par défaut de 2 vCPU / 4 GiB est généreuse pour un lecteur de flux. Autopilot facture les requêtes, qui correspondent aux limites lorsqu'elles ne sont pas définies, c'est donc la taille que vous payez ; réduisez-la si possible. Les pods sont remplacés par la nouvelle taille (voir ci-dessus).

#### Rétablir {#revert-2}

```hcl
min_instance_count = 1
max_instance_count = 5
timeout_seconds    = 300
container_resources = { cpu_limit = "2000m", memory_limit = "4Gi" }   # the module default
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
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques injectées dans le conteneur Miniflux. (ex. &#123; NGINX_SERVER_NAME = "_" }) |
| `secret_environment_variables` | `{}` | Oui | Références Secret Manager injectées en tant que variables d'environnement. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Oui | Planning de rotation des secrets. (par ex., '2592000s' pour 30 jours) |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création ou la mise à jour d'un secret. (par ex., 30) |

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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/healthcheck"   # sentinel replaced with the service URL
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

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<a-b-c-d>.nip.io/healthcheck / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/healthcheck
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Un pod qui est `2/2 Running` constitue en soi un indice ici : un `secretKeyRef` introuvable empêche un pod de démarrer. Le propre `ADMIN_PASSWORD` du module arrive de la même manière que `LAB_API_KEY` — depuis Secret Manager via le `$PREFIX-secrets` synchronisé.

Miniflux se configure entièrement par le biais de variables d'environnement ; ce groupe constitue donc également la méthode pour l'ajuster — par exemple `POLLING_FREQUENCY` (minutes entre les vérifications de flux) ou `LOG_LEVEL = "debug"`, qui est à l'origine de la ligne `Starting background scheduler...` du planificateur lors du cycle du 16-09-2026. Les valeurs que vous indiquez pour `DATABASE_URL`, `BASE_URL`, `LISTEN_ADDR`, `RUN_MIGRATIONS` ou `CREATE_ADMIN` prévalent sur celles du point d'entrée ; ne les modifiez donc pas à moins de savoir ce que vous faites.

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes s'effectue environ toutes les **120 s**, donc en ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom avec un double soulignement (`LAB__KEY`) et observez le rejet de la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait aucune rotation — il planifie uniquement des notifications.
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

> **Objectif :** isoler l'espace de noms Miniflux avec une NetworkPolicy et ajuster le timing d'arrêt et de déploiement, tout en maintenant le fonctionnement du chemin de la Gateway.

**Ce que vous allez faire :** activer la segmentation réseau ; prouver que Miniflux parvient toujours à joindre Cloud SQL et que le chemin de la Gateway fonctionne encore ; ajuster le délai de grâce et le délai d'expiration du déploiement.
**Durée :** 25 min · **Coût :** aucun · **Prérequis / configuration externe :** Multi-Cluster Services nécessite un fleet enregistré ; le service mesh nécessite Cloud Service Mesh — tous deux sont optionnels et ne sont pas requis pour ce lab.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Oui | Active Multi-Cluster Services (MCS) pour l'application. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **Non** | Active l'injection du service mesh Istio pour l'espace de noms de l'application. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de Service Kubernetes. |
| `workload_type` | `null` | **Non** | Type de charge de travail Kubernetes. (par ex., 'Deployment' ou 'StatefulSet') |
| `termination_grace_period_seconds` | `60` | Oui | Secondes pendant lesquelles Kubernetes attend après l'envoi de SIGTERM avant de terminer de force le conteneur. (par ex., 60) |
| `enable_network_segmentation` | `false` | **No** | Crée des ressources NetworkPolicy Kubernetes pour restreindre le trafic entre les pods. |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE. Laissez vide pour une découverte automatique. |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes pour l'application. Laissez vide pour une génération automatique. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site avec ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `session_affinity` | `"ClientIP"` | Oui | Mode d'affinité de session pour le Service Kubernetes. |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes pendant lesquelles Terraform attend que le déploiement Kubernetes se termine. (ex. : 1800) |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de lancer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 60      # let in-flight requests finish
deployment_timeout               = 2400    # first boots and big images take time
session_affinity                 = "ClientIP"
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Crée une NetworkPolicy ; le modèle de pod est modifié, ce qui provoque le redéploiement progressif de Miniflux (RollingUpdate — sans coupure). 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `Odoo_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# Miniflux still reaches the database through the proxy, and the Gateway path still works
curl -s "${URL}/healthcheck"; echo                                                  # OK (checks the database)
kubectl exec -n "$NS" "$WL" -c "$APP" -- wget -q -O - http://127.0.0.1:8080/healthcheck; echo   # OK
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 60
```

La politique autorise le trafic au sein de l'espace de noms, depuis les plages d'adresses de l'équilibreur
de charge et des contrôles de santé de Google, le DNS, l'IP privée de l'instance Cloud SQL, le serveur NFS et Redis.

**La récupération de flux nécessite une sortie vers Internet.** La seule raison d'être de Miniflux est de récupérer les flux d'autres sites. Après l'apply, cliquez sur **Refresh** sur un flux et vérifiez son heure *Last checked* ; si les flux cessent de se mettre à jour alors que la segmentation est activée, examinez les règles de trafic sortant (egress) de la politique pour l'accès à Internet. Ce point n'a pas été testé sur ce module.

#### Pour aller plus loin {#explore-further-4}

- Démarrez un pod jetable dans un autre espace de noms et tentez de joindre Miniflux directement — la connexion doit expirer :
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/healthcheck`.
- Examinez les règles de sortie (egress) et notez que la règle Cloud SQL cible la véritable IP privée de l'instance.

#### Points de vigilance {#watch-out-for-4}

- `gke_cluster_name` et `namespace_name` ne tolèrent pas les modifications sans redéploiement : les changer délocalise
  l'application (et recrée la Gateway ainsi que son IP réservée). Si vous deviez les fixer, fixez-les aux
  valeurs dérivées visibles aujourd'hui (`$CLUSTER`, `$NS`).
- `deployment_strategy` **est** transmis au module socle, bien que sa description sur le formulaire indique "Not referenced". Laissé vide, il est déduit comme étant `RollingUpdate` car NFS est désactivé, ce qui convient à Miniflux : deux pods se chevauchent brièvement et partagent la base de données en toute sécurité. Vérifiez le résultat avec `kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}'`.
- Activer `configure_service_mesh` ou `enable_multi_cluster_service` sans la fonctionnalité
  de plateforme sous-jacente fait échouer l'apply ou ne produit aucun effet utile.

#### Rétablir {#revert-4}

`enable_network_segmentation = false`, `termination_grace_period_seconds = 60`, `deployment_timeout = 1800`, `session_affinity = "ClientIP"` (les valeurs par défaut du module).

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** Attribuer à chaque réplica son propre disque de blocs persistant en faisant passer la charge de travail à un StatefulSet, et prouver que les données survivent au remplacement d'un pod.

**Vous allez :** convertir le Deployment en un StatefulSet avec un PVC HDD de 10 GiB · ajouter un Service sans tête (headless) · écrire un fichier marqueur, supprimer le pod et relire le marqueur depuis le pod de remplacement.
**Temps :** 35 min · **Coût :** un disque persistant standard de 10 GiB par réplica (conservé jusqu'à sa suppression) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **Non** | Active les modèles de PVC dans la spécification du StatefulSet. Par défaut, utilise la logique intégrée du module lorsqu'il est nul. |
| `stateful_pvc_size` | `"10Gi"` | Yes | Taille de stockage pour chaque PVC de StatefulSet. (par ex. '20Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **Non** | Chemin à l'intérieur du pod où le PVC par pod est monté. (par ex., '/var/lib/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass pour les PVC du StatefulSet. (par ex., 'standard-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un Service Kubernetes sans tête (headless) pour des entrées DNS stables. Par défaut, utilise la logique intégrée du module lorsqu'il est nul. |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre de création des pods dans le StatefulSet. Par défaut à 'OrderedReady' lorsqu'il est nul. |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet. Par défaut, utilise la logique intégrée du module lorsqu'il est nul. |
| `stateful_fs_group` | `0` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Définissez sur 0 pour ne pas le définir. |

Miniflux n'en a pas besoin : le cycle du 09-09-2026 a examiné le conteneur après la récupération d'un flux actif et a constaté que Miniflux n'écrivait aucun fichier nulle part — tout réside dans PostgreSQL. Le lab monte un disque sur un chemin distinct pour illustrer le mécanisme.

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
stateful_fs_group              = 1000            # Miniflux runs as uid 65534; any non-zero GID makes the PVC group-writable
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Le formulaire prévient : `workload_type` et `stateful_pvc_enabled` ne peuvent pas être mis à jour en toute sécurité. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une courte interruption. ~10 minutes. Ensuite :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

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
curl -s "$URL/healthcheck"; echo                 # OK, still serving
```

#### Pour aller plus loin {#explore-further-5}

- Avec NFS activé (Lab 13), définissez `stateful_pvc_mount_path` sur le même chemin que `nfs_mount_path` : le plan échoue — *"A container cannot mount two volumes at one path."*
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue en même temps que les paramètres de taille et de chemin associés s'ils sont manquants.
- Augmentez `min_instance_count` à 2 : un deuxième pod `$SERVICE-1` ne démarre qu'après que `-0` est Ready (`OrderedReady`) et obtient son **propre** PVC `data-$SERVICE-1` — le stockage par pod n'est pas un stockage partagé (utilisez NFS, Lab 13, pour cela).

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
| `quota_cpu_requests` | `""` | Oui | Requêtes de CPU totales autorisées sur l'ensemble des pods de l'espace de noms. |
| `quota_cpu_limits` | `""` | Oui | Limites de CPU totales autorisées sur l'ensemble des pods de l'espace de noms. |
| `quota_memory_requests` | `""` | Yes | Total des demandes de mémoire autorisées sur l'ensemble des réplas (doit utiliser un suffixe binaire, par ex. '4Gi'). |
| `quota_memory_limits` | `""` | Yes | Total des limites de mémoire autorisées sur l'ensemble des réplas (doit utiliser un suffixe binaire, par ex. '8Gi'). |

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_resource_quota = true
quota_cpu_requests    = "4"       # >= 2x what the app + sidecar + jobs request,
quota_cpu_limits      = "8"       # so a surge pod or a Job can still be admitted
quota_memory_requests = "8Gi"     # binary suffix: "8Gi", never "8"
quota_memory_limits   = "16Gi"
```

Ce module n'expose que les quatre champs de CPU/mémoire ; les limites sur le nombre d'objets (pods, services, PVCs) ne figurent pas sur son formulaire. Dimensionnez le quota de mémoire pour la limite par défaut de 4 GiB de Miniflux : une mise à jour progressive exécute brièvement un second pod, le quota doit donc pouvoir en accueillir au moins deux.

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.cpu, limits.memory
```

Attendu : `Used` indique le ou les pods en cours d'exécution — l'application et le sidecar proxy — bien en deçà de `Hard`.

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
| `enable_pod_disruption_budget` | `true` | Yes | Crée un objet Kubernetes PodDisruptionBudget pour limiter l'indisponibilité simultanée des réplas. |
| `pdb_min_available` | `"1"` | Yes | Nombre minimal de réplas disponibles lors de perturbations volontaires (par ex. '1', '50%'). |
| `enable_topology_spread` | `false` | Yes | Ajoute des contraintes TopologySpreadConstraints pour répartir uniformément les réplas entre les zones. |
| `topology_spread_strict` | `false` | Yes | Si défini sur true, utilise 'DoNotSchedule' lorsque whenUnsatisfiable est rencontré. |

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

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

#### Pour aller plus loin {#explore-further-7}

- Définissez `pdb_min_available = "50%"` avec `min_instance_count = 1` : `ALLOWED DISRUPTIONS` vaut `0` — 50 % d'un réplica arrondi à l'unité donne un, de sorte qu'un seul pod ne peut jamais être évincé volontairement.
- Définissez `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant chaque réplica bloquerait définitivement le drainage des nœuds.
- `topology_spread_strict = true` avec deux réplicas se planifie généralement encore sur Autopilot ; avec plus de réplicas que de zones, surveillez les événements `FailedScheduling`.

#### Points de vigilance {#watch-out-for-7}

- Un PDB dont le minimum est égal au nombre de réplicas bloque tout drainage et toute mise à niveau de GKE. Prévoyez une marge.
- `pdb_min_available = "1"` sur un réplica unique n'autorise aucune interruption. Le module ignore le PDB uniquement lorsque `max_instance_count` est égal à 1 — et les valeurs par défaut de Miniflux sont `min 1` / `max 5`, si bien que **la configuration de base dispose déjà d'un PDB qui n'autorise aucune interruption volontaire tant que le HPA maintient un réplica**. Vérifiez-le avec `kubectl get pdb "$PREFIX-pdb" -n "$NS"` (`ALLOWED DISRUPTIONS 0`). Les vidages de nœuds (node drains) attendent alors sa libération ; conservez `min_instance_count = 2`, ou acceptez que GKE finisse par contourner le budget lors des mises à niveau.

#### Rétablir {#revert-7}

```hcl
min_instance_count     = 1
max_instance_count     = 5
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
| `health_check_config` | see `variables.tf` | Yes | Configuration de la sonde de vivacité. |
| `startup_probe_config` | see `variables.tf` | Yes | Configuration de la sonde de démarrage. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité (uptime check). |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup probe) Kubernetes pour Miniflux. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness probe) Kubernetes pour Miniflux. |

**Quels champs de sonde sont actifs sur ce module.** Le wrapper transmet `startup_probe` et
`liveness_probe` à la configuration de Miniflux, et le socle construit la sonde de démarrage du pod
à partir du premier et sa sonde de vivacité à partir du second. Il met également en miroir la sonde de vivacité dans
la sonde de disponibilité **et** le champ `HealthCheckPolicy` du Gateway. `startup_probe_config` et
`health_check_config` figurent dans le formulaire dans le même groupe mais ne sont **pas** utilisés ici. Les deux sondes actives
utilisent par défaut HTTP `/`, la page de connexion de Miniflux — un 200 littéral, dont le test de santé
du Gateway a besoin. `/healthcheck` est l'alternative conçue spécifiquement à cet effet et vérifie également la base de données.

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
startup_probe = {
  enabled = true, type = "HTTP", path = "/healthcheck"
  initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30
}
liveness_probe = {
  enabled = true, type = "HTTP", path = "/healthcheck"   # must return a literal 200
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 20, failure_threshold = 3
}
uptime_check_config = {
  enabled        = true
  path           = "/healthcheck"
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

**Mise à jour**. Le modèle de pod change (un rollout), le `HealthCheckPolicy` suit le nouveau
chemin de vivacité, et un test de disponibilité et une règle d'alerte sont créés. ~5–8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: path /healthcheck, initialDelaySeconds 30, periodSeconds 20, failureThreshold 3
# startup:            path /healthcheck, periodSeconds 10, failureThreshold 30
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /healthcheck

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /healthcheck   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"          # 200 — the Gateway still routes
```

Après quelques minutes, **Monitoring → Uptime checks** montre que le test réussit depuis plusieurs régions.

#### Pour aller plus loin {#explore-further-8}

- Définissez `health_check_config = { enabled = true, path = "/nope" }` et faites un apply : les sondes sur le pod
  ne changent pas — ce champ n'est pas utilisé sur ce module. Définissez ensuite le même chemin sur
  `liveness_probe` à la place : kubelet redémarre le conteneur toutes les `failure_threshold ×
  period_seconds`, les redémarrages augmentent, et comme le test de santé du Gateway suit le même chemin, le
  site devient `503`. Rétablissez rapidement.

#### Points de vigilance {#watch-out-for-8}

- Un chemin de sonde qui renvoie 3xx ou 204 satisfait kubelet mais échoue au test de santé du Gateway,
  lequel requiert un 200 littéral — et le Gateway est activé par défaut ici.
- `/healthcheck` échoue lorsque la base de données est injoignable, une sonde de vivacité sur ce chemin redémarre donc
  Miniflux lors d'une panne de base de données ; `/` ne le fait pas. Choisissez en connaissance de cause.
- Un test de disponibilité n'est créé que lorsque l'endpoint dispose d'un hôte public stable — le Gateway
  en fournit un par défaut. Les clés non déclarées sur l'objet (par exemple `period` au lieu de
  `check_interval`) sont ignorées sans erreur.

#### Rétablir {#revert-8}

```hcl
startup_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 60, timeout_seconds = 10, period_seconds = 15, failure_threshold = 30
}
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs de configuration ponctuelle dans un ordre contrôlé, un CronJob planifié, et un service compagnon que l'application atteint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'init (avec remplacement équivalent du job `db-init` par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un sidecar `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Temps :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Jobs Kubernetes à exécuter avant le démarrage de l'application. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND le job (wait_for_completion), et sa valeur par défaut ici est false, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe plutôt qu'après la réussite de ce dernier — les deux pods s'exécutent alors simultanément. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les init jobs y s'achèvent avant que le Service ne soit créé. |
| `cron_jobs` | `[]` | Yes | Tâches de cluster planifiées. |
| `additional_services` | `[]` | **Non** | Services GKE sidecars ou d'assistance déployés aux côtés de Miniflux. La suppression d'une entrée dotée d'un persistent_volume supprime ce disque ainsi que ses données. |

**Quelles sont les valeurs par défaut.** La configuration de Miniflux fournit toujours
un job, `db-init` (`postgres:15-alpine`, exécutant son `db-init.sh`) : il crée le rôle, la
base de données et l'extension `hstore` s'ils sont absents, et Terraform l'attend
(`execute_on_apply = true`). Il n'y a pas de job de migration : Miniflux migre son schéma au démarrage.
Les jobs que vous listez s'exécutent en parallèle ; un job nommé `db-init` le remplace.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
initialization_jobs = [
  {                                   # optional: replaces the built-in db-init with an equal job
    name             = "db-init"
    image            = "postgres:15-alpine"
    script_path      = "../Miniflux_Common/scripts/db-init.sh"
    timeout_seconds  = 600
    max_retries      = 3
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

Un chemin relatif `script_path` se résout à côté du module socle, ce qui explique pourquoi l'entrée
reformulée commence par `../Miniflux_Common` ; il s'agit du même script que celui utilisé par défaut.

#### Étape 2 — Appliquer {#step-2--apply-9}

**Mise à jour**. De nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, et un déploiement progressif (rollout) de l'application (qui gagne `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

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
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'wget -q -O - "$NGINX_URL" | head -c 60'; echo
# <!DOCTYPE html>...   (the Miniflux image has BusyBox wget, not python3)
```

#### Pour aller plus loin {#explore-further-9}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son paramètre `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` amène Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Les jobs répertoriés dans `initialization_jobs` s'exécutent **en plus** du job intégré `db-init`. Un job portant le même nom **remplace** le job intégré, il doit donc effectuer le même travail.
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans modification laisse les jobs terminés tranquilles.
- Les pods compagnons comptent pour une ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []      # back to the Miniflux default (db-init only)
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
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur Cloud Build pour le déploiement automatique depuis GitHub. |
| `github_repository_url` | `""` | Yes | URL HTTPS complète du dépôt GitHub. |
| `github_token` | `""` | Oui | Token d'accès personnel GitHub pour l'authentification Cloud Build. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Configuration avancée des déclencheurs — branches, fichiers, etc. |
| `enable_cloud_deploy` | `false` | **No** | Bascule la CI/CD vers un pipeline Cloud Deploy géré. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Étapes du pipeline de promotion Cloud Deploy. La suppression d'une étape de la liste entraîne la suppression de la base de données et des buckets associés à cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les examine et que la politique du projet exige des attestation (attestations). Ces deux éléments sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` est listé dans l'Annexe mais **ce wrapper ne le transmet pas**, de sorte que
la valeur par défaut du socle, `ALWAYS_ALLOW` (chaque image s'exécute), s'applique toujours.

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update** (le formulaire avertit que l'opération n'est pas update-safe). Attendez-vous à ce que l'attestateur, la note (note) et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images sont refusées uniquement lorsque la politique du projet exige des attestation **et** que le cluster examine les images. Ces deux paramètres sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), puis s'appliquent à l'ensemble des pods du cluster.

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

- Un mode d'évaluation plus strict (`REQUIRE_ATTESTATION`, `ALWAYS_DENY`) ne peut pas être choisi depuis ce module, car `binauthz_evaluation_mode` n'est pas transmis. Le durcissement manuel de la politique du projet affecte chaque charge de travail du projet — voir *Attention à*.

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

> **Objectif :** Monter le partage NFS partagé, prouver que les fichiers qu'il contient surviennent au remplacement d'un pod, et comprendre pourquoi Miniflux le désactive.

**Vous allez :** activer le partage sur un chemin de lab · écrire, redémarrer, lire · voir la stratégie de mise à jour changer · le désactiver à nouveau.
**Temps :** 20 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le déploiement. Par défaut à FALSE : Miniflux n'a besoin d'aucun volume persistant. C'est un unique binaire Go qui conserve les flux, les entrées, le contenu des entrées et les favicons dans PostgreSQL, et qui associe les pièces jointes par un LIEN plutôt qu'en les téléchargeant — il n'y a pas de stockage de pièces jointes. Vérifié en direct le 09/09/2026 : après s'être abonné à un vrai flux, avoir récupéré 30 entrées et servi le favicon, le partage monté contenait 0 entrée et `find / -xdev -newermt '-10 minutes' -type f` a montré que l'application n'avait écrit AUCUN fichier en dehors de /proc, /sys et /tmp. Ne l'activez que si vous ajoutez un sidecar ou un job qui a réellement besoin d'un stockage partagé. |
| `nfs_mount_path` | `"/opt/miniflux/storage"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. (par ex., '/opt/miniflux/storage') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Nom du volume pour le montage NFS. |
| `nfs_instance_name` | `""` | **No** | Nom d'une VM GCE NFS existante. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**Pourquoi NFS est désactivé.** La session du 09/09/2026 a déployé Miniflux avec le partage activé (la valeur par défaut à l'époque),
a récupéré un flux en direct et a trouvé **0 fichier** sur le partage et aucun fichier écrit ailleurs dans le
conteneur : Miniflux conserve les flux, les entrées, le contenu et les favicons dans PostgreSQL et se contente de lier
les pièces jointes. La valeur par défaut a été modifiée à `false`. Ce lab active le partage uniquement pour illustrer
le mécanisme.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs      = true
nfs_mount_path  = "/srv/shared"        # a lab path; Miniflux writes nothing here
nfs_volume_name = "lab-nfs-vol"
```

Les deux autres champs de ce groupe, `nfs_instance_name` et `nfs_instance_base_name`, permettent de choisir
le serveur NFS : une machine virtuelle existante par son nom, ou le nom de base pour celle que le module crée lorsqu'aucune n'est
trouvée. Sur une fondation `Services_GCP`, laissez-les vides pour utiliser la machine virtuelle NFS partagée.

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour** (attention : `enable_nfs` ne gère pas les mises à jour en toute sécurité). Le modèle de pod change, et avec NFS monté, la stratégie déduite devient `Recreate`, de sorte que le pod est arrêté avant le démarrage de son remplacement — un court intervalle. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

# Strategy and the NFS server
kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'   # Recreate
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # REDIS empty: Redis is off
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

#### Pour aller plus loin {#explore-further-11}

- Définir `enable_redis = true` tout en définissant `enable_nfs = false` et sans `redis_host` : le plan échoue, car l'hôte Redis par défaut **est** le serveur NFS. Des valeurs `NFS_SERVER_IP` et `REDIS_HOST` égales signifient que le NFS est indispensable (load-bearing), même si le partage est vide.
- Après le retour arrière, la stratégie déduite redevient `RollingUpdate` — vérifiez `.spec.strategy.type`.

#### Points de vigilance {#watch-out-for-11}

- Montez le partage là où l'application **écrit réellement**. Un montage au mauvais chemin vous donne un partage sain et vide tandis que les données restent sur le disque éphémère du pod — seule une séquence écriture–redémarrage–lecture le prouve.
- Les stockages basés sur des verrous (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; utilisez un disque par pod (Lab 7) pour ceux-ci.

#### Rétablir {#revert-11}

```hcl
enable_nfs      = false
nfs_mount_path  = "/opt/miniflux/storage"
nfs_volume_name = "nfs-data-volume"
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lorsque le déploiement est
supprimé. (`/opt/miniflux/storage`, le chemin de montage par défaut, n'est pas un répertoire utilisé par Miniflux.)

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur d'application non-root et le chiffrer à l'aide d'une clé gérée par le client (CMEK).

**Vous allez :** créer un bucket `assets` avec versionnage · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage du bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | voir `variables.tf` | **No** | Configurations des buckets Cloud Storage. |
| `gcs_volumes` | `[]` | **No** | Volumes GCS Fuse montés via CSI dans le conteneur. |
| `manage_storage_kms_iam` | `false` | **No** | Si défini sur true, active le chiffrement CMEK sur les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK sur le dépôt Artifact Registry. |
| `max_images_to_retain` | `7` | Yes | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. (par ex., 7) |
| `delete_untagged_images` | `true` | Yes | Supprime automatiquement les images sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement basé sur un socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas (vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à 30 jours, la valeur par défaut de Services_GCP). |
| `image_retention_days` | `30` | Yes | Nombre de jours après lesquels les images peuvent être supprimées d'Artifact Registry. (par ex., 30) REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé en mode intégré (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de 30 fixée par Services_GCP. |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },            # restate the module default, or gcs-<SERVICE>-data is DELETED
  { name_suffix = "assets", versioning_enabled = true },   # -> gs://gcs-<SERVICE>-assets
]
gcs_volumes = [{
  name       = "assets"                # matches name_suffix, so bucket_name is derived
  mount_path = "/srv/gcs"
  readonly   = false
  # mount_options REPLACES the defaults, so restate them; uid/gid make the mount
  # writable by Miniflux's non-root user (the image runs as uid 65534)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=65534", "gid=65534", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne résistent pas aux mises à jour). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le sidecar Fuse. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket**, et ne pas simplement réussir dans le conteneur — la dernière commande le prouve. `id` affiche l'uid 65534 : `kubectl exec` s'exécute ici en tant qu'utilisateur de l'image, cette écriture constitue donc un véritable test des options `uid`/`gid`.

Miniflux n'utilise aucun des deux buckets — le bucket par défaut `data` créé par le module reste vide. Le montage illustre le mécanisme.

#### Pour aller plus loin {#explore-further-12}

- Supprimez les options `uid`/`gid`/mode et relancez. Sur un Deployment, le montage appartient alors à root et le processus uid-65534 obtient généralement `Permission denied` — le pilote GKE Fuse ne définit pas de propriétaire inscriptible par défaut pour les utilisateurs non root. (Sur un StatefulSet avec `stateful_fs_group` configuré, le fsGroup le rend inscriptible par le groupe à la place — c'est ainsi que cela fonctionnait lors des tests sur le module de référence.)
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` **ne** tolère **pas** la mise à jour et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **ainsi que son contenu**.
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

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** Voir exactement quelles variables Redis le module injecte, avec et sans mot de passe, et pourquoi Miniflux n'en a pas besoin.

**Vous allez :** changer le port Redis · configurer `redis_auth` et voir `REDIS_URL` disparaître et `REDIS_AUTH` apparaître en tant que secret.
**Temps :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** NFS activé (Lab 13) ou un `redis_host` personnel — l'hôte Redis par défaut est le serveur NFS. Miniflux n'ayant pas de client Redis, ce lab se limite à inspecter la configuration injectée.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | Oui | Active Redis. Miniflux stocke tout son état dans PostgreSQL et n'utilise pas Redis, laissez donc sur false. |
| `redis_host` | `""` | Yes | Nom d'hôte ou adresse IP du serveur Redis. Laissez vide pour utiliser l'IP du serveur NFS. |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis. (par ex., '6379') |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si non requis. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se trouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true
redis_port   = "6380"                      # visible change in the pod env
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Le secret explicite est mis à jour et le pod est redémarré (rolling). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

Comparez avec la ligne de base, où `REDIS_URL=redis://<nfs-ip>:6379` était présent et `REDIS_AUTH` absent.

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = false` : toutes les variables `REDIS_*` disparaissent. C'est le bon paramètre pour les applications qui n'utilisent pas Redis.
- Pointez `redis_host` vers l'adresse IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`) pour utiliser un Redis géré.

#### Points de vigilance {#watch-out-for-13}

- Une application qui lit `REDIS_URL` doit le construire elle-même une fois que `redis_auth` est défini, car le module cesse de composer une URL plutôt que d'y intégrer le mot de passe.
- Pointer `redis_host` vers une adresse inexistante se déploie correctement et l'échec ne se produit qu'au sein de l'application. Lorsque la segmentation réseau (Lab 6) est activée, la NetworkPolicy autorise le trafic sortant (egress) vers l'hôte Redis configuré.
- Miniflux ne lit aucune de ces variables ; conservez `enable_redis = false` pour les déploiements réels.

#### Rétablir {#revert-13}

```hcl
redis_port = "6379"
redis_auth = ""
```

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** trouver l'identité de base de données de Miniflux, exposer sa connexion sous des noms de variables d'environnement supplémentaires, voir quels paramètres de base de données sont inertes et faire pivoter son mot de passe sans perturber Miniflux.

**Vous allez :** ajouter des alias `MYAPP_DB_*` ; prouver que `application_database_name`/`user` sont inertes ; activer la rotation automatique et exécuter une rotation de bout en bout.
**Temps :** 40 min · **Coût :** faible (un job Cloud Run et un déclencheur Eventarc pour la rotation) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL. Miniflux nécessite PostgreSQL 15+. (p. ex., 'POSTGRES_15') |
| `application_database_name` | `"miniflux"` | Oui | Nom de la base de données PostgreSQL pour Miniflux. (p. ex., 'miniflux') REMARQUE : cette valeur ne nomme PAS la base de données. Les deux modules socles dérivent le nom réel de la base de données du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservé pour compatibilité et INERT : le modifier ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"miniflux"` | Oui | Utilisateur PostgreSQL pour Miniflux. (p. ex., 'miniflux') REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux modules socles dérivent l'utilisateur réel du NOM DE SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé pour compatibilité et INERT : le modifier ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Plage valide : 16-64. (par ex. 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc pas de retour arrière. Chaque connexion à la base de données échoue alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier apply. |
| `enable_postgres_extensions` | `false` | Oui | Active l'installation d'extensions PostgreSQL après le provisionnement. |
| `postgres_extensions` | `[]` | Yes | Liste des extensions PostgreSQL à installer. |
| `enable_mysql_plugins` | `false` | Oui | Active les plugins MySQL. Non utilisé par Miniflux (PostgreSQL uniquement). |
| `mysql_plugins` | `[]` | Oui | Plugins MySQL. Non utilisé par Miniflux. |
| `enable_auto_password_rotation` | `false` | Yes | Active la rotation automatique du mot de passe de l'utilisateur de la base de données. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après la rotation du mot de passe avant de redémarrer les pods GKE. (ex. : 90) |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le mot de passe de la base de données. |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le port de la base de données. |

#### Étape 1 — Configurer {#step-1--configure-14}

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

Miniflux ne lit aucun des alias — son point d'entrée construit `DATABASE_URL` à partir des noms
standards `DB_*` — ils n'illustrent donc que le mécanisme. La seule extension de Miniflux, `hstore`, est installée par
son propre job `db-init`, `enable_postgres_extensions` n'est donc pas nécessaire ; les champs MySQL ne s'appliquent pas.

#### Étape 2 — Appliquer {#step-2--apply-14}

**Update**. Le pod effectue son redémarrage progressif (roll) avec les nouvelles variables d'environnement ; le job de rotation `<service>-pw-rotator`, un répartiteur et le déclencheur Eventarc `<service>-pw-rot-trigger` sont créés. 8 à 15 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `Odoo_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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

Faites maintenant pivoter le mot de passe pour de vrai, puis faites-le prendre en compte par Miniflux :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)"   # note the latest version
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)"   # new ENABLED version, old DISABLED

sleep 150   # the Secret Manager -> Kubernetes Secret sync rotates about every 120 s
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
curl -s "$URL/healthcheck"; echo        # OK — the restarted pod connects with the new password
```

Le point d'entrée a placé le nouveau mot de passe dans `DATABASE_URL` au démarrage du pod redémarré ;
`/healthcheck` ne répond `OK` que lorsque Miniflux peut joindre sa base de données.

#### Pour aller plus loin {#explore-further-14}

- `database_type = "NONE"` avec `enable_cloudsql_volume = true` fait échouer le plan — lisez l'erreur,
  mais n'appliquez pas de `NONE` fonctionnel : Miniflux ne prend en charge que PostgreSQL.

#### Points de vigilance {#watch-out-for-14}

- **Redémarrer après une rotation.** Le pod en cours conserve le mot de passe avec lequel il a démarré ; dès que l'ancien
  mot de passe est désactivé, les nouvelles connexions à la base de données issues de ce pod peuvent échouer jusqu'à son redémarrage.
- **Ne modifiez pas `database_password_length` sur un déploiement en cours d'exécution.** Cela écrit un nouveau mot de passe dans Secret Manager tandis que la base de données conserve l'ancien, et l'ancienne version du secret est détruite — les connexions à la base de données échouent jusqu'à ce que le job de configuration de la base de données soit réexécuté (Tâche 3). La rotation est la méthode recommandée pour changer le mot de passe.
- La rotation concerne uniquement le mot de passe de la **base de données**. Le secret de mot de passe `admin` est utilisé une seule fois pour créer le compte ; modifiez le mot de passe administrateur directement dans Miniflux.
- Sur GKE, chaque variable d'hôte de base de données, y compris `DB_IP` et l'alias d'hôte, se résout en `127.0.0.1`
  (le proxy).

#### Rétablir {#revert-14}

`application_database_name = "miniflux"`, `application_database_user = "miniflux"`,
`enable_auto_password_rotation = false` (le job et le déclencheur sont supprimés ; le mot de passe actuel
reste valide), les cinq éléments de `db_*_env_var_name` à `""`.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** Programmer l'export de la base de données, effectuer une sauvegarde à la demande et savoir en restaurer une.

**Ce que vous allez faire :** modifier la planification et la rétention du CronJob de sauvegarde · lancer un export immédiat et retrouver le fichier dans le bucket de sauvegarde · comprendre ce qu'implique une restauration.
**Temps :** 25 min · **Coût :** faible (stockage dans le bucket de sauvegarde) · **Prérequis / configuration externe :** aucun. Une restauration (étape 4) nécessite un second déploiement.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Planification Cron pour les sauvegardes automatisées de la base de données. (par ex., '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde (par exemple 7). |
| `enable_backup_import` | `false` | **Non** | Exécute le job d'import `<SERVICE>-db-import`, en restaurant `backup_file` dans une base de données **vide**. L'opération est refusée si la base de données contient déjà des tables. Nécessite une base de données et un `backup_file` (vérifications au moment de la planification). |
| `backup_source` | `"gcs"` | Yes | Laisser sur `gcs` : sur GKE, l'importation lit exclusivement le bucket des sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde. |
| `backup_file` | `"backup.sql"` | Yes | Nom du fichier de sauvegarde à restaurer, dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, pas une URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'importation. Utilisé uniquement lorsque enable_backup_import est à true. (par ex., 'backup.sql', '2024-01-15-dump.sql.gz') |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mise à jour**. La planification du CronJob et le paramètre de rétention du job de sauvegarde sont mis à jour sur place. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"    # a new backup-<time>.tar.gz
```

**Ce que contient l'exportation :** tout ce que Miniflux conserve — utilisateurs, flux, catégories, entrées avec
leur contenu, état lu/favori, favicons, intégrations et clés API. Miniflux ne possède pas de fichiers
en dehors de la base de données, l'exportation constitue donc une sauvegarde complète de l'application.

#### Étape 4 — Une restauration, si vous en avez besoin {#step-4--a-restore-if-you-need-one}

Une sauvegarde ne peut être restaurée que dans une base de données **vide** ; sur un site qui contient déjà des données, l'importation s'arrête et ne modifie rien. Restaurez donc dans un nouveau déploiement et conservez l'ancien jusqu'à ce que vous ayez vérifié le résultat.

1. Recherchez le fichier de sauvegarde le plus récent : `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Créez un deuxième déploiement avec **un autre `application_name`**, le `application_version` de l'ancien
   site et `deploy_application = false`. Cela crée la base de données vide et le bucket de sauvegardes, mais ne
   lance pas Miniflux. Une version plus récente fonctionne également : Miniflux effectue une migration ascendante au démarrage.
3. Copiez le fichier d'un bucket à l'autre. `<NEW_SERVICE>` est le nom de service du nouveau
   déploiement :
   `gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"`
4. Mettez à jour le nouveau déploiement. Le job `<NEW_SERVICE>-db-import` restaure la sauvegarde avant que Miniflux ne démarre :

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Connectez-vous avec un compte de l' **ancien** site et vérifiez vos flux ainsi que vos entrées lues et favorites. Les mots de passe de l'ancien site s'appliquent, de même que celui de l'administrateur ; le mot de passe du secret du nouveau site ne s'applique pas.
6. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour. Les données restaurées sont conservées.

*Ces étapes sont déduites du code ; la restauration n'a pas été exécutée sur Miniflux.*

#### Pour aller plus loin {#explore-further-15}

- Téléchargez l'export (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) et listez son contenu (`tar tzf <file>`) : `database.sql`.
- Miniflux peut également exporter vos abonnements au format OPML (**Settings → Export**), une petite liste de flux portable, sans les entrées.
- Essayez `enable_backup_import = true` avec `backup_file = ""` : le plan échoue.

#### Points de vigilance {#watch-out-for-15}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour.
- L'export contient les hachages de mots de passe des utilisateurs et les clés API. Traitez le bucket de sauvegarde comme sensible.
- Supprimez votre Job manuel ensuite : `kubectl delete job lab-export-now -n "$NS"`.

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
| `enable_custom_sql_scripts` | `false` | **Non** |Exécute des scripts SQL personnalisés à partir d'un bucket GCS. |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL personnalisés. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin pour les scripts SQL dans le bucket GCS. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur root de la base de données. |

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

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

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

> **Objectif :** comprendre l'équilibreur de charge Gateway API derrière lequel Miniflux s'exécute déjà, le déplacer vers votre propre domaine si vous en avez un, et contrôler son IP statique.

**Vous allez :** inspecter la Gateway, le certificat et la sonde de santé créés par le socle · voir que l'adresse `BASE_URL` de Miniflux suit l'adresse publique · basculer éventuellement sur votre propre domaine · apprendre ce que fait le renommage de l'IP statique.
**Temps :** 30 min · **Coût :** un équilibreur de charge d'application externe global et une IP statique globale — qui font déjà partie du socle · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la capacité de créer un enregistrement `A` DNS si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Tags réseau appliqués aux nœuds et pods GKE. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster décide des tags de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Provisionne un Ingress Kubernetes pour le routage de domaine personnalisé. |
| `application_domains` | `[]` | **Non** | Noms de domaine personnalisés pour l'Ingress. |
| `reserve_static_ip` | `true` | Oui | Provisionne une adresse IP externe statique globale pour l'équilibreur de charge. |
| `static_ip_name` | `""` | **Non** | Nom de l'adresse IP statique. Laissez vide pour une génération automatique. |

#### Étape 1 — Configurer {#step-1--configure-17}

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

**Ce sont les valeurs par défaut de Miniflux : le socle s'exécute déjà derrière la Gateway** (Tâche 1, étape 3). L'application de ces paramètres ne change donc rien. Utilisez ce lab pour inspecter la Gateway, puis soit la déplacer vers votre propre domaine (`application_domains = ["rss.example.com"]`, puis un enregistrement `A` pointant vers l'IP de la Gateway), soit, dans la section *Explore further*, lire ce que sa désactivation entraînerait.

#### Étape 2 — Appliquer {#step-2--apply-17}

Uniquement si vous définissez un domaine : **Update** (avertissement : `application_domains` n'est pas sécurisé pour les mises à jour). La Gateway `$PREFIX-gateway`, le routage HTTPRoute, `HealthCheckPolicy`, `GCPBackendPolicy` et l'IP globale `$SERVICE-gateway-ip` existent déjà ; un certificat pour votre domaine est ajouté et le pod redémarre avec la nouvelle URL de service. Environ 10 minutes, puis jusqu'à une heure pour le certificat.

#### Étape 3 — Vérifier {#step-3--verify-17}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE

# The Gateway health check mirrors liveness_probe (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /

curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"                    # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'tr "\0" "\n" < /proc/1/environ | grep -E "^(GKE_SERVICE_URL|BASE_URL)="'
# both https://<a-b-c-d>.nip.io (or your domain)
```

Miniflux construit des liens absolus — et détermine si ses cookies sont réservés à HTTPS — à partir de `BASE_URL`, que le point d'entrée copie depuis l'URL de service injectée par la plateforme. L'URL de service changeant lorsque l'adresse publique change, le pod est redémarré avec la nouvelle valeur.

#### Pour aller plus loin {#explore-further-17}

- **Confirmez qu'il n'y a pas de deuxième porte.** `kubectl get svc "$SERVICE" -n "$NS"` affiche `ClusterIP`
  avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé sous la forme
  `ClusterIP`, de sorte que rien n'atteint les pods autour d'IAP ou de Cloud Armor. L'élément `NodePort` n'est pas converti
  et ses ports de nœud ne se trouvent pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- **Désactiver la Gateway** (`enable_custom_domain = false`) transforme le Service en un vrai `LoadBalancer` doté de sa propre IP régionale sur HTTP en clair (port 80), et `BASE_URL` change avec lui — non testé dans ce module.
- **Renommage de l'IP statique (non sécurisé pour les mises à jour) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat et nouveau `BASE_URL` pour Miniflux.

#### Points de vigilance {#watch-out-for-17}

- Le changement d'adresse publique déplace l'URL de Miniflux ; les bookmarklets, les clients API et les lecteurs mobiles configurés avec l'ancienne adresse cessent de fonctionner.
- Utilisez la forme en **tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points se résout également mais n'a pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers
  l'IP de la passerelle.

#### Rétablir {#revert-17}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
```

Supprimez tous les enregistrements DNS que vous avez créés.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la Gateway · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée réussir.
**Temps :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[External setup required]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; la Gateway active (elle l'est par défaut : `enable_custom_domain = true`) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les gardes de l'étape 2 (vérification au moment du plan) se déclenchent sans celle-ci.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Active Identity-Aware Proxy pour l'authentification des identités Google. |
| `iap_authorized_users` | `[]` | Yes | Utilisateurs autorisés à accéder via l'IAP. (ex. : ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups auxquels l'accès est accordé via IAP. |
| `iap_oauth_client_id` | `""` | Yes | ID client OAuth 2.0 pour le service backend IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_oauth_client_secret` | `""` | Yes | Secret client OAuth 2.0 pour IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_support_email` | `""` | Yes | Email de support affiché sur l'écran de consentement OAuth pour IAP. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → OAuth consent screen** (APIs et services → Écran de consentement OAuth) : configurez-le (type *Internal* (Interne) si votre projet se trouve dans une organisation, sinon *External* (Externe)), avec votre e-mail de support.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID** (APIs et services → Identifiants → Créer des identifiants → ID client OAuth), type **Web application** (Application Web). Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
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

Testez d'abord **sans** l'ID/le secret client : le plan échoue avec le message *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* (Lorsque enable_iap est vrai, iap_oauth_client_id et iap_oauth_client_secret doivent tous deux être fournis. Sans identifiants, l'IAP est désactivée silencieusement et l'application est exposée sans authentification.) — ainsi que la vérification associée pour une identité autorisée. Renseignez-les ensuite et cliquez sur **Update** (Mettre à jour). Comptez environ 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous atteignez la propre page de connexion de Miniflux — IAP est une barrière supplémentaire, les comptes Miniflux s'appliquent toujours. Un utilisateur ne figurant pas sur la liste voit s'afficher une page d'accès refusé d'IAP.

#### Pour aller plus loin {#explore-further-18}

- **Clients de lecture de flux et API.** Avec IAP activé, les applications mobiles et autres clients qui appellent l'API de Miniflux avec une clé API sont bloqués au niveau de la connexion Google, car ils ne peuvent pas la mener à bien. Utilisez IAP pour les déploiements exclusivement accessibles via un navigateur.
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

`curl` vers `https://$HOST/` renvoie à nouveau 200. Supprimez le client OAuth dans la console si vous n'en avez plus besoin.

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément ce que fait `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor sur la Gateway exécutée par le socle · trouver la règle associée au service backend de la Gateway · observer les sondes SQLi/XSS passer du code 200 au code 403 · activer le CDN hors bande.
**Temps :** 35 min (propagation des règles ~5 à 10 min) · **Coût :** une politique Cloud Armor (frais mensuels + par règle) et l'équilibreur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Associe une règle de sécurité Cloud Armor au backend de l'Ingress GKE. |
| `admin_ip_ranges` | `[]` | Yes | Plages CIDR IP autorisées pour l'accès administratif. |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune politique n'est associée. |
| `enable_cdn` | `false` | Yes | Active Cloud CDN sur le backend GKE Ingress. |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Update** (avertissement : `enable_cloud_armor` n'est pas sécurisé pour les mises à jour). La Gateway existe déjà, seule la politique est donc créée et associée. Environ 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-19}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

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

#### Pour aller plus loin {#explore-further-19}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/healthcheck"; done | sort | uniq -c`) — dès que la règle basée sur le débit se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles WAF.

#### Points de vigilance {#watch-out-for-19}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre du module est toujours associée.
- Armor ne protège que la Gateway. Une IP L4 externe restante sur le Service (section *Pour aller plus loin* du Lab 19) n'est pas protégée.
- Un paramètre CDN ajouté hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors de la réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-19}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La stratégie est détachée et supprimée. La Gateway est conservée, car `enable_custom_domain = true` est la valeur par défaut du module.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Temps :** 15 min · **Coût :** volume de Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Yes | Applique les périmètres VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Yes | Plages CIDR des sous-réseaux VPC pour le niveau d'accès VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si vrai, les violations VPC-SC sont consignées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Yes | ID d'organisation GCP pour la règle VPC-SC Access Context Manager. |
| `enable_audit_logging` | `false` | **No** | Active Cloud Audit Logs détaillés pour tous les services GCP. |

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

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

curl -s "$URL/" >/dev/null             # generate a secret read on the next pod start, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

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

3. **Mettez à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; une nouvelle image est construite et les pods sont remplacés (Recreate tant que le NFS est monté, attendez-vous donc à une courte interruption).

4. **Redémarrez les pods** pour prendre en compte les secrets renouvelés ou une image repoussée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # init jobs, db-export, your cron jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Relancez un job de configuration de base de données** (par exemple après un changement manuel de mot de passe) en le recréant à partir de sa définition :

   ```bash
   kubectl get job "$SERVICE-db-create" -n "$NS" -o json \
     | python3 -c "import json,sys; j=json.load(sys.stdin); m=j['metadata']; [m.pop(k,None) for k in ('uid','resourceVersion','creationTimestamp','managedFields','ownerReferences')]; m['name']+='-rerun'; s=j['spec']; s.pop('selector',None); s['template']['metadata'].get('labels',{}).pop('controller-uid',None); s['template']['metadata'].get('labels',{}).pop('batch.kubernetes.io/controller-uid',None); j.pop('status',None); print(json.dumps(j))" \
     | kubectl apply -f -
   kubectl logs -n "$NS" job/"$SERVICE"-db-create-rerun --all-containers | tail -5
   kubectl delete job "$SERVICE-db-create-rerun" -n "$NS"
   ```

7. **Inspectez la base de données** — l'instance partagée utilise une adresse IP privée, vérifiez-la donc du point de vue de l'application elle-même plutôt qu'en vous connectant depuis votre poste de travail :

   ```bash
   curl -s "$URL/healthcheck"; echo                              # OK when Miniflux reaches its database
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep "${SERVICE//-/_}"
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Miniflux's own log, after the entrypoint lines
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="miniflux"` pour l'application uniquement, ou `severity>=ERROR` en cas d'échec.

2. **Surveillance** — avec `support_users` défini (Lab 2), ouvrez **Monitoring → Dashboards → Miniflux - GKE Dashboard**, et examinez **Alerting → Policies** (utilisation du CPU et de la mémoire, ainsi que votre alerte du Lab 10) et **Uptime checks** (Lab 10). La page **Kubernetes Engine → Workloads** affiche le nombre de pods, de processeurs, de mémoire et de redémarrages par pod.

3. **Vue de l'équilibreur de charge** — une fois la Gateway active (labs 19 à 21), **Network services → Load balancing** affiche le taux de requête, la latence et l'état des serveurs backend, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance observés lorsque ce module a été testé groupe par groupe sur un projet réel.

- **L'apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son état en empruntant l'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Les versions précédentes considéraient cela comme « pas de cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan** avec le message *"Cluster '…' was discovered … but its status could not be read"* (Le cluster '…' a été découvert… mais son état n'a pas pu être lu) et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'autorisation d'emprunt d'identité ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` est un **arrêt par la sonde** (probe kill), et non un manque de mémoire (out-of-memory, qui signale `OOMKilled`). Vérifiez que le chemin de la sonde renvoie un 200 littéral au niveau du pod (tâche 2, étape 3).
- **`/healthcheck` renvoie une erreur, ou Miniflux s'arrête au démarrage :** lisez les lignes du point d'entrée (`kubectl logs … | grep cloud-entrypoint` — sur GKE, le chemin de la base de données doit être `loopback proxy TCP (127.0.0.1:5432)`), puis vérifiez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les Jobs `db-create`/`db-init` ont réussi, et que `$PREFIX-secrets` existe. Si la segmentation réseau est activée (Lab 6), vérifiez la règle Cloud SQL de la NetworkPolicy. Après une rotation de mot de passe, redémarrez les pods (Lab 16).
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

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône **Trash** (**Delete**). Delete lance `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé : la charge de travail et l'espace de noms Kubernetes, la base de données et l'utilisateur, les secrets Secret Manager, les buckets GCS, les jobs Kubernetes, la passerelle et les adresses IP statiques, la règle Cloud Armor et les objets de surveillance. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne sont pas supprimées ici.

**Ce que laissent les labs de fonctionnalités — supprimez-les vous-même :**

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées/inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 18 | Votre bucket SQL étagé et toutes les tables créées par vos scripts | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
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

### Notes spécifiques à Miniflux {#miniflux-specific-notes}

- **Jour 2 (Day-2) :** la base de données représente l'intégralité de l'état de Miniflux, l'export de la base de données (Lab 17) constitue donc une sauvegarde complète. `latest` désigne la version testée `2.3.7` ; pour effectuer une mise à niveau, définissez le tag exact de la version plus récente (Lab 3). Après un rebuild sous un tag inchangé, exécutez `kubectl rollout restart "$WL" -n "$NS"` — rien d'autre ne redémarre les pods. Conservez au moins un réplica : les flux ne se rafraîchissent que lorsqu'un pod Miniflux est en cours d'exécution.
- **Dépannage — les flux ne se mettent plus à jour :** Miniflux vérifie les flux toutes les `POLLING_FREQUENCY`
  minutes (60 par défaut) depuis son propre processus. Définissez `LOG_LEVEL = "debug"` (lab 5) pour voir
  `Starting background scheduler...` et les lignes de l'worker ; au niveau par défaut, leur absence
  ne signifie rien. Si la segmentation réseau est activée (lab 6), vérifiez que la règle autorise le pod à
  atteindre les sites de flux.
- **Dépannage — un redémarrage juste après un déploiement :** lisez les lignes du point d'entrée. `Database
  endpoint is reachable.` doit précéder le transfert ; `not reachable after 90s; continuing
  anyway` signifie que le sidecar proxy ne s'est pas lancé à temps, et Miniflux va s'arrêter puis redémarrer.
- **Dépannage — Gateway 503 avec un pod Ready :** le chemin de vivacité ne renvoie plus un
  200 littéral (lab 10) ; `/` est la valeur sûre.
- **Dépannage — impossible de se connecter en tant qu'admin :** le mot de passe se trouve dans `$ADMIN_SECRET` et n'est appliqué
  qu'à la première création du compte ; si quelqu'un l'a modifié dans Miniflux, le secret est
  obsolète.
- **Suppression :** la suppression du déploiement supprime la base de données Miniflux avec tous ses flux et entrées.
  Exportez un fichier OPML ou effectuez d'abord un export de la base de données si vous souhaitez les conserver.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Décrit l'objectif du module. |
| `module_documentation` | see `variables.tf` | **No** | URL de la documentation du module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Spécifie les services du module. |
| `credit_cost` | `175` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Détermine si ce module est visible par tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `container_build_config` | see `variables.tf` | Yes | Dockerfile/Context pour les builds personnalisés. Non référencé — contrôlé par le module Common. |
| `resource_creator_identity` | see `variables.tf` | Yes | Email du compte de service utilisé pour créer les ressources. |
| `impersonation_service_account` | `""` | Yes | Compte de service à usurper (emprunt d'identité) lors de l'appel des API GCP à partir de scripts shell. |
| `network_name` | `""` | Yes | Nom du réseau VPC. Laissez vide pour une découverte automatique. Non référencé dans ce module. |
| `gke_cluster_selection_mode` | `"primary"` | Yes | Stratégie de choix du cluster cible. Non référencé dans ce module. |
| `quota_max_pods` | `""` | Yes | Nombre maximal de pods autorisés dans l'espace de noms. Non référencé dans ce module. |
| `quota_max_services` | `""` | Yes | Nombre maximal de Services Kubernetes dans l'espace de noms. Non référencé dans ce module. |
| `quota_max_pvcs` | `""` | Yes | Nombre maximal de PVC dans l'espace de noms. Non référencé dans ce module. |
| `sql_instance_name` | `""` | **No** | Nom d'une instance Cloud SQL existante. Laissez vide pour la découverte automatique. Non référencé dans ce module. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Nom de base pour l'instance Cloud SQL intégrée (inline). Non référencé dans ce module. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | CIDR pour le sous-réseau GKE intégré (inline). Non référencé dans ce module. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Mode d'application pour Binary Authorization. Non transmis par ce wrapper, il n'a donc aucun effet (lab 12). |
| `backup_uri` | `""` | **Non** | Non utilisé : l'import lit backup_file, un nom de fichier brut dans le bucket de sauvegardes. Modifier cette valeur ne change rien ; elle est conservée pour que les configurations existantes puissent toujours être analysées. |
| `explicit_secret_values` | `{}` | Yes | Valeurs sensibles brutes à injecter directement dans les Secrets Kubernetes. Non référencé dans ce module. |
| `scripts_dir` | `""` | Yes | Chemin vers le répertoire des scripts. Dérivé de module.miniflux_app.path et transmis au module socle. |
| `elasticsearch_url` | `""` | Yes | Point de terminaison HTTP Elasticsearch pour la recherche en texte intégral de Miniflux. Défini sur la sortie elasticsearch_endpoint de Elasticsearch_GKE (par exemple, 'http://10.0.0.20:9200'). Laissez vide pour désactiver Elasticsearch. |
| `elasticsearch_username` | `""` | Oui | Nom d'utilisateur pour l'authentification Elasticsearch. Laissez vide lorsque xpack.security.enabled est à false. |
| `ingress_settings` | `"all"` | Yes | Paramètres d'entrée (Ingress). Non référencé — l'ingress GKE est géré par enable_custom_domain. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Paramètre de sortie VPC (egress). Non référencé dans les modules GKE. |
| `display_name` | `"Miniflux"` | Yes | Nom d'affichage lisible par l'homme. Non référencé dans ce module GKE. |
| `description` | `"Miniflux RSS reader on GKE Autopilot"` | Yes | Description de l'application. Non référencée dans ce module GKE. |
| `elasticsearch_password_secret` | `""` | Oui | ID de secret Secret Manager contenant le mot de passe Elasticsearch (émis en tant qu'elasticsearch_password_secret_id par le module Elasticsearch). Lorsqu'il est défini, injecté sous forme de ELASTICSEARCH_PASSWORD et le socle accorde au compte de service de la charge de travail le rôle secretAccessor. Laissez vide pour un cluster non authentifié. |
| `cloud_sql_proxy_version` | `"2-alpine"` | Yes | Tag de l'image du sidecar proxy (mis en miroir dans Artifact Registry). |
| `gateway_backend_stage` | `"dev"` | Yes | Étape Cloud Deploy dont le Service est ciblé par le Gateway HTTPRoute. Une seule étape est desservie par le Gateway à la fois. La valeur par défaut 'dev' est l'étape que Terraform provisionne toujours lors du premier apply. Ignoré lorsque enable_cloud_deploy est false. (par ex., 'dev', 'staging', 'prod') |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend la fin du job de configuration de la base de données (db-create) avant d'avorter, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de rester suspendu jusqu'à l'expiration du délai d'attente global du build. Définissez-le au moins sur la durée d'exécution propre du job augmentée d'une marge. |
| `prereq_subnet_cidr_override` | `""` | **No** (Non) | Remplacement du sous-réseau VPC intégré. Intégré (inline) uniquement. |
| `prereq_gke_pod_cidr_override` | `""` | **No** | Remplacement de la plage de pods du cluster intégré. Intégré (inline) uniquement. |
| `prereq_gke_service_cidr_override` | `""` | **No** | Remplacement de la plage de services du cluster intégré. Intégré (inline) uniquement ; les trois remplacements doivent être définis ensemble (vérification au moment du plan). |
| `service_port` | `80` | Yes | Port exposé sur le Service Kubernetes (le port auquel les clients se connectent). Par défaut à 80 pour les applications HTTP standard. Définissez-le pour correspondre au port natif de l'application lorsque les clients doivent se connecter sur ce port spécifique. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reprend la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc sa modification n'a aucun effet ici. Valeur par défaut : une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré (inline). Intégré (inline) uniquement. |
| `job_active_deadline_seconds` | `3600` | Yes | Budget de temps réel pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non à partir du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, de sorte que le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le socle (Foundation) ; main.tf ne le transmet pas, donc la valeur par défaut propre à App_GKE s'applique - le même schéma inerte que job_execution_wait_timeout. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Acheminez les alertes de surveillance vers des personnes et apposez des libellés d'attribution des coûts sur chaque ressource, puis consultez le tableau de bord et les alertes qui s'affichent |
| Lab 3 — Identité de l'application | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms de ressources, et comprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime et mise à l'échelle | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et apprendre quels paramètres de runtime ne prennent effet qu'à la création |
| Lab 5 — Variables d'environnement et secrets | Injectez une configuration en clair et des secrets Secret Manager dans le pod, et observez les valeurs ayant l'apparence d'identifiants être automatiquement déplacées vers un Secret Kubernetes |
| Lab 6 — GKE Backend & Cluster | Isoler l'espace de noms Miniflux avec une NetworkPolicy, vérifier que Miniflux accède toujours à sa base de données et que la Gateway dessert toujours les requêtes, et ajuster les délais d'arrêt et de déploiement |
| Lab 7 — StatefulSet / PVC | Convertir la charge de travail en StatefulSet avec un disque persistant par pod et **prouver** le mécanisme avec une séquence écriture–redémarrage–lecture (Miniflux lui-même n'a pas besoin de disque) |
| Lab 8 — Quota de ressources | Plafonnez la consommation de l'espace de noms avec une ResourceQuota dimensionnée pour que les rolling updates continuent de fonctionner |
| Lab 9 — Fiabilité | Maintenez l'application disponible pendant les mises à niveau des nœuds avec un PodDisruptionBudget et répartissez les réplicas entre les zones |
| Lab 10 — Observability | Ajuster les sondes de vivacité de Miniflux (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité et une alerte personnalisée |
| Lab 11 — Workload Automation | Exécuter des jobs d'initialisation ordonnés autour de l'élément `db-init` de Miniflux, un CronJob planifié et un service auxiliaire que l'application atteint via une URL injectée |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la politique ; parcourez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Monter le partage NFS partagé, prouver que les fichiers survivent à un redémarrage, et comprendre pourquoi Miniflux le laisse désactivé |
| Lab 14 — Cloud Storage | Provisionnez un bucket, montez-le dans le pod avec GCS Fuse, écrivez-y en tant qu'utilisateur applicatif non root et chiffrez-le avec une clé CMEK |
| Lab 15 — Redis Cache | Découvrir quelles variables Redis le module injecte (Miniflux n'en lit aucune) et comment la définition d'un mot de passe les modifie |
| Lab 16 — Database Backend | Identifier l'identité de la base de données de Miniflux, voir quels paramètres de base de données sont inactifs, et exécuter une rotation automatique de mot de passe de bout en bout |
| Lab 17 — Backup & Maintenance | Programmer le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et voir ce qu'une restauration nécessite |
| Lab 18 — Scripts SQL personnalisés | Exécutez vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données de l'application |
| Lab 19 — Access & Networking | Inspecter l'équilibreur de charge Gateway API derrière lequel Miniflux s'exécute déjà, le déplacer vers votre propre domaine et contrôler son IP statique |
| Lab 20 — Identity-Aware Proxy | Exigez une connexion Google en amont de l'application avec IAP |
| Lab 21 — Cloud Armor et CDN | Attachez un WAF Cloud Armor qui bloque les injections SQL/XSS et limite le débit, et observez ce que `enable_cdn` fait et ne fait pas |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activez la journalisation d'audit du projet ; parcourez un périmètre de contrôles de service VPC en mode simulation (dry-run) |
