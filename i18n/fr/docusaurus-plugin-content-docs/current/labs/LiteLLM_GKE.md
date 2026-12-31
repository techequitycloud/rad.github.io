---
title: "LiteLLM sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez LiteLLM sur GKE Autopilot dans votre propre projet Google Cloud — mise en place guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/LiteLLM_GKE.md @ ce7fdd13 sha256:cd45b11fec91 -->

# LiteLLM sur GKE Autopilot — Guide de lab {#litellm-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/LiteLLM_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1–2) environ 45 à 60 minutes, dont la majeure partie passée à attendre le premier
déploiement et le certificat `nip.io` ; chaque lab de fonctionnalité 15 à 40 minutes ; chaque lab de bout en bout environ
9 à 10 heures.

LiteLLM est une passerelle IA open-source : une API compatible OpenAI placée devant de nombreux fournisseurs de modèles,
avec des clés virtuelles, des budgets par clé et par équipe, un suivi des dépenses et une interface d'administration. Le module **LiteLLM sur
GKE Autopilot** exécute le proxy LiteLLM en tant que Deployment Kubernetes sur le cluster GKE Autopilot partagé,
en écoute sur le port 4000, avec un sidecar Cloud SQL Auth Proxy vers Cloud SQL pour
PostgreSQL 15 et un équilibreur de charge Gateway API avec un certificat `nip.io` géré par Google en façade.
Les éléments spécifiques à LiteLLM proviennent de la configuration de l'application LiteLLM partagée : une image personnalisée construite à partir de la version `ghcr.io/berriai/litellm-database` désignée dans `application_version`
(par défaut `main-stable`) dont le script de démarrage construit
`DATABASE_URL` à partir des variables `DB_*` de la plateforme (en encodant le mot de passe pour l'URL) et définit l'URL de base publique de LiteLLM à partir de l'adresse de la Gateway ; le job `db-init` qui crée le rôle de base de données et la base de données ; `STORE_MODEL_IN_DB = true`, afin que les modèles soient gérés dans l'interface et stockés dans la base de données ;
ainsi que deux secrets générés, la clé principale (les identifiants administrateur) et la clé de sel (salt key, qui chiffre
les clés API des fournisseurs stockées dans la base de données). Tout le reste — réseau, secrets, jobs, sauvegardes,
sécurité et surveillance — provient du socle App_GKE. LiteLLM conserve tout son état dans
PostgreSQL.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités de routage
de LiteLLM. C'est plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez
les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1–2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, incluant
  la première connexion à l'interface d'administration et un appel à l'API avec la clé principale. Tout le monde effectue cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer LiteLLM avec les valeurs par défaut, y accéder en HTTPS, se connecter à l'interface d'administration, appeler l'API avec la clé principale et trouver toutes les ressources créées | 45–60 min | Base de référence | Aucun |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et attribuer des labels d'imputation des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générées | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Reconstruire LiteLLM avec un nouveau `application_version`, renommer ce que voient les opérateurs et comprendre ce que sélectionne la version | 15 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Mettre à l'échelle LiteLLM avec le HPA, comparer VPA et HPA, et observer le remplacement du pod suite à une modification CPU/mémoire | 30 min | Oui (plus de pods) | Aucun |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets Secret Manager (tels qu'une clé API de fournisseur) dans le pod, sans perdre les valeurs par défaut du module | 20 min | Négligeable | Aucun (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Configurer le Service Kubernetes (ports, affinité), la stratégie de déploiement et la période de grâce, puis restreindre l'espace de noms avec une NetworkPolicy sans interrompre le trafic | 30 min | Non | Le service mesh nécessite ASM (non disponible dans les projets gérés par RAD) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en StatefulSet avec un disque persistant par réplica (pod) et **prouver** la persistance avec une séquence écriture–redémarrage–lecture | 35 min | Oui (un disque de 10 Gio par pod) | Aucun |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Maintenir la passerelle disponible pendant les mises à niveau des nœuds grâce à un PodDisruptionBudget et deux réplicas | 20 min | Oui (un second pod) | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Lire les sondes de vivacité (liveness) et de disponibilité (readiness) de LiteLLM, comprendre comment le chemin de vivacité pilote la vérification de santé de la Gateway, et ajouter un test de disponibilité (uptime check) et une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Enchaîner vos propres jobs après le job `db-init` de LiteLLM, ajouter un CronJob planifié et un service connexe atteint par le pod de LiteLLM via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Activer le montage NFS partagé (que LiteLLM n'utilise pas lui-même), prouver que les fichiers qu'il contient survivent à un redémarrage, et observer le changement de stratégie de déploiement (rollout) | 20 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire des données et les chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucun |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Identifier les paramètres de base de données qui nomment réellement la base de LiteLLM, ajouter des alias de variables d'environnement et exécuter une véritable rotation de mot de passe | 40 min | Faible (job de rotation) | Aucun |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifier le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et identifier le fichier lu par une restauration | 25 min | Faible (bucket de sauvegarde) | Aucun |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données LiteLLM | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspecter l'équilibreur de charge Gateway API derrière lequel LiteLLM s'exécute déjà, le déplacer vers votre propre domaine et contrôler son IP statique | 30 min | Oui (LB global + IP, déjà dans la base de référence) | Domaine personnel optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google, restreinte à des utilisateurs ou groupes nommés, avant d'accéder à la passerelle, et observer l'impact sur les clients API | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor-cdn--redis-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les attaques SQLi/XSS et limite le débit, comprendre pourquoi le CDN ne convient pas à une passerelle, et identifier les variables Redis transmises à LiteLLM | 40 min | Oui (règle Armor, LB) | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployez LiteLLM depuis la plateforme RAD, accédez-y en HTTPS, connectez-vous à son interface d'administration, appelez son API et repérez chaque ressource qu'il provisionne.
- Modifier un groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en relisant l'objet Kubernetes, le job, le bucket, le secret ou la politique déployé.
- Reconnaître les paramètres affichés par ce module mais non utilisés, ainsi que ceux qui ne s'appliquent qu'au moment de la création de la charge de travail.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL,
  Filestore, Artifact Registry et les comptes de service partagés dont dépend ce
  module). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme
  détecte automatiquement s'il existe déjà dans le projet cible et
  le provisionne avant ce module si nécessaire (voir tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` complétés.
- Les droits IAM **Project Owner** (ou équivalent) sur le projet, afin de pouvoir lire les informations du cluster, de Cloud SQL,
  de Secret Manager et de Monitoring. `kubectl` nécessite au moins **Kubernetes Engine Developer**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifie ensuite à l'aide du bouton **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- Un **accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.
- **Pour router de véritables appels de modèles :** une clé API pour au moins un fournisseur de modèle (ajoutée dans LiteLLM, Tâche 2). Aucun des labs de fonctionnalités n'en nécessite une.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="litellm"            # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
export LOCATION="$REGION"
gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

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
export MASTER_SECRET=$(gcloud secrets list --project="$PROJECT" \
  --filter="name~$PREFIX AND name~litellm-master-key" --format="value(name)" --limit=1)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX  SQL=$INSTANCE"
```

`NS`, `SERVICE`, `PREFIX` et les noms de secrets sont vides tant que le premier déploiement n'est pas terminé ; relancez le bloc après la Tâche 1. La Tâche 1 ajoute `HOST` et `URL` (l'adresse HTTPS publique). Plusieurs labs ci-dessous ont été écrits pour le formulaire générique du socle et font référence à `LB_IP` ; sur ce module, l'équivalent est l'adresse de la Gateway, de sorte que la Tâche 1 y définit également `LB_IP`.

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

Ce que les valeurs par défaut vous offrent : un pod LiteLLM (2 vCPU / 2 Go) mis à l'échelle automatiquement de 1 à 3 pods par un HPA ; un Deployment avec la stratégie `RollingUpdate` (NFS est désactivé) ; un sidecar Cloud SQL Auth Proxy, afin que LiteLLM rejoigne PostgreSQL sur `127.0.0.1` ; une sonde de démarrage HTTP sur `/health/readiness` et une sonde de vivacité HTTP sur `/health/liveliness` ; une Gateway avec une IP globale réservée, un certificat géré par Google et un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; une base de données PostgreSQL et un utilisateur nommés d'après le service ; les secrets master-key, salt-key et database-password dans Secret Manager ; le bucket `gcs-<service>-backups` du socle ; un CronJob nocturne d'export de base de données ; et un PodDisruptionBudget. NFS et Redis sont désactivés.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **LiteLLM (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'onglet **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id` et laissez tout le reste sur sa valeur par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'a pas, puis compile l'image LiteLLM avec Cloud Build, crée les secrets, l'espace de noms, les Secret Kubernetes synchronisés depuis Secret Manager et les buckets, et exécute les jobs ponctuels : le job `db-create` du socle, puis le job `db-init` de LiteLLM. Enfin, elle crée le Deployment — au premier démarrage, LiteLLM applique son schéma Prisma avant de signaler qu'il est prêt — et la Gateway. Un premier déploiement prend environ **25 à 40 minutes**.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply tenant compte de Kubernetes ; attendez-vous à deux phases d'apply dans les logs.

3. Lorsque le déploiement indique un succès, relancez le bloc de variables shell depuis **Prerequisites** afin que `NS`, `SERVICE`, `PREFIX` et les noms de secrets soient renseignés, puis listez le contenu de l'espace de noms et trouvez l'adresse publique :

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "$URL"
   ```

   La Gateway est le seul point d'entrée public : lorsqu'elle est activée, le Service LiteLLM est créé en tant que `ClusterIP` bien que `service_type` ait pour valeur par défaut `LoadBalancer`, de sorte que rien ne peut contourner Cloud Armor (Lab 21). Une Gateway fraîchement créée peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé qu'elle est `PROGRAMMED`, et le certificat `nip.io` met typiquement 10 à 60 minutes pour devenir `ACTIVE` ; patientez avant de diagnostiquer quoi que ce soit.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |
| `project_id` | *(obligatoire)* | **No** | L'ID du projet Google Cloud dans lequel toutes les ressources du module sont déployées (par ex., 'my-project-123'). |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que LiteLLM est opérationnel via la Gateway et connecté à sa base de données :

   ```bash
   curl -s "$URL/health/liveliness"; echo                        # I'm alive!
   curl -s "$URL/health/readiness"; echo                         # JSON including "db":"connected"
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"        # 401: needs a key
   ```

   Ce sont les réponses enregistrées lors du test du 2026-09-12.

2. Vérifiez l'URL et les paramètres de base de données fournis à LiteLLM :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo GKE_SERVICE_URL=$GKE_SERVICE_URL; echo DB_HOST=$DB_HOST DB_NAME=$DB_NAME DB_USER=$DB_USER; echo STORE_MODEL_IN_DB=$STORE_MODEL_IN_DB'
   kubectl logs -n "$NS" "$WL" -c "$APP" | grep -E "DATABASE_URL constructed|PROXY_BASE_URL|Starting LiteLLM"
   ```

   Attendez-vous à `GKE_SERVICE_URL` = `https://<ip-with-dashes>.nip.io` (le même que `$URL`), `DB_HOST=127.0.0.1` (le sidecar proxy), `DB_NAME`/`DB_USER` égaux au nom du service avec des caractères soulignés, et `STORE_MODEL_IN_DB=true`. Le journal montre le script de démarrage construisant `DATABASE_URL` et `Set PROXY_BASE_URL from GKE_SERVICE_URL: https://…nip.io` : la valeur propre du module pour `PROXY_BASE_URL` est l'adresse interne au cluster, que le script remplace par l'adresse publique. `DATABASE_URL` ne se trouve pas dans la spécification du pod ; il est construit au démarrage avec le mot de passe encodé pour les URL.

3. Vérifiez le chemin de vivacité sur le pod, de la manière dont kubelet l'appelle :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- python3 -c \
  "import urllib.request as u; print(u.urlopen('http://127.0.0.1:4000/health/liveliness').status)"
   # 200
   ```

4. Appelez l'API avec la clé maître (master key), puis connectez-vous à l'interface d'administration :

   ```bash
   MASTER_KEY=$(gcloud secrets versions access latest --secret="$MASTER_SECRET" --project="$PROJECT")
   curl -s "$URL/v1/models" -H "Authorization: Bearer $MASTER_KEY"; echo
   ```

   La liste des modèles est vide lors d'un nouveau déploiement : le module ne configure aucun fournisseur, et avec `STORE_MODEL_IN_DB = true`, vous ajoutez des modèles dans l'interface d'administration. Ouvrez `$URL/ui` et connectez-vous. Le module ne définit ni `UI_USERNAME` ni `UI_PASSWORD`, de sorte que LiteLLM se replie sur sa valeur par défaut amont : nom d'utilisateur **`admin`**, mot de passe = la clé maître. La passerelle est publique derrière la Gateway ; c'est la clé maître qui la protège.

5. *(Facultatif, nécessite une clé de fournisseur.)* Dans l'interface d'administration, ouvrez **Models → Add Model**, choisissez un fournisseur et collez sa clé d'API ; LiteLLM la stocke dans la base de données, chiffrée avec la clé de sel (salt key). Créez ensuite une clé virtuelle dotée d'un budget :

   ```bash
   curl -s "$URL/key/generate" -H "Authorization: Bearer $MASTER_KEY" \
     -H "Content-Type: application/json" -d '{"max_budget": 1}'; echo
   ```

   Cette étape n'a pas été exécutée sur ce module pour le lab.

6. Voyez ce que la base de référence a également créé :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~litellm OR name~$SERVICE" --format="value(name)"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"
   ```

   **Ne faites jamais pivoter `LITELLM_SALT_KEY`.** Elle chiffre les clés API des fournisseurs stockées par LiteLLM dans la
   base de données ; une nouvelle clé de salage rend illisible chaque identifiant de modèle stocké. Faire pivoter la clé maître
   modifie la connexion administrateur et tous les appels qui l'utilisent.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms (namespace), un Deployment et un compartiment (bucket) **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs devant se voir accorder l'accès au projet Google Cloud, aux alertes de surveillance et aux notifications. |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module. (par ex., &#123; env = "prod", team = "ai" }) |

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

Attendu : les deux libellés sont présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `App_GKE Application - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/health/liveliness" >/dev/null; done`) pour voir les graphiques de requêtes et de CPU bouger.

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

> **Objectif :** versionner LiteLLM délibérément, renommer ce que voient les opérateurs et comprendre ce que la version sélectionne.

**Vous allez :** incrémenter `application_version` et observer un nouveau build et un nouveau déploiement · définir un nom d'affichage et une description · voir comment le tag sélectionne une version de LiteLLM.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"litellm"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le déploiement Kubernetes et les secrets Secret Manager. Doit être en minuscules et sans espaces. (par exemple, « litellm », « litellm-prod ») |
| `display_name` | `"LiteLLM AI Gateway"` | Oui | Nom lisible par l'homme pour l'application. Affiché dans l'interface utilisateur de la plateforme et les tableaux de bord de surveillance. (par exemple, « LiteLLM AI Gateway ») |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. (par ex., 'LiteLLM AI Gateway - Unified LLM API proxy') |
| `application_version` | `"main-stable"` | Oui | Tag de version appliqué à l'image conteneur et utilisé pour le suivi des déploiements. (par ex., 'main-stable', 'v1.74.0') |

**Ce que chaque paramètre fait réellement dans ce module.**

- `application_version` **choisit la version de LiteLLM**. Il s'agit du tag de l'image
  `ghcr.io/berriai/litellm-database` à partir de laquelle le build démarre, et du tag de l'image construite.
  Un tag qui n'existe pas provoque l'échec du build, et le site en cours d'exécution reste inchangé. Passer à
  une version plus récente peut mettre à niveau la base de données, ce qui ne peut pas être annulé sans sauvegarde. La valeur par défaut,
  `main-stable`, est un tag mobile : un nouveau build dessus peut apporter une version plus récente.
- `display_name` nomme le tableau de bord du déploiement (Lab 2) ; `description` est enregistré dans la
  configuration du module.

Ce lab utilise `v1.110.4`, un tag fixe qui correspondait à la même image que `main-stable` lors de la rédaction
de ce guide. `main-stable` est mobile, il est donc possible que votre déploiement exécute une version plus récente à présent (l'interface d'administration
affiche la version). Si c'est le cas, utilisez plutôt le tag de cette version : ne passez pas à une version plus ancienne. Effectuez
d'abord une sauvegarde (Lab 17).

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_version = "v1.110.4"                    # was "main-stable" — forces a new build and rollout
display_name        = "LiteLLM AI Gateway (lab)"
description         = "LiteLLM gateway — lab walkthrough"
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour**. Le changement de version lance Cloud Build (environ 3 à 5 minutes), puis les réplicas de pods sont remplacés
(`RollingUpdate` : un nouveau pod devient Ready avant qu'un ancien ne s'arrête).

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'   # …/litellm:v1.110.4
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
kubectl get pods -n "$NS" -l app="$APP"                                  # new pods, all containers Ready
curl -s "$URL/health/readiness"; echo                                   # database still connected
```

Vos modèles et vos clés sont préservés : ils résident dans Cloud SQL, et non dans le pod. Les pods utilisent
`imagePullPolicy: Always` pour les images personnalisées, de sorte qu'une image reconstruite sous un tag réutilisé est toujours
extraite.

#### Points de vigilance {#watch-out-for-1}

- **Une version plus récente peut mettre à niveau votre base de données.** LiteLLM applique ses propres migrations de base de données au
  démarrage, que ce soit pour une version `application_version` plus récente ou pour un nouveau build sur `main-stable`, qui est un tag mobile.
  Une mise à niveau ne peut pas être annulée sans sauvegarde, pensez donc à en faire une (Lab 17) avant toute modification.
- **Ne modifiez jamais `application_name` (ou `tenant_id`) après le premier déploiement.** Tous deux sont intégrés
  dans le nom de chaque ressource ; une modification crée un nouvel espace de noms, une nouvelle base de données et de nouveaux secrets — incluant une nouvelle
  clé de salage, ce qui rendrait les clés de fournisseur stockées inutilisables — et rend les anciens orphelins.

#### Rétablir {#revert-1}

```hcl
application_version = "main-stable"      # another build; it can bring a newer release
display_name        = "LiteLLM AI Gateway"
```

Restaurez également la valeur par défaut de `description`.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** Contrôler le nombre de pods en cours d'exécution et leur taille, choisir entre l'autoscaling horizontal (HPA) et vertical (VPA), et apprendre quels paramètres d'exécution ne sont appliqués que lors de la création de la charge de travail.

**Vous allez :** augmenter le seuil minimal et maximal du HPA et observer l'apparition d'un deuxième pod · allonger le délai d'expiration de l'équilibreur de charge · modifier la taille du pod et voir son remplacement · constater que le plan refuse un VPA avec un minimum supérieur à 1.
**Temps :** 30 min · **Coût :** chaque pod supplémentaire est facturé pour ses demandes de processeur/mémoire (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Définit sur true pour déployer l'infrastructure de l'application. Si défini sur false, seules les ressources partagées (secrets, stockage, IAM) sont créées sans déployer la charge de travail GKE proprement dite. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active l'autoscaling vertical de pods (VPA). Lorsqu'il est activé, le HPA basé sur le processeur/la mémoire est désactivé pour éviter les conflits. |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods à maintenir en permanence. Définissez sur 1 ou plus pour éviter les démarrages à froid du proxy LLM. (ex. : 1) |
| `max_instance_count` | `3` | Oui | Nombre maximal de réplicas de pods autorisés à s'exécuter simultanément. (ex. : 3) |
| `timeout_seconds` | `600` | Oui | Délai d'attente (timeout) des requêtes en secondes (0-3600). À augmenter pour les appels d'inférence LLM de longue durée. (ex. : 600) |
| `enable_cloudsql_volume` | `true` | Yes | Injecte un conteneur sidecar Cloud SQL Auth Proxy dans le pod GKE pour des connexions par socket Unix sécurisées vers Cloud SQL. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de GHCR. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Libellés personnalisés appliqués spécifiquement à la ressource Kubernetes Service. |
| `cpu_limit` | `"2000m"` | Oui | Limite de processeur (CPU) pour chaque instance de conteneur. (ex. : '2000m' pour 2 vCPU) |
| `memory_limit` | `"2Gi"` | Oui | Limite de mémoire pour chaque instance de conteneur. LiteLLM nécessite au moins 512Mi ; 2Gi sont recommandés pour la production. (ex. : '2Gi') |
| `container_port` | `4000` | Oui | Port TCP sur lequel LiteLLM écoute à l'intérieur du conteneur. La valeur par défaut est 4000. |

**Remarques spécifiques au module.** Sur ce module, `cpu_limit` et `memory_limit` sont les paramètres de taille réels ; ils parviennent au pod via la configuration de LiteLLM, et la variable
`container_resources` du socle (qui sert ici de câblage pour la plateforme) est ignorée. Conservez `memory_limit` à 2 Gio
ou plus : LiteLLM plante au démarrage en deçà de cette valeur (constaté sur la variante Cloud Run), même si la
description de cette variable indique 512 Mio. `container_port` doit rester `4000`, là où le
script de démarrage lance LiteLLM. LiteLLM réinitialise les budgets à partir d'un planificateur (scheduler) interne à chaque pod en cours d'exécution ;
sur GKE, le HPA ne descend jamais en dessous d'un pod, ce qui garantit que ce planificateur dispose toujours d'un pod pour s'exécuter.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
min_instance_count = 2          # HPA floor: a second pod starts
max_instance_count = 5          # HPA ceiling / cost cap
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
cpu_limit          = "3000m"   # the pod is replaced with this size (see Verify)
memory_limit       = "4Gi"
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

#### Pour aller plus loin {#explore-further-1}

- **Démontrer la protection du plan (plan guard) :** définissez `enable_vertical_pod_autoscaling = true` tout en activant `min_instance_count = 2`. La mise à jour échoue au plan avec le message *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : l'apply réussit, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` affiche **No resources found**.
- **Image préconstruite :** `container_image_source = "prebuilt"` avec un `container_image` vide fait échouer le plan — essayez-le pour voir le message. Une véritable image préconstruite doit écouter sur `container_port` et répondre au chemin de la sonde, sinon le déploiement n'atteint jamais l'état Ready.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` sont applicables **uniquement à la création** sur un déploiement en cours d'exécution : apply vert, pas de diff, aucun changement.
- Sur Autopilot, vous payez pour les **requêtes**. Laisser les requêtes non définies les rend égales aux limites.
- `max_instance_count` × les connexions à la base de données par pod doit rester inférieur à la limite `max_connections` de Cloud SQL.
- Les clés, les modèles et les dépenses sont partagés via la base de données, de sorte que les pods supplémentaires les partagent de manière cohérente. Les limites de taux de requêtes qui doivent s'appliquer à l'ensemble des pods relèvent de LiteLLM : l'amont recommande Redis pour cela (Lab 21). Non testé sur ce module.
- `timeout_seconds` est le délai d'attente (timeout) backend de l'équilibreur de charge ; les complétions en streaming de longue durée nécessitent qu'il soit supérieur à leur temps de réponse le plus long.

#### Rétablir {#revert-2}

```hcl
min_instance_count = 1
max_instance_count = 3
timeout_seconds    = 600
cpu_limit          = "2000m"
memory_limit       = "2Gi"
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
| `environment_variables` | voir `variables.tf` | Oui | Variables d'environnement statiques pour l'application. (ex. : &#123; LITELLM_LOG = "INFO", NUM_WORKERS = "1" }) |
| `secret_environment_variables` | `{}` | Oui | Variables d'environnement provenant de Secret Manager. Associez le nom de la variable d'environnement au nom du secret Secret Manager. (ex. : &#123; OPENAI_API_KEY = "ma-cle-openai" }) |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création d'un secret avant de continuer. (par ex. 30) |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation des secrets gérés par Secret Manager. Définissez sur null pour désactiver. (ex. : '2592000s') |

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant fait échouer le déploiement). Éinglez le réplica à votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Puis dans **Update** :

```hcl
environment_variables = {
  LITELLM_LOG   = "INFO"                    # restate the module's defaults: this map REPLACES them
  NUM_WORKERS   = "1"
  LAB_GROUP     = "5"                       # plain config, visible in the pod spec
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/health/liveliness"   # sentinel replaced with the service URL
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
# -> 5 / https://<a-b-c-d>.nip.io/health/liveliness / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/health/liveliness
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

LiteLLM ignore les variables `LAB_*` ; elles illustrent seulement le mécanisme. Les paramètres réels de LiteLLM se trouvent dans
les mêmes deux maps (tables associatives) — par exemple, une clé de fournisseur en tant que variable d'environnement
(`secret_environment_variables = { OPENAI_API_KEY = "<a secret you created>" }`) pour un modèle que vous
définissez afin qu'il la lise, ce qui constitue une alternative au stockage de la clé dans l'interface d'administration.

**Le paramètre `environment_variables` de ce module possède une valeur par défaut non vide** (`LITELLM_LOG = "INFO"`,
`NUM_WORKERS = "1"`). Une map que vous saisissez la remplace, vous devez donc redéfinir les deux, comme ci-dessus.

Un pod dont tous les conteneurs sont `Running` constitue en soi un indice ici : un `secretKeyRef` irrésoluble empêche un pod de démarrer.

#### Pour aller plus loin {#explore-further-2}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes s'effectue environ toutes les **120 s**, donc en ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom avec un double soulignement (`LAB__KEY`) et observez le rejet de la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait aucune rotation — il planifie uniquement des notifications.
- N'incluez pas `LITELLM_MASTER_KEY` ou `LITELLM_SALT_KEY` dans ces maps ; le module les injecte déjà depuis Secret Manager.
- Les valeurs mises à jour atteignent le Secret Kubernetes en ~2 minutes, mais n'atteignent le **pod** qu'en cas de redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = { LITELLM_LOG = "INFO", NUM_WORKERS = "1" }
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — Configuration du backend GKE (Groupe 6) {#lab-6--gke-backend-config-group-6}

> **Objectif :** Définir la manière dont la charge de travail est exposée dans le cluster et dont elle se déploie, et isoler l'espace de noms avec une NetworkPolicy sans couper le trafic légitime.

**Vous allez :** ajouter un second port de Service · commuter l'affinité de session · définir le délai de grâce (grace period) et le délai d'attente de déploiement (rollout timeout) · activer la segmentation réseau et prouver que l'application continue de servir et d'atteindre sa base de données et Redis.
**Durée :** 30 min · **Coût :** aucun · **Prérequis / configuration externe :** le maillage de services (service mesh) requiert Cloud Service Mesh sur le cluster et n'est pas disponible dans les projets gérés par RAD ; les CIDR `prereq_*` s'appliquent uniquement à un cluster intégré (et non au chemin du socle de ce lab).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `configure_service_mesh` | `false` | **No** | Active l'injection du service mesh Istio pour l'espace de noms de l'application. Nécessite Cloud Service Mesh sur le cluster. |
| `service_type` | `"LoadBalancer"` | **No** | Type de Service Kubernetes : 'ClusterIP' (interne uniquement), 'LoadBalancer' (accès externe) ou 'NodePort'. 'ClusterIP' seul ne rend pas le site interne : définissez également enable_custom_domain sur false et laissez enable_cdn et enable_cloud_armor désactivés. |
| `workload_type` | `null` | **No** | Type de charge de travail Kubernetes : 'Deployment' (sans état) ou 'StatefulSet' (avec état). |
| `termination_grace_period_seconds` | `30` | Yes | Nombre de secondes que Kubernetes attend après l'envoi de SIGTERM avant de terminer le conteneur de force. Plage valide : 0–3600. (ex. 30) |
| `enable_network_segmentation` | `false` | **No** | Active les NetworkPolicies Kubernetes pour la micro-segmentation, en restreignant le trafic de pod à pod au sein de l'espace de noms. |
| `gke_cluster_name` | `""` | **No** | Nom du cluster GKE dans lequel effectuer le déploiement. Laissez vide pour découvrir automatiquement un cluster géré par Services_GCP. (ex. 'gke-cluster-1') |
| `namespace_name` | `""` | **No** | Espace de noms Kubernetes dans lequel déployer les ressources de l'application. Laissez vide pour le générer automatiquement à partir de application_name et tenant_id. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site avec ses disques. Pour le déplacer, effectuez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `session_affinity` | `"ClientIP"` | Yes | Mode d'affinité de session pour le Service Kubernetes. Utilisez 'ClientIP' pour des sessions persistantes (sticky sessions) ou 'None' pour une répartition circulaire (round-robin). |
| `deployment_timeout` | `1800` | Yes | Nombre maximal de secondes que Terraform attend pour que le déploiement Kubernetes se termine. Augmentez cette valeur pour les clusters téléchargeant de grandes images. (ex. 1800) |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de lancer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
extra_service_ports = [{
  name        = "metrics"     # must be unique among the Service's ports
  port        = 9090          # TCP only: one L4 LB cannot mix TCP and UDP
  target_port = 4000          # LiteLLM has a single port
  protocol    = "TCP"
}]
session_affinity                 = "None"   # spread requests across pods
termination_grace_period_seconds = 45
deployment_timeout               = 1800
enable_network_segmentation      = true
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Mise à jour**. Le Service est mis à jour sur place, une NetworkPolicy est créée, et la modification du modèle de pod déclenche un déploiement. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{range .spec.ports[*]}{.name} {.port}->{.targetPort}/{.protocol}{"\n"}{end}{.spec.sessionAffinity}{"\n"}'
# http 80->4000/TCP, metrics 9090->4000/TCP, None

kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 45 RollingUpdate

# The policy did not cut anything off: external traffic through the Gateway still works
curl -s -o /dev/null -w "%{http_code}\n" "$URL/health/liveliness"     # 200
```

Vérifiez ensuite que `curl -s "$URL/health/readiness"` indique toujours que la base de données est connectée : cela prouve que le
pod atteint toujours Cloud SQL via le proxy. Le port supplémentaire concerne uniquement le Service (la Gateway
achemine le port 443 vers le port principal), et Redis est désactivé sur ce module sauf si vous l'avez activé dans
le lab 15.

La NetworkPolicy autorise explicitement les plages de l'équilibreur de charge et des sondes de santé, le trafic client sur le port du conteneur (un équilibreur de charge L4 préserve l'adresse IP du client), le DNS, HTTPS vers les Google APIs, l'accès sortant vers l'adresse IP privée réelle de Cloud SQL et vers l'hôte Redis.

#### Pour aller plus loin {#explore-further-3}

- Définissez `deployment_strategy = "Recreate"` et effectuez une montée de version : chaque ancien pod s'arrête avant qu'un nouveau ne démarre, il y a donc une coupure. La valeur par défaut de `RollingUpdate` est déduite car NFS est désactivé.
- `service_type` n'a aucun effet visible lorsque la Gateway est activée : le Service est créé de toute façon comme `ClusterIP` (lab 19). Atteignez-le directement avec `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`.
- `namespace_name = "lab-shared"` (sur un déploiement frais) place l'application dans un espace de noms que vous nommez ; `NS` et `SERVICE` diffèrent alors.

#### Points de vigilance {#watch-out-for-4}

- Activez la segmentation uniquement après avoir cartographié le trafic réel de l'application. Le module couvre la base de données, Redis, le DNS, les API Google et le LB ; tout le reste (une API tierce sur un port autre que 443, un autre espace de noms) est bloqué. Le fait que le HTTPS vers des fournisseurs de modèles non-Google soit autorisé ou non par la règle n'a pas été vérifié sur ce module — envoyez un accomplissement réel après l'avoir activé.
- `extra_service_ports` doit rester en TCP uniquement sur un Service LoadBalancer — mélanger l'UDP bloque définitivement le Service.
- `configure_service_mesh = true` dans un projet géré par RAD échoue lors de l'apply avec `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Rétablir {#revert-4}

```hcl
extra_service_ports              = []
session_affinity                 = "ClientIP"
termination_grace_period_seconds = 30
enable_network_segmentation      = false
```

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** Attribuer à chaque réplica son propre disque de blocs persistant en faisant passer la charge de travail à un StatefulSet, et prouver que les données survivent au remplacement d'un pod.

**Vous allez :** convertir le Deployment en un StatefulSet avec un PVC HDD de 10 GiB · ajouter un Service sans tête (headless) · écrire un fichier marqueur, supprimer le pod et relire le marqueur depuis le pod de remplacement.
**Temps :** 35 min · **Coût :** un disque persistant standard de 10 GiB par réplica (conservé jusqu'à sa suppression) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **No** | Active les réclamations de volume persistant (PVC) pour StatefulSet. Utilisé uniquement lorsque workload_type vaut 'StatefulSet'. |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille de stockage pour chaque PVC provisionné par le StatefulSet (par ex., « 20Gi »). |
| `stateful_pvc_mount_path` | `"/data"` | **Non** | Chemin du système de fichiers à l'intérieur de chaque conteneur de pod où le PVC par pod est monté (par ex., « /data »). |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | StorageClass Kubernetes utilisée pour provisionner les PVC du StatefulSet. (ex. 'standard-rwo') |
| `stateful_headless_service` | `null` | **Non** | Créer un service sans tête (headless) pour le StatefulSet afin de permettre des identités réseau stables. |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre dans lequel les pods sont créés, mis à jour et supprimés. Utilisez « OrderedReady » ou « Parallel ». |
| `stateful_update_strategy` | `null` | Yes | Stratégie de mise à jour pour le StatefulSet. Utilisez 'RollingUpdate' ou 'OnDelete'. |
| `stateful_fs_group` | `0` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Définissez sur 0 pour ne pas le définir. |

**Sur ce module, le PVC est un exercice de mécanisme uniquement.** LiteLLM conserve toutes ses données dans
PostgreSQL et n'écrit rien dans `/srv/appdata` ; le fichier marqueur ci-dessous est le vôtre.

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
stateful_fs_group              = 1000            # the LiteLLM image runs as root (USER root), so this is not needed to write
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
curl -s -o /dev/null -w "%{http_code}\n" "$URL/health/liveliness"   # 200: still serving
```

#### Pour aller plus loin {#explore-further-4}

- Avec NFS activé (lab 13), essayez `stateful_pvc_mount_path = "/mnt/nfs"` : le plan échoue — *"A container cannot mount two volumes at one path."* ("Un conteneur ne peut pas monter deux volumes sur un même chemin.")
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue en même temps que les paramètres de taille et de chemin associés s'ils sont manquants.
- Augmentez `min_instance_count` à 2 : un deuxième pod `$SERVICE-1` ne démarre qu'après que `-0` est Ready (`OrderedReady`) et obtient son **propre** PVC `data-$SERVICE-1` — le stockage par pod n'est pas un stockage partagé (utilisez NFS, Lab 13, pour cela).

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` ne s'applique qu'à la création sur un StatefulSet : le modifier ultérieurement applique un changement vert sans effet réel.
- Modifier `stateful_pvc_storage_class` ultérieurement n'affecte que les nouveaux PVC ; les disques existants conservent leur classe sans différence dans le plan.
- La classe par défaut utilise des SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ; passer l'échelle à zéro **conserve** les PVC.
- Une mise à jour de StatefulSet échoue occasionnellement avec le message *« Missing Resource Identity After Update »* (un bogue du provider). Le changement a généralement bien eu lieu : relancez **Update** sans modification, l'opération se termine.

#### Rétablir {#revert-5}

```hcl
workload_type                  = null               # back to the inferred Deployment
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

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** Maintenir l'application accessible pendant les perturbations volontaires telles que les mises à niveau de nœuds Autopilot, et répartir les réplicas sur plusieurs domaines de défaillance.

**Vous allez :** exécuter deux réplicas avec un PDB qui autorise exactement une éviction · apprendre quelles valeurs de PDB bloquent indéfiniment les drainages (drains).
**Durée :** 20 min · **Coût :** un second pod · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Yes | Crée un PodDisruptionBudget Kubernetes qui limite le nombre de pods pouvant être indisponibles simultanément lors de perturbations volontaires. |
| `pdb_min_available` | `"1"` | Yes | Nombre minimal ou pourcentage de pods qui doivent rester disponibles lors de perturbations volontaires (par ex., '1', '50%'). |

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
min_instance_count           = 2      # Group 4: two replicas so one can be evicted
max_instance_count           = 5
enable_pod_disruption_budget = true
pdb_min_available            = "1"    # 1 of 2 must stay up -> 1 disruption allowed
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Mise à jour**. Le PDB est mis à jour et le HPA effectue un passage à l'échelle (scale) à 2. ~5–10 minutes. Sur un StatefulSet (si vous avez conservé le lab 7), vous pouvez voir l'erreur « Missing Resource Identity » du fournisseur — relancez **Update**.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
```

#### Pour aller plus loin {#explore-further-5}

- Définissez `pdb_min_available = "50%"` avec `min_instance_count = 1` : `ALLOWED DISRUPTIONS` vaut `0` — 50 % d'un réplica arrondi à l'unité donne un, de sorte qu'un seul pod ne peut jamais être évincé volontairement.
- Définissez `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant chaque réplica bloquerait définitivement le drainage des nœuds.

#### Points de vigilance {#watch-out-for-6}

- Un PDB dont le minimum est égal au nombre de réplicas bloque tout drainage et toute mise à niveau de GKE. Prévoyez une marge.
- À la base (un seul pod, `pdb_min_available = "1"`), le PDB autorise **zéro** perturbation, de sorte qu'une purge de nœud (node drain) attend qu'il se libère. Deux réplicas, comme dans ce lab, constituent le réglage qui rend le PDB utile.

#### Rétablir {#revert-6}

```hcl
min_instance_count = 1
max_instance_count = 3
pdb_min_available  = "1"
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** comprendre les sondes de LiteLLM et la façon dont le chemin de vivacité pilote le contrôle de santé de la Gateway, puis ajouter une surveillance synthétique et basée sur des métriques.

**Vous allez :** lire les sondes en direct et le contrôle de santé de la Gateway · voir quelles variables de sonde sont
actives sur ce module · créer un test de disponibilité (uptime check) ciblant l'hôte `nip.io` · ajouter une politique d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions de tests de disponibilité) · **Prérequis / configuration externe :**
le paramètre `support_users` du lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Kubernetes. |
| `startup_probe_config` | voir `variables.tf` | Yes | Configuration de la sonde de démarrage (startup probe) Kubernetes. LiteLLM exécute des migrations de base de données au démarrage ; utilisez un délai d'attente généreux. |
| `startup_probe` | voir `variables.tf` | Yes | Configuration de la sonde de démarrage pour LiteLLM. Utilise /health/readiness qui valide la connectivité à la base de données et confirme que les migrations Prisma sont terminées avant que le trafic ne soit acheminé vers le pod. |
| `liveness_probe` | voir `variables.tf` | Yes | Configuration de la sonde de vivacité (liveness) pour LiteLLM. |
| `uptime_check_config` | voir `variables.tf` | **No** | Configuration du test de disponibilité. Surveille la disponibilité du service. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |

**Quels réglages de sonde sont actifs.** `startup_probe` et `liveness_probe` atteignent le pod via la
configuration LiteLLM. `startup_probe_config` et `health_check_config` ne sont **pas utilisés** sur ce
module. `liveness_probe` pilote les sondes de vivacité *et* de disponibilité (readiness) de kubelet et, comme la
fondation la met en miroir dans le champ `HealthCheckPolicy` de la Gateway, le contrôle de santé du
balanceur de charge également — ce qui nécessite un **200 littéral**. Les valeurs par défaut sont délibérées :

- `startup_probe` : HTTP `/health/readiness`, jusqu'à 30 × 10 secondes. Il ne répond 200 qu'une fois la
  base de données connectée, ce qui couvre le travail de schéma au premier démarrage de LiteLLM.
- `liveness_probe` : HTTP `/health/liveliness` toutes les 30 s. Il répond 200 *I'm alive!* sans
  toucher à la base de données, de sorte qu'une panne de base de données ne pousse pas kubelet à redémarrer un processus sain en
  boucle sans fin, ni la passerelle à abandonner tous les réplikas (replicas) en même temps. Le test du 2026-09-12 a réexaminé ce
  choix et l'a maintenu.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
uptime_check_config = {
  enabled        = true
  path           = "/health/liveliness"    # answers 200 without a key
  check_interval = "60s"                   # note the field name: check_interval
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

**Mise à jour**. Un test de disponibilité et une règle d'alerte sont créés ; le réplica (replica) n'est pas modifié. ~3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe.httpGet.path}{"  "}{.spec.template.spec.containers[0].readinessProbe.httpGet.path}{"  "}{.spec.template.spec.containers[0].startupProbe.httpGet.path}{"\n"}'
# /health/liveliness  /health/liveliness  /health/readiness
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'
# requestPath /health/liveliness

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /health/liveliness   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** montre que le test réussit depuis plusieurs régions.

#### Pour aller plus loin {#explore-further-6}

- Pointez le test de disponibilité sur `/health/readiness` pour recevoir des alertes lorsque la base de données est également injoignable ;
  c'est un choix raisonnable pour un test de disponibilité, contrairement à la sonde de vivacité.
- Modifiez `health_check_config` et faites un apply : les sondes du réplica (replica) et le `HealthCheckPolicy` ne
  changent pas — ce qui confirme quelle variable est dynamique.

#### Points de vigilance {#watch-out-for-7}

- **Ne définissez pas `liveness_probe.path` sur `/health`.** Cela nécessite une clé et répond 401 : kubelet
  redémarrerait le réplica (replica) et la passerelle renverrait 503.
- Ne pointez pas non plus la sonde de vivacité sur `/health/readiness` : une courte panne de la base de données
  retirerait alors tous les réplikas (replicas) de la passerelle en même temps.
- `gcloud compute backend-services get-health` affichant `EMPTY` n'apporte aucune information utile ; la réponse HTTP
  via la passerelle constitue le signal.

#### Rétablir {#revert-7}

```hcl
uptime_check_config = { enabled = false, path = "/health/liveliness" }
alert_policies      = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs de configuration ponctuelle dans un ordre contrôlé, un CronJob planifié, et un service compagnon que l'application atteint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'init (avec remplacement équivalent du job `db-init` par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un sidecar `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Temps :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Kubernetes pour les tâches d'initialisation. Le job par défaut crée la base de données et l'utilisateur LiteLLM. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND la fin du job (wait_for_completion), ce qui est désactivé par défaut ici (false) ; ainsi, un job dépendant est créé dès que l'objet Job de son prédécesseur existe, plutôt qu'après la réussite de ce dernier — les deux réplikas (replicas) s'exécutent alors en même temps. Mesuré : un job de base effectuant une pause de 45s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les init jobs s'y terminent avant la création du Service. |
| `cron_jobs` | `[]` | Yes | Liste des CronJobs à déployer. |
| `additional_services` | `[]` | **Non** | Liste des services Kubernetes supplémentaires à déployer aux côtés de LiteLLM. Supprimer une entrée dotée d'un persistent_volume supprime ce disque ainsi que ses données. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
initialization_jobs = [
  {                                   # optional: replaces the built-in db-init with an equal job
    name             = "db-init"
    description      = "Create LiteLLM Database and User"
    image            = "postgres:15-alpine"
    script_path      = "../LiteLLM_Common/scripts/db-init.sh"
    secret_env_vars  = {}                 # as in the default; the foundation injects DB_PASSWORD and ROOT_PASSWORD
    execute_on_apply = true
    max_retries      = 1
    timeout_seconds  = 600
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

#### Étape 2 — Appliquer {#step-2--apply-8}

**Mise à jour**. De nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, et un déploiement progressif (rollout) de l'application (qui gagne `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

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
kubectl exec -n "$NS" "$WL" -c "$APP" -- python3 -c \
  "import os, urllib.request as u; print(u.urlopen(os.environ['NGINX_URL']).status)"
# 200
```

#### Pour aller plus loin {#explore-further-7}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son paramètre `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` amène Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-8}

- Les jobs répertoriés dans `initialization_jobs` s'exécutent **en plus** du job intégré `db-init`. Un job portant le même nom **remplace** le job intégré, il doit donc effectuer le même travail.
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans modification laisse les jobs terminés tranquilles.
- Les réplikas (replicas) colocalisés sont facturés comme n'importe quel réplica (replica). LiteLLM lui-même n'utilise pas `NGINX_URL` ; cela illustre uniquement le mécanisme.
- Le job `db-init` crée le rôle et la base de données de LiteLLM. Une liste sans ce job laisse un nouveau déploiement sans utilisateur de base de données, et LiteLLM ne peut pas démarrer.
- Le travail périodique propre à LiteLLM (réinitialisations de budgets, agrégations de dépenses) s'exécute à l'intérieur du réplica (replica) et non sous forme de CronJob ; vous n'en avez pas besoin pour cela.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-8}

```hcl
initialization_jobs = []           # back to the module's own db-init
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** activer Binary Authorization pour cette application, observer son fonctionnement et comprendre la configuration du pipeline Cloud Build déclenché par GitHub ainsi que du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et consulter les paramètres du cluster ainsi que la politique du projet ; constater que la politique par défaut ne bloque rien ; parcourir les paramètres de CI/CD et de Cloud Deploy.
**Temps :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un token d'accès personnel GitHub (Personal Access Token, `repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite aucun élément externe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Activer le déclencheur Cloud Build automatisé pour la CI/CD. |
| `github_repository_url` | `""` | Yes | URL du dépôt GitHub pour la CI/CD automatisée. (par exemple, 'https://github.com/username/repo') |
| `github_token` | `""` | Yes | Jeton d'accès personnel GitHub (Personal Access Token). Requis lorsque enable_cicd_trigger est défini à true. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub pour Cloud Build. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Configuration du déclencheur Cloud Build pour le pipeline de CI/CD automatisé. |
| `enable_cloud_deploy` | `false` | **Non** | Active Google Cloud Deploy pour un pipeline de promotion géré Dev → Staging → Prod. Requiert enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes du pipeline Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets associés à cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les examine et que la politique du projet exige des attestation (attestations). Ces deux éléments sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
enable_binary_authorization = true
```

#### Étape 2 — Appliquer {#step-2--apply-9}

**Update** (le formulaire avertit que l'opération n'est pas update-safe). Attendez-vous à ce que l'attestateur, la note (note) et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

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

#### Pour aller plus loin {#explore-further-8}

- Une politique qui exige des attestations (`REQUIRE_ATTESTATION`, définie dans `Services_GCP`) refuse toute image qui n'a pas été signée par chaque attestataire de la politique, y compris lors des retours arrière. `Services_GCP` possède son propre attestataire, l'image de cette application est donc refusée tant qu'il ne l'a pas signée également. Ne testez ceci que dans un projet jetable, et consultez `kubectl get events -n "$NS"` pour les refus `image policy webhook`.

#### Points de vigilance {#watch-out-for-9}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail de chaque espace de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD est rejeté au moment du plan — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms propres à chaque étape.

#### Rétablir {#revert-9}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** activer le montage NFS partagé, prouver que les fichiers qu'il contient persistent après le remplacement d'un réplica (replica), et voir comment NFS modifie la stratégie de déploiement et fournit Redis.

**Vous allez :** activer NFS sur un chemin de votre choix · écrire, redémarrer, lire · comparer
`NFS_SERVER_IP` avec `REDIS_HOST` · voir la stratégie de mise à jour passer à `Recreate`.
**Durée :** 20 min · **Coût :** nul (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le réplica GKE (pod) en tant que volume persistant partagé. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Utilisé uniquement lorsque enable_nfs a la valeur true. (ex. : '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Nom du volume pour le montage NFS. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**LiteLLM n'utilise pas le partage.** Il conserve tout son état dans PostgreSQL. NFS est désactivé par défaut ;
l'activer relève d'un exercice pratique sur les mécanismes, et c'est ce qui permet au lab 21 d'utiliser l'hôte Redis par défaut,
qui correspond au serveur NFS. `nfs_instance_name` et `nfs_instance_base_name` nomment le serveur NFS à
utiliser ou à créer ; ne les modifiez pas sur un socle `Services_GCP`.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_nfs      = true
nfs_mount_path  = "/srv/shared"
nfs_volume_name = "lab-nfs-vol"
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour** (attention : `enable_nfs` ne gère pas les mises à jour en toute sécurité). Le modèle de réplica (replica) change, la stratégie de mise
à jour devient `Recreate`, et les réplikas (replicas) sont remplacés — entraînant une courte interruption pour les clients de l'API.
~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'   # Recreate

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

# NFS would also carry Redis (empty REDIS_HOST unless Lab 21 turned Redis on)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

#### Pour aller plus loin {#explore-further-9}

- Définissez `enable_redis = true` sans `redis_host` alors que NFS est désactivé : le plan échoue, car
  l'hôte Redis par défaut **est** le serveur NFS.

#### Points de vigilance {#watch-out-for-10}

- Avec NFS activé, chaque déploiement arrête les anciens réplikas (replicas) avant d'en démarrer de nouveaux : les montées de version s'accompagnent d'une interruption qui n'existait pas auparavant. Pour une passerelle appelée par d'autres programmes, laissez NFS désactivé sauf si vous en avez besoin pour Redis.
- Montez le partage là où l'application **écrit réellement** ; seule une séquence écriture–redémarrage–lecture le prouve.

#### Rétablir {#revert-10}

```hcl
enable_nfs      = false
nfs_mount_path  = "/mnt/nfs"
nfs_volume_name = "nfs-data-volume"
```

La stratégie revient à `RollingUpdate`. Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ;
il est supprimé lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur d'application non-root et le chiffrer à l'aide d'une clé gérée par le client (CMEK).

**Vous allez :** créer un bucket `assets` avec versionnage · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage du bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **Non** | Buckets Cloud Storage à créer pour l'application. |
| `gcs_volumes` | `[]` | **Non** | Montages de volume GCS FUSE via le pilote CSI. |
| `manage_storage_kms_iam` | `false` | **Non** | Lorsque défini sur true, crée un trousseau de clés KMS CMEK et accorde le rôle d'chiffreur/déchiffreur (encrypter/decrypter) au compte de service GCS. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur vrai (true), active le chiffrement au repos des images de conteneur avec une clé gérée par le client. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. |
| `delete_untagged_images` | `true` | Yes | Lorsque cette valeur est à true, supprime automatiquement les images de conteneur sans tag d'Artifact Registry.  REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de Services_GCP, soit 30. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. Définissez sur 0 pour désactiver. REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement basé sur un socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc aucun effet dans ce cas — vérifié en conditions réelles : configurer 7 jours a laissé la politique du dépôt à la valeur de 30 définie par Services_GCP. |

**LiteLLM ne lit ni n'écrit dans aucun bucket.** La configuration de LiteLLM n'en crée aucun — seul le bucket `backups` du
socle existe — et LiteLLM conserve ses données dans PostgreSQL. Les buckets et les montages
que vous ajoutez ici sont destinés à votre propre usage.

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
  # writable by a non-root process (the LiteLLM image runs as root, so it can write either way)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=999", "gid=999", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne résistent pas aux mises à jour). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le sidecar Fuse. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket**, et pas seulement réussir dans le conteneur — la dernière commande le prouve.

#### Pour aller plus loin {#explore-further-10}

- Le pilote GKE Fuse n'attribue pas par défaut un propriétaire inscriptible aux utilisateurs non-root, ce à quoi servent les options `uid`/`gid`. L'image LiteLLM s'exécutant en tant que root, l'écriture réussit avec ou sans elles sur ce module ; une application s'exécutant en tant qu'utilisateur non-root obtiendrait `Permission denied` sans elles.
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-11}

- `storage_buckets` **ne** tolère **pas** la mise à jour et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **ainsi que son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé possède sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage du PVC (vérification au moment du plan).

#### Rétablir {#revert-11}

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé demeure (inutilisée) dans le projet.

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** adapter la connexion à la base de données aux noms de variables attendus par une application, comprendre quels paramètres de base de données sont inertes ou dangereux, et exécuter une véritable rotation de mot de passe.

**Vous allez :** ajouter des variables d'environnement alias pour l'hôte, l'utilisateur, le nom, le port et le mot de passe · confirmer que `application_database_name`/`user` ne renomme rien · activer la rotation automatique des mots de passe, la déclencher et confirmer que l'application se reconnecte.
**Temps :** 40 min · **Coût :** faible (un Cloud Run job de rotation, un service répartiteur et un déclencheur Eventarc) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_password_length` | `32` | **No** | Longueur en caractères du mot de passe de l'utilisateur de la base de données généré aléatoirement. Plage valide : 16–64 (par ex. 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS d'exécution rompt l'authentification à la base de données. Le mot de passe est régénéré dans Terraform et une nouvelle version est écrite dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc pas de retour arrière. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de la longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier apply. |
| `enable_mysql_plugins` | `false` | Oui | Activer l'installation automatique des plugins MySQL. Uniquement applicable lors de l'utilisation de bases de données MySQL. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer. |
| `db_name` | `"litellm_db"` | Oui | Nom de la base de données à créer (par exemple, 'litellm_db'). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"litellm_user"` | Oui | Nom d'utilisateur de la base de données (par exemple, 'litellm_user'). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après un événement de rotation de mot de passe avant de redémarrer l'application (par exemple, 90). |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le mot de passe de la base de données. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |

**Notes spécifiques à LiteLLM.**

- `db_name` et `db_user` ne sont **pas utilisés pour le nommage** : le socle crée la base de données et
  l'utilisateur sous des noms dérivés du nom du service et les injecte en tant qu'`DB_NAME` et `DB_USER`,
  à partir desquels le script de démarrage de LiteLLM construit `DATABASE_URL`. L'étape ci-dessous prouve qu'ils sont
  inertes.
- `enable_mysql_plugins` et `mysql_plugins` ne s'appliquent pas : LiteLLM s'exécute uniquement sur PostgreSQL, et
  son script de démarrage construit une URL `postgresql://`. `database_type` est une variable de câblage
  de la plateforme ici (Annexe) ; laissez-la sur PostgreSQL.
- LiteLLM n'a pas besoin des alias `DB_*` ; ceux ci-dessous illustrent uniquement le mécanisme.

#### Étape 1 — Configurer {#step-1--configure-12}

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

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour**. Le pod bascule avec les nouvelles variables d'environnement ; le job de rotation, le répartiteur et le déclencheur sont créés. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `Odoo_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Aliases carry the same values as the standard names
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'for v in HOST USER NAME PORT; do echo "$v: $(printenv DB_$v) / $(printenv MYAPP_DB_$v)"; done; [ "$DB_PASSWORD" = "$MYAPP_DB_PASSWORD" ] && echo "password alias matches"'
# HOST: 127.0.0.1 / 127.0.0.1 ...

# application_database_name/user created nothing
gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep -c labgkedb   # 0

# Rotation machinery
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-pw-rotator" --format="value(metadata.name)"
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"
```

Effectuez maintenant la rotation effective du mot de passe, puis faites en sorte que l'application le prenne en compte :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)"   # note the latest version
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)"   # new ENABLED version, old DISABLED

sleep 150   # the Secret Manager -> Kubernetes Secret sync rotates about every 120 s
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl logs -n "$NS" "$WL" -c "$APP" --tail=100 | grep -i -E "P1000|P1001|authentication" || echo "no Prisma auth errors"
curl -s "$URL/health/readiness"; echo                       # database connected
```

La réponse de la sonde de disponibilité lit la base de données avec le nouveau mot de passe — le script de démarrage l'a placé dans
`DATABASE_URL` au démarrage du pod redémarré.

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)" | head -3
```

#### Pour aller plus loin {#explore-further-11}

- La rotation modifie uniquement le mot de passe de la **base de données**. La clé principale et la clé de sel sont des secrets distincts et ne font pas l'objet d'une rotation — et la clé de sel ne doit jamais l'être.

#### Points de vigilance {#watch-out-for-12}

- **Ne modifiez pas `database_password_length` sur un déploiement en cours d'exécution.** Cela écrit une nouvelle version de secret alors que la base de données conserve l'ancien mot de passe, et l'ancienne version est détruite — chaque connexion échoue jusqu'à ce que `db-create` soit réexécuté. Utilisez plutôt la rotation.
- Après une rotation, les pods conservent le mot de passe avec lequel ils ont démarré. Les nouvelles connexions à la base de données provenant d'un pod non redémarré échouent dès que l'ancien mot de passe cesse de fonctionner ; redémarrez la charge de travail après l'intervalle de synchronisation (l'étape ci-dessus s'en charge).
- Sur GKE, toutes les variables d'hôte de base de données, y compris `DB_IP` et l'alias d'hôte, se résolvent vers `127.0.0.1` (le proxy). Sur Cloud Run, le même alias se résume vers l'adresse IP privée de l'instance — ne supposez pas qu'ils correspondent d'une plateforme à l'autre.

#### Rétablir {#revert-12}

```hcl
db_name                       = "litellm_db"
db_user                       = "litellm_user"
db_host_env_var_name          = ""
db_user_env_var_name          = ""
db_name_env_var_name          = ""
db_port_env_var_name          = ""
db_password_env_var_name      = ""
enable_auto_password_rotation = false
rotation_propagation_delay_sec = 90
```

Désactiver la rotation supprime le job, le répartiteur et le déclencheur ; le mot de passe actuel (mis en rotation) reste valide.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** Planifier l'exportation de la base de données, effectuer une sauvegarde à la demande et restaurer un fichier de sauvegarde dans la base de données.

**Vous allez :** modifier le calendrier et la rétention du CronJob de sauvegarde · exécuter un export immédiat et trouver le fichier dans le bucket de sauvegarde · voir quel fichier lit une restauration.
**Temps :** 25 min · **Coût :** faible (stockage du bucket de sauvegarde) · **Prérequis / configuration externe :** aucun. Rien ne prépare une sauvegarde d'exemple pour LiteLLM.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron pour les sauvegardes automatisées de la base de données. Laissez vide pour désactiver (par exemple, '0 2 * * *'). |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket de sauvegarde GCS. (par ex. 7) |
| `enable_backup_import` | `false` | **No** | Activer l'importation automatique de la sauvegarde de la base de données pendant le déploiement. |
| `backup_source` | `"gcs"` | Yes | Laisser sur `gcs` : sur GKE, l'importation lit exclusivement le bucket des sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde. |
| `backup_uri` | `""` | **No** | Inutilisé. L'importation lit `backup_file`, un nom de fichier présent dans le bucket des sauvegardes. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

**`backup_uri` n'est pas utilisé.** L'importation lit le fichier nommé dans `backup_file` sur le formulaire (par défaut `backup.sql`)
depuis `gs://gcs-$SERVICE-backups/`. Rien ne prépare
ce fichier pour LiteLLM ; voir *Pour aller plus loin*.

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. La planification du CronJob et le paramètre de rétention du job de sauvegarde sont mis à jour. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `Odoo_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"            # a new timestamped export
```

#### Pour aller plus loin {#explore-further-12}

- Téléchargez l'export que vous venez de faire (`gcloud storage cp gs://gcs-$SERVICE-backups/<file> .`) et examinez son contenu.
- **Restauration (lue à partir du code, non exécutée sur ce module).** Une sauvegarde va uniquement dans une base de données **vide** ; sur un site qui contient des données, l'importation s'arrête et ne modifie rien. Créez donc un deuxième déploiement avec un autre `application_name` et `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom du fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis définissez `enable_backup_import = false`. Un dump provenant d'un autre déploiement apporte des clés de fournisseur chiffrées avec la clé `LITELLM_SALT_KEY` de **ce** déploiement ; elles sont illisibles ici à moins que les clés de sel ne correspondent.

#### Points de vigilance {#watch-out-for-13}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour.
- `backup_file` est un nom de fichier, et non une URI `gs://`.
- Supprimez votre Job manuel ensuite : `kubectl delete job lab-export-now -n "$NS"`.

#### Rétablir {#revert-13}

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

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Activer l'exécution de scripts SQL personnalisés depuis GCS lors de l'initialisation. |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL personnalisés. Utilisé uniquement lorsque enable_custom_sql_scripts est défini sur true. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe du chemin dans le bucket GCS pour les scripts SQL. Les scripts sont exécutés par ordre alphabétique. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécuter les scripts SQL personnalisés en tant qu'utilisateur root de la base de données au lieu de l'utilisateur de l'application. |

#### Étape 1 — Configurer {#step-1--configure-14}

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

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mise à jour** (avertissement sur `enable_custom_sql_scripts`). Une attribution IAM sur le bucket et le Job de scripts sont créés. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `Odoo_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

#### Pour aller plus loin {#explore-further-13}

- Ajoutez `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) et modifiez n'importe quel script pour que le Job soit recréé ; le compteur augmente à chaque exécution car `02` n'est pas idempotent — concevez de vrais scripts pour qu'ils puissent être réexécutés sans risque.
- `custom_sql_scripts_use_root = true` et un script `CREATE EXTENSION IF NOT EXISTS pg_trgm;` montrent quand root est nécessaire.

#### Points de vigilance {#watch-out-for-14}

- Les scripts s'exécutent dans l'ordre des **noms de fichiers** ; préfixez-les avec `01-`, `02-`...
- Gardez vos tables séparées de celles de LiteLLM : ses migrations Prisma gèrent ce schéma.
- Les scripts doivent exister avant la mise à jour ; un préfixe manquant fait en sorte que le Job ne trouve rien.

#### Rétablir {#revert-14}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le bucket préparé (la Tâche 6 le liste également) : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** comprendre l'équilibreur de charge Gateway API derrière lequel LiteLLM s'exécute déjà, le déplacer vers votre propre domaine si vous en avez un, et contrôler son adresse IP statique.

**Vous allez :** inspecter la passerelle (Gateway), le certificat et la vérification de l'état de santé créés par la base de référence · passer éventuellement à votre propre domaine et voir l'URL de base de LiteLLM suivre le mouvement · apprendre ce que fait le renommage de l'adresse IP statique.
**Temps :** 30 min · **Coût :** un équilibreur de charge d'application externe global et une adresse IP statique globale —
déjà inclus dans la base de référence · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et
la possibilité de créer un enregistrement `A` DNS si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Tags réseau appliqués aux nœuds et pods GKE pour les règles de pare-feu VPC. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les tags de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Définir sur true pour activer la configuration d'un domaine personnalisé via l'API Gateway de Kubernetes avec des certificats SSL. |
| `application_domains` | `[]` | **Non** | Liste des domaines personnalisés pour l'application. (par ex. ['litellm.example.com']) |
| `reserve_static_ip` | `true` | Oui | Réserver une IP externe statique pour une configuration prévisible des points de terminaison. Recommandé pour la production. |
| `static_ip_name` | `""` | **Non** | Nom de l'IP statique réservée. Laissez vide pour la générer automatiquement à partir du préfixe de ressource. |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

**Ce sont les valeurs par défaut de LiteLLM : la base s'exécute déjà derrière la Gateway** (tâche 1, étape 3),
donc leur application ne change rien. Utilisez ce lab pour inspecter la Gateway, puis déplacez-la soit vers
votre propre domaine (`application_domains = ["llm.example.com"]`, puis un enregistrement `A` pointant vers
l'IP de la Gateway), soit, dans *Pour aller plus loin*, désactivez-la. L'élément `PROXY_BASE_URL` de LiteLLM suit
`GKE_SERVICE_URL` à chaque démarrage de pod (tâche 2, étape 2).

#### Étape 2 — Appliquer {#step-2--apply-15}

Uniquement si vous définissez un domaine : **Mettre à jour** (attention : `enable_custom_domain` n'est pas sécurisé pour les mises à jour). Les éléments
Gateway `$PREFIX-gateway`, HTTPRoute, `HealthCheckPolicy`, `GCPBackendPolicy` et l'IP globale
`$SERVICE-gateway-ip` existent déjà ; un certificat pour votre domaine est ajouté. Comptez environ 10 minutes, puis jusqu'à une heure pour le certificat.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE

# The Gateway health check mirrors liveness_probe (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /health/liveliness

curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/health/liveliness"   # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'          # https://<a-b-c-d>.nip.io
```

Dans l'enregistrement du 12/09/2026, `PROXY_BASE_URL` était l'adresse `nip.io` de la Gateway.

#### Pour aller plus loin {#explore-further-14}

- **Confirmez qu'il n'y a pas de deuxième porte.** `kubectl get svc "$SERVICE" -n "$NS"` affiche `ClusterIP`
  avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé sous la forme
  `ClusterIP`, de sorte que rien n'atteint les pods autour d'IAP ou de Cloud Armor. L'élément `NodePort` n'est pas converti
  et ses ports de nœud ne se trouvent pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- **Désactivez la Gateway** avec `enable_custom_domain = false` : le Service devient un véritable
  `LoadBalancer` avec sa propre IP et `GKE_SERVICE_URL` suit la nouvelle adresse au prochain démarrage
  du pod. L'élément `PROXY_BASE_URL` de LiteLLM la suit, et les clients l'atteignent en HTTP non chiffré — non testé
  sur ce module.
- **Renommage de l'IP statique (non sécurisé pour les mises à jour) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway
  — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat et nouvelle URL publique pour LiteLLM.

#### Points de vigilance {#watch-out-for-15}

- La modification de l'adresse publique rompt tous les clients configurés avec l'ancienne URL de base ; mettez-les à jour
  ensemble.
- Utilisez la forme en **tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points se résout également mais n'a pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers
  l'IP de la passerelle.

#### Rétablir {#revert-15}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

C'est la configuration de base. Si vous avez désactivé la Gateway, le fait de la réactiver crée une nouvelle IP globale,
un nouvel hôte `nip.io` et un nouveau certificat : réexécutez la tâche 1, étape 3 pour actualiser `HOST`, `URL` et `LB_IP`.
Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** placer une authentification Google en amont de LiteLLM et comprendre ce que cela implique pour une API gateway.

**Vous allez :** créer un client OAuth · activer IAP sur la Gateway · comparer IAP aux clés propres de LiteLLM.
**Durée :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de
consentement OAuth et un client OAuth 2.0 (Console uniquement).

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Activer Identity-Aware Proxy (IAP) pour l'authentification via Kubernetes Gateway. Nécessite que enable_custom_domain soit défini sur true. |
| `iap_authorized_users` | `[]` | Oui | Liste des adresses e-mail d'utilisateurs autorisés à accéder via IAP. S'applique uniquement lorsque enable_iap est à true. |
| `iap_authorized_groups` | `[]` | Oui | Liste des Google Groups autorisés à accéder via IAP. S'applique uniquement lorsque enable_iap est à true. |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth pour IAP. Requis lorsque enable_iap est à true. |
| `iap_oauth_client_secret` | `""` | Oui | Secret du client OAuth pour IAP. Requis lorsque enable_iap est à true. |

**Ce dont IAP a besoin ici.** La Gateway, que ce module possède par défaut, et un client OAuth personnel. L'e-mail du support appartient à l'écran de consentement de ce client, il n'y a donc pas de champ dédié dans le formulaire.

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → OAuth consent screen** (APIs et services > Écran de consentement OAuth) : configurez-le (type *Internal* si votre projet se trouve dans une organisation, sinon *External*), avec votre e-mail de support.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID** (APIs et services > Identifiants > Créer des identifiants > ID client OAuth), choisissez le type **Web application** (Application Web). Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (avec le nouvel ID client).
3. Copiez l'ID client et le secret.

#### Étape 2 — Configurer {#step-2--configure}

```hcl
enable_cdn              = false                      # IAP and CDN are mutually exclusive
enable_iap              = true
iap_authorized_users    = ["user:<your-email>"]
iap_authorized_groups   = []
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
```

Essayez d'abord **sans** l'ID client ni le secret : le plan échoue avec le message *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided …"*, et rien n'est modifié. Une liste vide d'utilisateurs et de groupes est également refusée. Renseignez ensuite tous les champs et effectuez un **Update**.
Environ 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-16}

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "$URL/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `$URL` dans un navigateur en tant qu'utilisateur autorisé : après la connexion Google, vous atteignez
la page de connexion propre de LiteLLM. Un utilisateur qui ne figure pas sur la liste voit s'afficher une
page d'accès refusé.

*Vérifié sur `App_GKE`, Groupe 20 ; non réexécuté sur LiteLLM.*

#### Points de vigilance {#watch-out-for-16}

- Le droit de passer l'IAP est accordé au niveau du **projet**, ce qui ouvre également d'autres applications protégées par IAP dans le même projet aux mêmes personnes.
- IAP protège uniquement le chemin de la **Gateway**. `service_type = "NodePort"` ne se trouve pas derrière l'IAP.
- **IAP bloque les clients d'API.** Les clients et SDK compatibles avec OpenAI envoient une clé du porteur (bearer), et non une identité Google ; par conséquent, derrière IAP, chaque appel d'API provenant de ceux-ci est refusé. IAP convient à un déploiement réservé aux administrateurs ; une gateway appelée par d'autres programmes est protégée par la clé maîtresse et les clés virtuelles de LiteLLM.

#### Rétablir {#revert-16}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
```

Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

---

### Lab 21 — Cloud Armor, CDN & Redis (Groupe 21) {#lab-21--cloud-armor-cdn--redis-group-21}

> **Objectif :** placer un WAF Cloud Armor en amont de LiteLLM pour bloquer les attaques courantes et limiter le débit des clients, comprendre pourquoi le CDN ne convient pas à une gateway et voir quelles variables Redis parviennent à LiteLLM.

**Vous allez :** activer Cloud Armor · trouver la stratégie rattachée au service backend de la Gateway · observer les sondes SQLi/XSS passer de 200 à 403 · activer Redis et lire ce que le pod reçoit.
**Durée :** 35 min (propagation des règles ~5–10 min) · **Coût :** une stratégie Cloud Armor (frais mensuels + par règle) et l'équilibreur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Associe une règle de sécurité Cloud Armor au backend de l'Ingress GKE. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages CIDR IP autorisées à contourner les restrictions réseau pour l'accès administratif. |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune politique n'est associée. |
| `enable_cdn` | `false` | Oui | Définir sur true pour activer Cloud CDN via GCPBackendPolicy. Configure automatiquement l'API Gateway avec les paramètres CDN. |
| `enable_redis` | `false` | Oui | Active Redis en tant que backend de mise en cache pour LiteLLM en injectant les variables d'environnement REDIS_HOST et REDIS_PORT. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis. Utilisé uniquement lorsque enable_redis est à true. |
| `redis_port` | `"6379"` | Yes | Port TCP du serveur Redis. Utilisé uniquement lorsque enable_redis est défini sur true. (ex. : '6379') |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'authentification n'est pas requise. Définir une valeur MODIFIE également ce que le module socle injecte : tant que ce champ est vide, le module socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le module socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que variable d'environnement simple et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc la construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-16}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = false                  # API responses depend on the caller's key: never cache them
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Update** (avertissement : `enable_cloud_armor` ne supporte pas les mises à jour). Si la Gateway n'était pas déjà active (Lab 19 annulé), elle est créée maintenant avec un certificat `nip.io`, et l'IP du LB régional est libérée. ~10 minutes, plus le temps d'obtention du certificat.

#### Étape 3 — Vérifier {#step-3--verify-17}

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/health/liveliness"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/health/liveliness?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/health/liveliness?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

**N'activez pas le CDN sur ce backend.** Sur GKE `enable_cdn` ne peut pas activer Cloud CDN par lui-même (il force uniquement le chemin de la Gateway), et pour une API gateway, vous ne devez pas non plus l'ajouter hors bande : les réponses de complétion et de gestion des clés sont propres à chaque appelant.

**Passons maintenant à la partie Redis de ce groupe.** Effectuez un deuxième **Update** :

```hcl
enable_redis = true
enable_nfs   = true                         # Group 13: the default Redis host is the NFS server
redis_port   = "6379"
redis_auth   = "lab-redis-password"         # switches REDIS_URL -> REDIS_AUTH secret
```

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST       10.x.x.x
# REDIS_PORT       6379
# REDIS_AUTH       <PREFIX>-explicit-secrets
# REDIS_PASSWORD   (a secret reference, from the LiteLLM configuration)
```

La configuration de LiteLLM transmet `REDIS_HOST`, `REDIS_PORT` et `REDIS_PASSWORD` — les noms lus par LiteLLM. Le module ne fournit aucun fichier de configuration LiteLLM activant un cache Redis ou une limitation du taux (rate limiting) s'appuyant sur Redis, de sorte que l'utilisation par LiteLLM de ces variables sans un tel fichier n'a pas été testée ici.

#### Pour aller plus loin {#explore-further-15}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/health/liveliness"; done | sort | uniq -c`) — dès que la règle basée sur le taux se déclenche, les réponses passent à `429`. Un client actif qui envoie légitimement de nombreuses requêtes depuis une seule adresse IP la déclenchera également ; placez ces appelants dans `admin_ip_ranges`.
- **WAF et prompts.** Les règles SQLi/XSS inspectent le contenu des requêtes ; un prompt citant du code ou du SQL pourrait correspondre à ces règles. Envoyez une complétion réaliste via la Gateway avant de faire basculer les clients. Non testé sur ce module.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles WAF.

#### Points de vigilance {#watch-out-for-17}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre du module est toujours associée.
- Armor ne protège que la Gateway. Une IP L4 externe restante sur le Service (section *Pour aller plus loin* du Lab 19) n'est pas protégée.
- Activer Redis avec NFS modifie également la stratégie de déploiement en `Recreate` (Lab 13).

#### Rétablir {#revert-17}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
enable_redis       = false
enable_nfs         = false
redis_auth         = ""
```

La stratégie est détachée et supprimée ; si aucune autre fonctionnalité des groupes 19 à 21 ne conserve la Gateway, celle-ci est supprimée et une IP de LB régionale est à nouveau réservée (relisez `LB_IP`).

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Temps :** 15 min · **Coût :** volume de Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si vrai, les violations VPC-SC sont consignées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la politique Access Context Manager de VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge. |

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

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

curl -s "$URL/" >/dev/null     # generate a secret read on the next pod start, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-16}

- Dans **IAM et administration → Journaux d'audit**, consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violations avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-18}

- Les configurations d'audit sont **à l'échelle du projet** : elles affectent la journalisation (et le coût) pour chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux en mode simulation (dry-run) peut bloquer simultanément les récupérations d'images, le proxy Cloud SQL et les lectures Secret Manager.

#### Rétablir {#revert-18}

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

3. **Mettez à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; une nouvelle image est buildée et les pods sont remplacés (`RollingUpdate`, ou `Recreate` si vous avez activé NFS).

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
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=200 | grep -i prisma | tail -5   # migrations and connection errors
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # LiteLLM proxy output
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="litellm"` pour l'application uniquement, ou `severity>=ERROR` en cas d'échec.

2. **Surveillance** — avec `support_users` configuré (Lab 2), ouvrez **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, et consultez **Alerting → Policies** (utilisation du processeur et de la mémoire, ainsi que votre alerte du Lab 10) et **Uptime checks** (tests de disponibilité, Lab 10). La page **Kubernetes Engine → Workloads** indique l'utilisation du processeur et de la mémoire ainsi que le nombre de redémarrages par pod.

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
- **`/health/readiness` ne signale pas la base de données connectée, ou le journal affiche Prisma `P1000`/`P1001` :** confirmez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Si la segmentation réseau est activée (Lab 6), vérifiez la règle Cloud SQL de la NetworkPolicy. Après une rotation de mot de passe, redémarrez les pods (Lab 16).
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` renvoie `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de s'exécuter silencieusement en arrière-plan.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (un ResourceQuota d'espace de noms ; ce module n'en expose pas sur son formulaire), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (veuillez patienter), ou `FailedScaleUp` (quota CPU du projet — réduisez les autres applications). Un PVC `Pending` sur SSD indique souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La Gateway renvoie 503 / 404 / pas de TLS :** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du pod — la vérification de santé de la Gateway nécessite un `200` littéral, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'est pas instructif ; fiez-vous à la réponse HTTP passant par l'équilibreur de charge.
- **Un paramètre a été « appliqué » mais rien n'a changé :** vérifiez la section *Watch out for* du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (uniquement à la création), `network_tags`, `db_name`/`db_user`, `health_check_config`/`startup_probe_config`, `cloud_armor_policy_name`, les paramètres de rétention du registre (sans effet sur un socle), ainsi que les clés d'objets mal orthographiées (ignorées silencieusement).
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

### Notes spécifiques à LiteLLM pour les tâches 3 à 6 {#litellm-specific-notes-for-tasks-36}

- **Mise à niveau de LiteLLM.** Définissez `application_version` sur un tag de version plus récent (Lab 3). Sur la version `main-stable` par défaut, tout nouveau build peut également apporter une version plus récente. LiteLLM migre son schéma au démarrage, et cela ne peut pas être annulé sans sauvegarde ; effectuez donc un export (Lab 17) au préalable.
- **Les deux secrets de LiteLLM.** La clé principale (master key) est l'identifiant administrateur et le mot de passe de l'interface utilisateur ; la clé de sel (salt key)
  chiffre les clés de fournisseurs stockées et ne doit jamais changer (tâche 2, étape 6).
- **Le pod n'est jamais Ready.** Lisez le journal du pod : `OOMKilled` signifie que `memory_limit` est inférieur à 2 Gio ; une erreur Prisma `P1000`/`P1001` désigne le sidecar proxy, le job `db-init` ou les identifiants (Lab 16).
- **Les appels de modèle échouent mais la gateway est saine.** Vérifiez la clé du fournisseur stockée sur le modèle dans l'interface d'administration et — si la segmentation réseau est activée (Lab 6) — assurez-vous que le pod peut joindre le fournisseur.
- **IAP.** Il refuse tout client qui n'envoie qu'une clé d'API (Lab 20).
- **Suppression (Tear-down).** La suppression du déploiement supprime la base de données LiteLLM — avec tous les modèles, clés, équipes, budgets et historiques de dépenses. Effectuez un export au préalable (Lab 17) et conservez-le avec la valeur `LITELLM_SALT_KEY` correspondante si vous prévoyez de le restaurer ailleurs.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface utilisateur. Ne pas modifier sauf en cas de personnalisation du module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe pour ce module. Affiché dans l'interface utilisateur de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre des déploiements. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. |
| `credit_cost` | `110` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si le paramètre est défini sur vrai (true), les utilisateurs doivent disposer de suffisamment de crédits pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur vrai (true) pour qu'il soit répertorié publiquement dans le catalogue ; faux le restreint aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `database_type` | `"POSTGRES"` | **No** | Moteur de base de données Cloud SQL. LiteLLM nécessite PostgreSQL pour le suivi des dépenses. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `resource_creator_identity` | see `variables.tf` | Yes | Le compte de service utilisé par Terraform pour créer des ressources dans le projet de destination. (par exemple, 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `application_display_name` | `"LiteLLM AI Gateway"` | Yes | Nom explicite de l'application. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_image_source` | `"custom"` | Yes | Détermine la source de l'image de conteneur. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_image` | `""` | Yes | URI de l'image. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_resources` | see `variables.tf` | Yes | Limites de CPU/mémoire. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_build_config` | voir `variables.tf` | Oui | Configuration du build. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers où le socket Unix Cloud SQL Auth Proxy est monté. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `iap_support_email` | `""` | Yes | Adresse e-mail du support affichée sur l'écran de consentement OAuth pour IAP. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `network_name` | `""` | Yes | Nom du réseau VPC à utiliser. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_multi_cluster_service` | `false` | Yes | Active les services multi-clusters (MCS) en créant un ServiceExport. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `gke_cluster_selection_mode` | `"primary"` | Yes (Oui) | Stratégie de choix du cluster cible. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_resource_quota` | `false` | Yes | Crée un ResourceQuota Kubernetes limitant le processeur, la mémoire et le nombre d'objets. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement de ce module d'application. |
| `quota_cpu_requests` | `""` | Yes | Total des requêtes de processeur autorisées sur l'ensemble des pods de l'espace de noms. Non référencé. |
| `quota_cpu_limits` | `""` | Yes | Total des limites de processeur autorisées sur l'ensemble des pods de l'espace de noms. Non référencé. |
| `quota_memory_requests` | `""` | Yes | Total des requêtes de mémoire autorisées sur l'ensemble des pods de l'espace de noms. Doit utiliser des suffixes d'unités binaires (par ex., '4Gi'). Non référencé. |
| `quota_memory_limits` | `""` | Yes | Total des limites de mémoire autorisées sur l'ensemble des pods de l'espace de noms. Doit utiliser des suffixes d'unités binaires (par ex., '8Gi'). Non référencé. |
| `quota_max_pods` | `""` | Yes | Nombre maximal de pods autorisés dans l'espace de noms. Non référencé. |
| `quota_max_services` | `""` | Yes | Nombre maximal de Services Kubernetes autorisés dans l'espace de noms. Non référencé. |
| `quota_max_pvcs` | `""` | Yes | Nombre maximal de PersistentVolumeClaims autorisés dans l'espace de noms. Non référencé. |
| `enable_topology_spread` | `false` | Yes | Ajoute des TopologySpreadConstraints Kubernetes pour répartir uniformément les pods entre les zones de nœuds GKE. Non référencé. |
| `topology_spread_strict` | `false` | Yes | Contrôle le comportement whenUnsatisfiable de la contrainte de répartition topologique. Non référencé. |
| `sql_instance_name` | `""` | **No** | Nom d'une instance Cloud SQL existante à utiliser. Laissez vide pour une découverte automatique. Non référencé. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Nom de base pour l'instance Cloud SQL intégrée (inline). Non référencé. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | Plage CIDR pour le sous-réseau GKE intégré (inline) créé lorsqu'un VPC Services_GCP existe mais qu'aucun cluster GKE n'est présent. Non référencé. |
| `application_database_name` | `"litellm_db"` | Yes | Nom de la base de données à créer. Non référencé — le module LiteLLM utilise db_name à la place. REMARQUE : cette valeur ne nomme PAS la base de données. Les deux modules socles (Foundations) déduisent le nom réel de la base de données à partir du seul NOM DE SERVICE (database_name_full, les tirets étant remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"litellm_user"` | Yes | Nom d'utilisateur de l'utilisateur de la base de données. Non référencé — le module LiteLLM utilise db_user à la place. REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux modules socles (Foundations) déduisent l'utilisateur réel à partir du seul NOM DE SERVICE (database_user_full, les tirets étant remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `enable_postgres_extensions` | `false` | Yes | Permet l'installation d'extensions PostgreSQL. Non référencé — LiteLLM ne nécessite pas d'extensions personnalisées. |
| `postgres_extensions` | `[]` | Yes | Liste des extensions PostgreSQL à installer. Non référencé. |
| `backup_file` | `"backup.sql"` | Yes (Oui) | Un simple **nom de fichier** dans le bucket de sauvegarde — le module construit lui-même l'URI `gs://`. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | `ALWAYS_ALLOW`, `REQUIRE_ATTESTATION`, `ALWAYS_DENY`. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend la fin du job de configuration de la base de données (db-create) avant d'avorter, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de rester suspendu jusqu'à l'expiration du délai d'attente global du build. Définissez-le au moins sur la durée d'exécution propre du job augmentée d'une marge. |
| `prereq_subnet_cidr_override` | `""` | **No** (Non) | Remplacement du sous-réseau VPC intégré. Intégré (inline) uniquement. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reprend la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc sa modification n'a aucun effet ici. Valeur par défaut : une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré (inline). Intégré (inline) uniquement. |
| `job_active_deadline_seconds` | `3600` | Yes | Budget de temps réel pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non à partir du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, de sorte que le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le socle (Foundation) ; main.tf ne le transmet pas, donc la valeur par défaut propre à App_GKE s'applique - le même schéma inerte que job_execution_wait_timeout. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Acheminez les alertes de surveillance vers des personnes et apposez des libellés d'attribution des coûts sur chaque ressource, puis consultez le tableau de bord et les alertes qui s'affichent |
| Lab 3 — Application Identity | Reconstruisez LiteLLM avec un nouveau `application_version`, renommez ce que voient les opérateurs et découvrez ce que la version sélectionne |
| Lab 4 — Runtime & Scaling | Mettez à l'échelle LiteLLM avec le HPA, choisissez entre VPA et HPA, et observez un changement de processeur/mémoire remplacer le pod |
| Lab 5 — Environment Variables & Secrets | Injectez une configuration simple et des secrets Secret Manager (tels qu'une clé API de fournisseur) dans le pod, sans perdre les propres valeurs par défaut du module |
| Lab 6 — GKE Backend Config | Façonner le service Kubernetes (ports, affinité), la stratégie de déploiement progressif et le délai de grâce, et verrouiller l'espace de noms avec une NetworkPolicy sans perturber le trafic |
| Lab 7 — StatefulSet / PVC | Convertissez la charge de travail en un StatefulSet avec un disque persistant par pod et **prouvez** la persistance avec un enchaînement écriture-redémarrage-lecture |
| Lab 9 — Reliability | Maintenez la passerelle disponible lors des mises à niveau des nœuds grâce à un PodDisruptionBudget et deux réplicas |
| Lab 10 — Observability | Lisez les sondes de vivacité et de disponibilité (readiness) de LiteLLM, découvrez comment le chemin de vivacité pilote la vérification de santé de la passerelle, et ajoutez un test de disponibilité ainsi qu'une alerte personnalisée |
| Lab 11 — Workload Automation | Enchaînez vos propres jobs après le `db-init` de LiteLLM, ajoutez un CronJob planifié et un service frère que le pod de LiteLLM atteint via une URL injectée |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la politique ; parcourez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Activez le montage NFS partagé (que LiteLLM lui-même n'utilise pas), prouvez que les fichiers qui s'y trouvent surviennent à un redémarrage, et observez le changement de stratégie de déploiement |
| Lab 14 — Cloud Storage | Provisionnez un bucket, montez-le dans le pod avec GCS Fuse, écrivez-le et chiffrez-le avec CMEK |
| Lab 16 — Database Backend | Découvrez quels paramètres de base de données nomment réellement la base de données de LiteLLM, ajoutez des alias de variables d'environnement et effectuez une véritable rotation de mot de passe |
| Lab 17 — Backup & Maintenance | Planifiez le CronJob d'export de la base de données, exécutez une sauvegarde à la demande et voyez quel fichier une restauration lit réellement |
| Lab 18 — Custom SQL Scripts | Exécutez vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données LiteLLM |
| Lab 19 — Access & Networking | Inspectez l'équilibreur de charge Gateway API derrière lequel LiteLLM s'exécute déjà, déplacez-le vers votre propre domaine et contrôlez son IP statique |
| Lab 20 — Identity-Aware Proxy | Exigez une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant quiconque n'accède à la passerelle, et observez l'impact sur les clients API |
| Lab 21 — Cloud Armor, CDN & Redis | Attachez un WAF Cloud Armor qui bloque les injections SQL/XSS et limite le débit, comprenez pourquoi le CDN ne convient pas à une passerelle et voyez quelles variables Redis atteignent LiteLLM |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activez la journalisation d'audit du projet ; parcourez un périmètre de contrôles de service VPC en mode simulation (dry-run) |
