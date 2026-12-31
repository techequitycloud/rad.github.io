---
title: "FreshRSS sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez FreshRSS sur GKE Autopilot dans votre propre projet Google Cloud (installation guidée, vérification, opérations, observabilité et suppression)."
---

<!-- translated-from: docs/labs/FreshRSS_GKE.md @ ce7fdd13 sha256:ce361daaaf8c -->

# FreshRSS sur GKE Autopilot — Guide de lab {#freshrss-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/FreshRSS_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (Tâches 1 et 2) environ 45 à 60 minutes, dont la majeure partie est consacrée au build de l'image, au premier déploiement et au certificat HTTPS ; chaque lab de fonctionnalité prend 10 à 45 minutes ; l'ensemble des labs de bout en bout prend environ 9 heures.

FreshRSS est un agrégateur de flux RSS et Atom libre et auto-hébergé, écrit en PHP : un lecteur de news multi-utilisateur qui expose également les API Google Reader et Fever pour les clients mobiles. Le module **FreshRSS on GKE Autopilot** crée une image conteneur légère avec Cloud Build (`FROM freshrss/freshrss:<tag>` ; la valeur par défaut `latest` résout vers la version épinglée `1.31.1`) et l'exécute sous forme de **Deployment** à réplica unique sur le cluster GKE Autopilot partagé, avec Apache à l'écoute sur le port **80** et un sidecar Cloud SQL Auth Proxy sur `127.0.0.1:5432`.

Ce que le module assemble :

- **PostgreSQL 15** sur l'instance Cloud SQL partagée. Un job `db-init` crée la base de données et l'utilisateur ; le programme d'installation de FreshRSS crée les tables lors du premier démarrage.
- **Un point d'entrée de plateforme** intégré dans l'image. À chaque démarrage, il génère les arguments d'installation de FreshRSS à partir des variables `DB_*` injectées (hôte `127.0.0.1` sur GKE), du secret du mot de passe administrateur et de l'URL publique, puis délègue au point d'entrée de l'image, qui installe FreshRSS **uniquement si `data/config.php` n'existe pas encore**, démarre le cron de rafraîchissement des flux (`CRON_MIN = "*/15"`) et lance Apache.
- **Le répertoire de données sur NFS.** `enable_nfs` est activé par défaut et le partage est monté sur `/var/www/FreshRSS/data` — le propre répertoire de données de FreshRSS, contenant `config.php` (notamment la connexion à la base de données), les favicons, les caches et les fichiers par utilisateur. Étant donné que `config.php` survit aux remplacements de pods, l'installation s'exécute **une seule fois** : les modifications ultérieures du mot de passe de la base de données ou de l'URL publique ne s'y appliquent pas (Labs 16 et 19).
- **Une passerelle HTTPS par défaut.** `enable_custom_domain` utilise par défaut `true` et `reserve_static_ip` utilise `true`, de sorte que le déploiement de base est servi sur `https://<a-b-c-d>.nip.io` via un équilibreur de charge global doté d'un certificat géré par Google, et non sur une adresse IP nue.
- **Un mot de passe administrateur généré** dans Secret Manager, utilisé pour le compte `admin` que le point d'entrée crée lors de la première installation.

Le déploiement utilise la stratégie déduite **Recreate** (NFS est monté) ; par conséquent, une mise à jour arrête l'ancien pod avant de lancer le nouveau : une courte interruption de service, mais jamais deux pods FreshRSS n'écrivent sur le même partage et n'exécutent le même cron en même temps.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur la lecture de flux. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie un socle de base, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 et 2).** Déployez un socle avec les valeurs par défaut, connectez-vous et vérifiez-le. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables du formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après le socle, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes : configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Opérations, observation, dépannage, suppression (Tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code de socle (Foundation) partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas forcément été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle s'appuie :

- *Vérifié sur* un autre module : l'étape y a été exécutée et ce module utilise le même code de socle (Foundation).
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu du lab {#lab-menu}

| Lab | Groupe | Objectif (ce que vous saurez faire) | Durée | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer FreshRSS avec les valeurs par défaut, se connecter en tant que `admin` et identifier chaque ressource créée | 45–60 min | Socle | Aucune |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des destinataires et étiqueter chaque ressource avec des libellés d'attribution des coûts, puis consulter le tableau de bord et les alertes générés | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms des ressources, et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le pod FreshRSS, le maintenir à un seul réplica et apprendre quels paramètres d'exécution prennent effet et lesquels n'ont aucun effet | 30 min | Oui (davantage de pods) | Aucune |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration en clair et des secrets Secret Manager dans le pod, et observer le déplacement automatique des valeurs sensibles vers un Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Isoler l'espace de noms avec une NetworkPolicy sans interrompre la récupération des flux, et ajuster les délais de fermeture et de déploiement | 25 min | Non | Aucune |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en StatefulSet avec un disque dédié par pod sur un chemin séparé, **prouver** la persistance et comprendre pourquoi le répertoire de données reste sur NFS | 35 min | Oui (un disque de 10 Go par pod) | Aucune |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner la consommation de l'espace de noms avec un ResourceQuota dimensionné pour que les mises à jour progressives continuent de fonctionner | 15 min | Non | Aucune |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Comprendre pourquoi un FreshRSS à réplica unique ne dispose pas de PodDisruptionBudget et ajouter des contraintes de répartition topologique (topology spread constraints) | 20 min | Oui (un second pod) | Aucune |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster la `liveness_probe` sur `/i/` (qui pilote également la sonde de santé de la passerelle), et ajouter un test de disponibilité (uptime check) et une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucune |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés (et observer l'impact sur `db-init`), un CronJob planifié et un service connexe joint par FreshRSS via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucune |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Vérifier que le répertoire de données de FreshRSS est le partage NFS, et prouver que `config.php` et vos fichiers survivent à un redémarrage | 20 min | Non | Aucune |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur web et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucune |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Découvrir quelles variables Redis le module injecte — sur une application qui n'utilise pas Redis | 15 min | Non | Aucune |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Identifier les paramètres de base de données modifiables à chaud, l'emplacement des identifiants de base de données pour FreshRSS et la prudence requise lors de la rotation des mots de passe | 30–40 min | Faible (job de rotation et déclencheur) | Aucune |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifier le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et comprendre les prérequis d'une restauration | 25 min | Faible (bucket de sauvegarde) | Aucune |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données de l'application | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspecter la passerelle HTTPS et le certificat `nip.io` du socle, et observer l'impact d'un changement de domaine ou d'adresse IP sur l'URL de base enregistrée par FreshRSS | 40 min | Oui (équilibreur de charge global + IP) | Propre domaine optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une authentification Google devant FreshRSS avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les injections SQL/XSS et limite le taux de requêtes, et observer ce que `enable_cdn` fait et ne fait pas | 35 min | Oui (règle Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer FreshRSS sur GKE Autopilot depuis la plateforme RAD, vous connecter en tant qu'administrateur généré et localiser chaque ressource provisionnée.
- Expliquer où FreshRSS conserve sa configuration et pourquoi l'installation au premier démarrage épingle le mot de passe de la base de données et l'URL publique dans `config.php`.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en relisant l'objet déployé.
- Exploiter, observer, dépannner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, le serveur NFS, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, plus `gke-gcloud-auth-plugin` ; `gcloud auth login` et `gcloud auth application-default login` terminés.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tous les autres paramètres — y compris chaque paramètre des labs de fonctionnalités ci-dessous — se modifient ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="freshrss"            # application_name (Group 3) — also the container name
export TENANT="demo"            # tenant_id (Group 1)

export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
export LOCATION=$(gcloud container clusters list --project="$PROJECT" --format="value(location)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --location="$LOCATION" --project="$PROJECT"

# service_name = application_name + tenant_id + an 8-character hash; the namespace has the same name
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"                       # Deployment / Service / job prefix
export PREFIX="${SERVICE#${APP}}"          # tenant prefix (Gateway, PDB, NetworkPolicy, admin secret)
export WL="deploy/$SERVICE"
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Deux autres proviennent du déploiement en cours et sont définies dans la tâche 1 : `HOST` (le nom de la `nip.io` de la Gateway) et `URL`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Sécurité des mises à jour.** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées propres au module. Un champ marqué comme update-safe peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce drapeau affiche un avertissement avant la modification, car celle-ci peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non marqués sont en lecture seule — c'est la protection de la plateforme pour un déploiement de production, pas un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis continuez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors d'une mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel (bring-your-own project).
- **La validation au moment du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue au stade du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en montrent délibérément un exemple.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis faites un **Revert** (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause d'un changement.
- **Vérifier en relisant la ressource déployée.** Chaque étape de vérification lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'1TP9Q ou une séquence écriture-redémarrage-lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres ont renvoyé un succès (vert) tout en ne modifiant rien (cela est signalé dans la section *Watch out for* de chaque lab). Un apply réussi ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

La base (baseline) correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer ; il est donc traité ici plutôt que dans un lab dédié.

Ce que les valeurs par défaut vous apportent : un pod FreshRSS (limites de 1 vCPU / 2 Gio) avec le sidecar Cloud SQL Auth Proxy, dans un **Deployment** avec `min_instance_count = max_instance_count = 1` ; une base de données PostgreSQL 15 et un utilisateur sur l'instance Cloud SQL partagée ; le partage NFS monté sur `/var/www/FreshRSS/data` ; une Gateway avec une IP statique globale et un certificat géré par Google pour `<a-b-c-d>.nip.io` ; un secret Secret Manager contenant le mot de passe administrateur ; et le bucket `gcs-<service>-backups`.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **FreshRSS (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id` et laissez tout le reste par défaut. Si un déploiement FreshRSS s'exécute déjà sur le même tenant dans ce projet — y compris la variante Cloud Run, qui partage les noms du tenant —, définissez un `tenant_id` distinct et mettez à jour `TENANT`. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si nécessaire, puis compile l'image, crée la base de données et l'utilisateur (jobs `db-create` et `db-init`), l'espace de noms, le Deployment, la Gateway et son certificat. Un premier déploiement prend environ **25 à 40 minutes** ; le pipeline de création de la plateforme exécute automatiquement un second apply compatible Kubernetes sur un cluster neuf.

3. Relancez le bloc de variables d'environnement de la section **Prerequisites**, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,pvc,jobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy -n "$NS"
   ```

   Attendez-vous à trouver un Deployment `$SERVICE` avec un pod `2/2` (FreshRSS et `cloud-sql-proxy`), un Service de type `ClusterIP` (pendant que la Gateway est active, un paramètre `LoadBalancer` est créé en tant que `ClusterIP`), un HPA épinglé à 1, aucun PDB (omis pour un seul réplica), des jobs `db-create` et `db-init` terminés, et une Gateway `$PREFIX-gateway`.

4. Recherchez l'adresse publique :

   ```bash
   export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
   export HOST="${GW_IP//./-}.nip.io"
   export URL="https://$HOST"
   echo "$URL"
   gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
     --format="table(name,managed.domains,managed.state)"          # wait for ACTIVE
   ```

   Les **Outputs** du déploiement affichent la même adresse que `service_url`. Une nouvelle Gateway peut prendre 5 à 15 minutes après `PROGRAMMED`, et le certificat 10 à 60 minutes ; en attendant, utilisez `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80` et `http://localhost:8080/i/`.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | ID d'un projet Google Cloud dans lequel le module GCP_Services a été déployé. Tous les noms de ressources, attributions IAM et activages d'API sont cantonnés à ce projet (par ex. 'my-project-123'). |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par ex. 'us-central1'). Utilisée comme solution de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |
| `tenant_id` | `"demo"` | **Non** | Identifiant de tenant utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par ex. prod, dev, t1) — la limite supérieure est fixée par la limite de 30 caractères des ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Santé via l'équilibreur de charge.** `/i/` est le chemin de la sonde de vivacité et le chemin de la vérification de santé de la Gateway :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/i/"                     # 200
   curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "$URL/"        # 302 .../i/?rid=...
   curl -s "$URL/i/" | grep -o "<title>[^<]*</title>"                      # Login · FreshRSS
   ```

   *Ces trois éléments ont été enregistrés via la Gateway sur ce module lors d'un test précédent.* Un code 503 renvoyé par la Gateway alors que le pod est sain signifie que la vérification de santé échoue : voir la Tâche 5.

2. **Connexion.** L'utilisateur est `admin` ; le mot de passe se trouve dans Secret Manager :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="secret-${PREFIX}-${APP}-admin-password"; echo
   ```

   Ouvrez `$URL` dans un navigateur, connectez-vous et ajoutez un flux (par exemple un flux RSS que vous lisez). *La connexion et l'ajout d'un flux n'ont pas été exécutés dans l'enregistrement du test.*

3. **Lire le câblage :**

   ```bash
   kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}{.spec.template.spec.containers[0].livenessProbe.httpGet.path}{"\n"}'
   # Recreate   /i/
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo DB_HOST=$DB_HOST DB_NAME=$DB_NAME CRON_MIN=$CRON_MIN GKE_SERVICE_URL=$GKE_SERVICE_URL'
   kubectl logs -n "$NS" "$WL" -c "$APP" | grep -m1 "DB host resolved"   # FreshRSS DB host resolved to: 127.0.0.1
   ```

4. **Où réside la configuration :**

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /var/www/FreshRSS/data      # an NFS filesystem
   kubectl exec -n "$NS" "$WL" -c "$APP" -- ls /var/www/FreshRSS/data         # config.php, cache, favicons, users, ...
   ```

   `config.php` sur le partage est ce qui permet à FreshRSS de ignorer l'assistant d'installation à chaque démarrage ultérieur.

5. **Le cron de rafraîchissement des flux est en cours d'exécution :**

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'cat /proc/[0-9]*/comm | grep -c "^cron"'
   ```

   *Un test précédent a enregistré deux processus cron dans le pod.* Les flux sont rafraîchis toutes les 15 minutes, même si personne n'est connecté, car le pod GKE continue de tourner.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'imputation des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent à un espace de noms, un Deployment et un bucket **déjà existants**.
**Temps :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Par défaut | Update-safe | Rôle |
|---|---|---|---|
| `support_users` | `[]` | Oui | Destinataires des e-mails d'alerte Cloud Monitoring. Une liste non vide active également la surveillance : un canal de notification par e-mail par adresse, des alertes d'utilisation du CPU et de la mémoire, ainsi qu'un tableau de bord GKE. Ne confère aucun accès IAM. |
| `resource_labels` | `{}` | Oui | Libellés sous forme de paires clé-valeur appliqués à toutes les ressources créées par ce module. À utiliser pour appliquer les politiques organisationnelles de étiquetage telles que le centre de coûts, l'environnement ou l'équipe propriétaire (ex. &#123; environment = "dev", team = "platform" }). |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que des canaux de notification, deux politiques d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour sur place** sur l'espace de noms, le Deployment, les objets de compte de service et les buckets. Rien n'est remplacé. ~5 minutes.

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

Attendu : les deux libellés présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `FreshRSS - GKE Dashboard (…)` (nommé d'après `application_display_name`, Lab 3). Google envoie un e-mail de vérification aux nouvelles adresses de notification. *Libellés, canaux et alertes par défaut vérifiés sur `App_GKE` ; non réexécutés sur FreshRSS.*

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/i/" >/dev/null; done`) pour voir les graphiques de CPU bouger.

#### Points de vigilance {#watch-out-for}

- Les clés et valeurs des libellés doivent être en minuscules (règles des libellés GCP). Un libellé invalide fait échouer l'apply sur la première ressource GCP qui le rejette.
- `support_users` sert uniquement à l'envoi d'alertes. L'accès à l'application est contrôlé par IAP (Lab 20) et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

Le retour arrière supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance active).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, épingler une version de FreshRSS et savoir quel champ d'identité ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et une description et trouver où ils apparaissent · épingler `application_version` et observer un redéploiement consécutif à un rebuild · comprendre pourquoi `application_name` est fixe.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** `support_users` du Lab 2 permet l'existence du tableau de bord, qui est l'endroit où le nom d'affichage s'affiche.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Par défaut | Update-safe | Rôle |
|---|---|---|---|
| `application_name` | `"freshrss"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le déploiement Kubernetes, le dépôt Artifact Registry et les secrets Secret Manager. Doit être en minuscules, commencer par une lettre et ne contenir aucun espace (ex. 'freshrss', 'freshrss-prod'). |
| `application_display_name` | `"FreshRSS"` | Oui | Nom lisible par l'homme pour l'application. Affiché dans l'interface de la plateforme et les tableaux de bord de surveillance (ex. 'FreshRSS', 'FreshRSS Production'). |
| `application_description` | `"FreshRSS wiki on GKE Autopilot"` | Oui | Brève description de l'objectif de l'application. Remplit les annotations du déploiement Kubernetes et la documentation de la plateforme (ex. 'Gestion des actifs FreshRSS sur GKE'). |
| `application_version` | `"latest"` | Oui | Tag d'image pour l'image officielle linuxserver/freshrss et version de suivi du déploiement. À modifier pour déployer une autre version (ex. 'latest', 'version-v24.10'). |

**Ce que font les champs FreshRSS de ce groupe.**

- `application_display_name` devient le nom du tableau de bord Cloud Monitoring. Il ne modifie pas
  le titre propre de FreshRSS, qui est défini dans la configuration de FreshRSS.
- `application_description` est uniquement de la documentation (sa valeur par défaut qualifie toujours FreshRSS de "wiki").
- `application_version` est le tag `freshrss/freshrss` avec lequel le wrapper est build `FROM`, passé comme argument de build `FRESHRSS_VERSION` (et non `APP_VERSION`, que le socle définit lui-même).
- `latest` est traduit vers le `1.31.1` épinglé ; toute autre valeur est utilisée telle quelle. Le texte d'aide du formulaire mentionne `linuxserver/freshrss` et `version-v24.10`, qui décrivent une image différente —
  utilisez un tag `freshrss/freshrss`.
- `application_name` (`freshrss`) est la base de chaque nom de ressource et du nom du conteneur.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "FreshRSS (lab)"
application_description  = "FreshRSS feed reader - lab"
application_version      = "<an exact freshrss/freshrss tag, e.g. 1.31.1>"
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Un changement de version déclenche un build Cloud Build et remplace le pod (Recreate : une courte
interruption). Au prochain démarrage, FreshRSS trouve `config.php` et applique ses propres migrations de schéma
si la nouvelle version en comporte. ~8–10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "FreshRSS (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'
curl -s -o /dev/null -w "%{http_code}\n" "$URL/i/"                      # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /var/www/FreshRSS/data/applied_migrations.txt | tail -3
```

*Montée de version, build et déploiement vérifiés sur `App_GKE` ; un changement de version de FreshRSS n'a pas été testé.*

#### Pour aller plus loin {#explore-further-1}

- Trouvez `FRESHRSS_VERSION` parmi les arguments de build dans le journal de l'historique récent **Cloud Build → History**.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ou `tenant_id`) après le premier déploiement.** Tous deux sont intégrés dans chaque nom de ressource ; un changement crée un nouvel espace de noms, une nouvelle base de données et de nouveaux buckets, et supprime les anciens — y compris la base de données.
- Passer à une version de FreshRSS plus ancienne que celle qui a migré la base de données en dernier n'est pas pris en charge par FreshRSS.
- Un tag qui n'existe pas fait échouer l'étape `FROM` dans Cloud Build ; le pod conserve l'image précédente.

#### Rétablir {#revert-1}

```hcl
application_display_name = "FreshRSS"
application_description  = "FreshRSS wiki on GKE Autopilot"
```

Laissez `application_version` sur la version vers laquelle vous avez migré.

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** Dimensionner le pod FreshRSS, comprendre pourquoi il reste à un réplica et apprendre quels paramètres d'exécution prennent effet ou non.

**Vous allez :** lire l'HPA épinglé à un réplica · modifier la taille du pod et le voir remplacé · constater que le plan refuse un VPA avec un minimum supérieur à 1 · vérifier les paramètres de taille PHP par rapport à ce que le conteneur utilise réellement.
**Durée :** 25-30 min · **Coût :** le pod plus grand est facturé à sa taille jusqu'à ce que vous fassiez un retour arrière · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | `false` provisionne l'infrastructure sous-jacente (base de données, stockage, espace de noms) sans la charge de travail. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active l'autoscaling vertical des pods (VPA), qui ajuste automatiquement les requêtes de CPU et de mémoire pour les pods en fonction de l'utilisation observée. Recommandé pour les clusters GKE Autopilot, qui facturent selon la consommation réelle des ressources — des requêtes correctes réduisent les coûts. Laissez à false pour gérer manuellement les requêtes de ressources via container_resources. |
| `container_image_source` | `"custom"` | **Non** | Détermine la source de l'image de conteneur. FreshRSS intègre un petit build personnalisé superposé à l'image officielle freshrss/freshrss (un petit point d'entrée de plateforme qui résout l'hôte Cloud SQL et pilote le CLI d'installation de FreshRSS), c'est pourquoi la valeur par défaut est 'custom'. Utilisez 'prebuilt' uniquement avec un container_image fourni en externe. (ex. 'prebuilt' ou 'custom') |
| `min_instance_count` | `1` | Oui | HPA `minReplicas`. Le plancher de l'HPA n'est jamais inférieur à 1 — `0` est traité comme 1 sur GKE. |
| `max_instance_count` | `1` | Oui | HPA `maxReplicas` ; également le plafond de coûts. Doit être supérieur ou égal à min (vérification au moment du plan). |
| `container_image` | `""` | Oui | Remplacement de l'URI de l'image de conteneur. Laissez vide pour utiliser l'image officielle linuxserver/freshrss avec le tag application_version. Ne remplacez cette valeur que si vous construisez votre propre image. (ex. 'linuxserver/freshrss:latest') |
| `container_port` | `80` | Oui | Port sur lequel le conteneur écoute ; le Service le cible. Doit correspondre à l'application (le gunicorn de l'exemple écoute sur le port 8080). |
| `container_resources` | `null` | Oui | Requêtes et limites de ressources en CPU, mémoire et stockage éphémère optionnel pour le conteneur. Les limites plafonnent les ressources maximales qu'un conteneur peut consommer ; les requêtes informent la planification et la facturation GKE Autopilot. Remplace les valeurs par défaut de l'application. Exemple : &#123; cpu_limit = "1000m", memory_limit = "2Gi", cpu_request = "500m", mem_request = "1Gi" }. |
| `timeout_seconds` | `300` | Oui | Délai d'attente (timeout) du backend écrit dans l'objet `GCPBackendPolicy` (`timeoutSec`) de la Gateway. Prend effet une fois que la Gateway existe (Labs 19–21). |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Utilisez 'http1' pour le protocole HTTP/1.1 standard (par défaut pour la plupart des applications), ou 'h2c' pour HTTP/2 en clair (requis pour les services gRPC). |
| `container_build_config` | voir `variables.tf` | Oui | Paramètres Cloud Build : `dockerfile_path`, `dockerfile_content`, `context_path`, `build_args`, `artifact_repo_name`, `base_image`. |
| `enable_image_mirroring` | `true` | **Non** | Copie une image externe dans Artifact Registry avant le déploiement (évite les limites de taux de Docker Hub). |
| `enable_cloudsql_volume` | `true` | Oui | Ajoute le sidecar Cloud SQL Auth Proxy ; l'application accède à la base de données sur `127.0.0.1`. Doit être `false` lorsque `database_type = "NONE"` (vérification au moment du plan). |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Paramètre du chemin de socket. Sur GKE, le proxy écoute sur le bouclage TCP (loopback) et ce chemin n'est pas monté dans le conteneur de l'application, il n'a donc aucun effet visible. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. À utiliser pour une configuration avancée de GKE ou de l'équilibreur de charge (load balancer) non exposée en tant qu'attribut Terraform direct. (ex. &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Oui | Étiquettes personnalisées appliquées spécifiquement à la ressource Service Kubernetes. Celles-ci s'ajoutent à resource_labels et peuvent être utilisées pour l'attribution des coûts par service ou pour le regroupement opérationnel. (ex. &#123; category = "production", tier = "frontend" }) |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur FreshRSS. Spécifiée en millicores (ex. '1000m' = 1 vCPU) ou en nombres entiers (ex. '2'). Augmentez cette valeur pour les sites à fort trafic ou lors de l'utilisation de FreshRSS avec des plugins gourmands. (ex. '1000m', '2000m') |
| `memory_limit` | `"2Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur FreshRSS. Spécifiée en Mo ou Go (ex. '512Mi', '2Gi'). FreshRSS avec des plugins courants nécessite généralement au moins 512Mi ; augmentez cette valeur pour les grandes médiathèques ou les sites à forte concurrence. (ex. '2Gi', '4Gi') |
| `php_memory_limit` | `"512M"` | Oui | Limite de mémoire PHP pour le processus FreshRSS. À augmenter lors de l'importation d'une grande liste d'abonnements OPML ou lors de la mise à jour de nombreux flux en un seul lancement de cron. Doit être inférieure ou égale à memory_limit. (ex. '256M', '512M') |
| `upload_max_filesize` | `"64M"` | Oui | Taille maximale d'un fichier unique pouvant être téléchargé via le gestionnaire de médias FreshRSS ou pour les favicons de grands flux. Doit être inférieure ou égale à post_max_size. (ex. '64M', '256M') |
| `post_max_size` | `"64M"` | Oui | Taille maximale d'un corps de requête HTTP POST complet accepté par PHP. Doit être supérieure ou égale à upload_max_filesize pour autoriser le téléchargement de médias de la taille configurée. (ex. '64M', '256M') |

**Comment fonctionnent les champs FreshRSS ici.**

- **Dimensionnement.** Si `container_resources` est laissé à `null`, le wrapper le construit à partir de `cpu_limit`
  (`1000m`) et `memory_limit` (`2Gi`). Quoi qu'il en soit, une valeur modifiée remplace le pod par la nouvelle
  taille.
- **`php_memory_limit`, `upload_max_filesize`, `post_max_size`** sont comparés entre eux au moment
  du plan (`upload_max_filesize` ne doit pas dépasser `post_max_size`) et transmis à la configuration de l'application
  FreshRSS — qui ne les utilise jamais. Rien ne les définit en PHP, de sorte que les valeurs par défaut
  PHP de l'image s'appliquent, quelle que soit la valeur saisie.
- **`container_port`** (80) doit correspondre à Apache dans l'image.
- **`enable_cloudsql_volume = true`** est ce qui ajoute le sidecar Cloud SQL Auth Proxy ; FreshRSS
  s'y connecte sur `127.0.0.1`. Ne le désactivez pas.
- **`container_image_source = "custom"`** construit le wrapper avec le point d'entrée de la plateforme. Avec
  `"prebuilt"` et l'image officielle standard, il n'y a pas de point d'entrée pour mapper `DB_*` dans le programme
  d'installation de FreshRSS, de sorte qu'une installation fraîche ne configurerait pas la base de données. *Non testé.*
- **`min_instance_count` / `max_instance_count`** (1/1) pilotent l'HPA. Conservez un seul réplica : chaque
  pod lance le cron de rafraîchissement des flux, de sorte que deux pods rafraîchiraient chaque flux deux fois.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
container_resources = {
  cpu_limit    = "1000m"
  memory_limit = "3Gi"          # the pod is replaced with this size (see Verify)
  cpu_request  = "500m"
  mem_request  = "1Gi"
}
php_memory_limit    = "1024M"   # see Verify: nothing changes in PHP
upload_max_filesize = "128M"
post_max_size       = "128M"
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. L'apply est validé. ~3-5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                     # MINPODS 1  MAXPODS 1
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
kubectl exec -n "$NS" "$WL" -c "$APP" -- php -r 'echo ini_get("memory_limit"), " ", ini_get("upload_max_filesize"), " ", ini_get("post_max_size"), "\n";'
```

Attendu : les colonnes de ressources affichent les tailles que vous avez définies (CPU `1` / `3Gi` ; Autopilot peut arrondir une taille à une valeur qu'il autorise) : le pod est remplacé par la nouvelle taille (*lu à partir du code, `App_GKE/container_sizes.tf`*). PHP indique les propres valeurs de l'image et non `1024M`/`128M`. *La vérification PHP lit le chemin du code (les valeurs ne sont pas consommées) ; elle n'a pas été exécutée lors de l'enregistrement du test.* (`php -r` rapporte la configuration CLI ; le PHP d'Apache utilise la configuration web de l'image, que le module ne touche pas non plus.)

#### Explorer plus en profondeur {#explore-further-2}

- **Prouvez la protection du plan :** définissez `upload_max_filesize = "128M"` avec `post_max_size = "64M"` — le
  plan échoue. Définissez ensuite `enable_vertical_pod_autoscaling = true` avec `min_instance_count = 2` : le
  plan échoue car le VPA supprime l'HPA.

#### Points de vigilance {#watch-out-for-2}

- Sur Autopilot, vous payez pour les **requêtes (requests)** ; des requêtes non définies équivalent aux limites (2 Go ici).
- `max_instance_count > 1` exécute le cron dans chaque pod et place plusieurs processus Apache sur un seul partage NFS.

#### Retour arrière {#revert-2}

```hcl
container_resources = null
php_memory_limit    = "512M"
upload_max_filesize = "64M"
post_max_size       = "64M"
```

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** transmettre de manière sécurisée la configuration et les secrets au pod — valeurs en clair sous forme de variables d'environnement, secrets Secret Manager via la synchronisation Secret Manager de GKE, et valeurs en clair d'apparence sensible automatiquement déplacées hors de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter comme variable d'environnement · ajouter des variables d'environnement en clair · observer une valeur nommée comme un jeton devenir un `secretKeyRef` · lire le calendrier de rotation.
**Durée :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en clair sur le conteneur de l'application. `$(GKE_SERVICE_URL)` dans une valeur est remplacé par l'URL du service. |
| `secret_environment_variables` | `{}` | Oui | Nom de variable d'environnement → **nom de secret** Secret Manager. La valeur est synchronisée dans le Secret de l'espace de noms `<PREFIX>-secrets` et injectée avec `secretKeyRef` ; le compte de service de la charge de travail se voit accorder l'accès à chaque secret nommé. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de notification de rotation sur les secrets gérés par le module (le suffixe `s` est obligatoire). Publie une notification ; ne fait aucune rotation par elle-même — voir le lab 16 pour la rotation réelle des mots de passe de base de données. |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création ou la mise à jour d'un secret avant l'exécution des étapes dépendantes. |

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant fait échouer le déploiement). Éinglez le réplica à votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

**Quelles variables d'environnement FreshRSS lit.** FreshRSS tire ses paramètres de `config.php`,
et non de l'environnement. Les variables qui comptent sont celles que le point d'entrée de l'image lit au démarrage :
`CRON_MIN` (calendrier d'actualisation des flux), `TZ`, et les variables d'installation `FRESHRSS_*` — qui n'agissent que
lors d'une première installation. Vos valeurs sont fusionnées par-dessus celles du module (`FRESHRSS_ADMIN_USER = "admin"`,
`FRESHRSS_LANGUAGE = "en"`, `TZ = "UTC"`, `CRON_MIN = "*/15"`), ce lab modifie donc le calendrier d'actualisation comme effet visible.

Puis dans **Update** :

```hcl
environment_variables = {
  CRON_MIN      = "*/30"                    # FreshRSS feed refresh every 30 minutes
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/i/"   # sentinel replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Update**. Le secret est ajouté au SecretSync, les Secrets Kubernetes sont mis à jour et le pod est redémarré (rolling). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv CRON_MIN LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> */30 / https://<a-b-c-d>.nip.io/i/ / lab-secret-value / not-really-secret
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'crontab -l 2>/dev/null || cat /etc/crontab' | grep -i actualize
# the refresh line now runs at */30

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/i/
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Un pod qui est `2/2 Running` constitue ici une preuve en soi : un `secretKeyRef` impossible à résoudre empêche un pod de démarrer. *Les variables en clair, sentinelles et adossées à des secrets ont été vérifiées sur `App_GKE` ; l'effet `CRON_MIN` repose sur le point d'entrée de l'image en amont qui écrit le planning cron au démarrage, ce qui n'a pas été testé ici — le contrôle `crontab` ci-dessus constitue la preuve.*

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes effectue une rotation toutes les **120 s** environ, donc en 1 à 2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus **en cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom avec un double souligné (`LAB__KEY`) et observez le rejet de la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait aucune rotation — il programme uniquement des notifications.
- Les variables d'installation `FRESHRSS_*` ne modifient rien sur un déploiement en cours d'exécution : l'installateur a déjà exécuté et `config.php` existe.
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

> **Objectif :** isoler l'espace de noms FreshRSS à l'aide d'une NetworkPolicy sans interrompre la récupération des flux, et affiner les délais d'arrêt et de déploiement, tout en maintenant le chemin du répartiteur de charge opérationnel.

**Vous allez :** activer la segmentation réseau ; prouver que FreshRSS joint toujours Cloud SQL et Internet en HTTPS ; voir quels flux la politique bloquerait ; ajuster la période de grâce et le délai d'expiration du déploiement.
**Durée :** 25 min · **Coût :** aucun · **Prérequis / configuration externe :** Multi-Cluster Services nécessite un fleet enregistré ; le service mesh nécessite Cloud Service Mesh — tous deux facultatifs et non requis pour ce lab.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Oui | Active les Multi-Cluster Services (MCS) en créant un ServiceExport pour l'application. Permet au service d'être consommé depuis d'autres clusters GKE du même fleet. Nécessite l'activation de la fonctionnalité GKE Hub Multi-Cluster Services sur le cluster. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **Non** | Active l'injection du maillage de services Istio pour l'espace de noms de l'application. Lorsque la valeur est vraie (true), le module ajoute le label 'istio-injection: enabled' à l'espace de noms, ce qui amène Istio à injecter un sidecar Envoy dans chaque pod. Nécessite l'installation de Cloud Service Mesh ou Anthos Service Mesh sur le cluster. |
| `service_type` | `"LoadBalancer"` | **Non** | `LoadBalancer` (IP L4 externe), `ClusterIP` (interne), `NodePort`. Tant qu'une Gateway est utilisée (lab 19, CDN ou Cloud Armor), `LoadBalancer` est créé en tant que `ClusterIP`, la Gateway constituant ainsi la seule entrée publique. |
| `workload_type` | `null` | **Non** | `Deployment` ou `StatefulSet`. Voir le lab 7. |
| `termination_grace_period_seconds` | `30` | Oui | Période de grâce SIGTERM → SIGKILL (0–3600). |
| `enable_network_segmentation` | `false` | **Non** | Crée la NetworkPolicy `<PREFIX>-namespace-isolation` restreignant le trafic entrant et sortant. |
| `gke_cluster_name` | `""` | **Non** | Cluster cible ; vide = découvrir le cluster Services_GCP. |
| `namespace_name` | `""` | **Non** | Espace de noms explicite ; vide = `SERVICE`. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site ainsi que ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez-y une sauvegarde. |
| `session_affinity` | `"ClientIP"` | Oui | `ClientIP` (persistants par IP client) ou `None`. |
| `deployment_timeout` | `1800` | Oui | Durée pendant laquelle l'apply attend la fin du déploiement. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (aucun temps d'arrêt, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant d'en démarrer un nouveau). Laissez vide pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

**Ce que la politique autorise.** Avec `enable_network_segmentation = true`, la NetworkPolicy
du module refuse tout ce qui n'est pas répertorié : le trafic entrant provenant des plages du répartiteur de charge et des sondes de santé de Google ainsi que de l'intérieur de l'espace de noms ; le trafic sortant vers le DNS, **le TCP 443 vers n'importe quelle adresse**, le serveur de métadonnées, la boucle locale (loopback) du proxy Cloud SQL, l'IP privée de l'instance et le serveur NFS. Les flux servis en **`http://` en clair** (port 80) ou sur un port inhabituel ne sont par conséquent plus récupérés — FreshRSS les indique comme défaillants alors que les sites fonctionnent correctement. *Lu depuis `App_GKE/network_policy.tf` ; l'effet FreshRSS n'a pas été testé.*

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 60      # let in-flight requests finish
deployment_timeout               = 2400    # first boots and big images take time
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Crée une NetworkPolicy ; le modèle de pod change (période de grâce), FreshRSS redémarre donc (Recreate). 5–10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

curl -s -o /dev/null -w "%{http_code}\n" "$URL/i/"                                          # 200: LB path and database work
kubectl exec -n "$NS" "$WL" -c "$APP" -- php -r 'echo @file_get_contents("https://www.google.com/robots.txt") ? "https ok\n" : "https blocked\n";'
kubectl exec -n "$NS" "$WL" -c "$APP" -- php -r 'echo @file_get_contents("http://www.google.com/robots.txt") ? "http ok\n" : "http blocked\n";'
# https ok / http blocked
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'   # 60
```

`/i/` s'affiche à partir de la base de données, son code 200 prouve donc la règle Cloud SQL. *Application de la NetworkPolicy vérifiée sur `App_GKE` et
`Odoo_GKE` ; non réexécuté sur FreshRSS.*

#### Pour aller plus loin {#explore-further-4}

- Démarrez un pod jetable dans un autre espace de noms et essayez de joindre FreshRSS directement — cela doit expirer (timeout) :
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/i/`.
- Dans FreshRSS, ajoutez un flux servi uniquement en `http://` et actualisez-le : il échoue tant que vous ne désactivez pas la segmentation.

#### Points de vigilance {#watch-out-for-4}

- `gke_cluster_name` et `namespace_name` ne sont pas update-safe : les modifier déplace
  l'application (et recrée la Gateway ainsi que son IP réservée). Si vous devez les fixer, fixez-les aux
  valeurs dérivées que vous voyez aujourd'hui (`$CLUSTER`, `$NS`).
- `deployment_strategy` est transmis et prend effet, bien que le texte de son formulaire indique *"Not
  referenced"*. `RollingUpdate` lancerait brièvement deux pods FreshRSS sur le même partage, la même base de données et le même cron ; la valeur déduite `Recreate` l'évite. Vérifiez avec `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}'`.
- `service_type` est converti en `ClusterIP` lorsque la Gateway est active (valeur par défaut), sa modification n'a donc
  aucun effet visible ici ; `NodePort` n'est pas converti et contourne l'IAP et Cloud Armor.
- `network_tags` est transmis mais le socle (foundation) ne l'applique à rien.
- Activer `configure_service_mesh` ou `enable_multi_cluster_service` sans la fonctionnalité
  de plateforme sous-jacente fait échouer l'apply ou ne produit aucun effet utile.

#### Rétablir {#revert-4}

`enable_network_segmentation = false`, `termination_grace_period_seconds = 30`, `deployment_timeout = 1800`.

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objective :** Donner au pod son propre disque de bloc persistant en faisant basculer la charge de travail vers un StatefulSet, prouver que les données survivent au remplacement d'un pod et comprendre pourquoi le répertoire de données de FreshRSS reste sur NFS.

**Vous allez :** convertir le Deployment en un StatefulSet avec un PVC de 10 Gio sur HDD à un chemin distinct · écrire un fichier marqueur, supprimer le pod et le relire · constater que le plan refuse deux volumes sur le chemin de données de FreshRSS.
**Durée :** 35 min · **Coût :** un disque persistant standard de 10 Gio (conservé jusqu'à sa suppression) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **Non** | `true` ajoute un modèle de PVC par pod et sélectionne automatiquement `StatefulSet` (le plan échoue si `workload_type = "Deployment"`). |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille du PVC, par ex. `"10Gi"` — requise lorsqu'il est activé (vérification au moment du plan). |
| `stateful_pvc_mount_path` | `"/var/www/FreshRSS/data"` | **Non** | Chemin du système de fichiers à l'intérieur de chaque conteneur de pod où le PVC par pod est monté. FreshRSS conserve sa configuration générée (data/config.php) et son état par utilisateur sous /var/www/FreshRSS/data — définissez stateful_pvc_enabled=true pour lui attribuer un PVC de bloc durable afin qu'il ne soit pas réinstallé à chaque redémarrage de pod. Utilisé uniquement lorsque stateful_pvc_enabled est défini sur true. (par ex. '/var/www/FreshRSS/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes utilisée pour provisionner les PVC du StatefulSet. Détermine le type de disque et le mode d'accès. Laissez à null pour utiliser la StorageClass par défaut du cluster. Pour GKE Autopilot, 'standard-rwo' (Balanced PD, ReadWriteOnce) est la valeur par défaut. (par ex. 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée `<SERVICE>-headless` (`clusterIP: None`) pour un DNS stable par pod. |
| `stateful_pod_management_policy` | `null` | Oui | `OrderedReady` ou `Parallel`. |
| `stateful_update_strategy` | `null` | Oui | `RollingUpdate` ou `OnDelete`. |
| `stateful_fs_group` | `0` | Oui | Pod `fsGroup` : Kubernetes rend le volume accessible en écriture par le groupe pour ce GID et l'ajoute aux groupes de chaque conteneur, permettant ainsi à une application sans privilèges root d'écrire. |

**Le répertoire de données de FreshRSS est déjà durable.** Il s'agit du partage NFS (Lab 13), de sorte que la configuration de base n'a pas besoin de disque. `stateful_pvc_mount_path` utilise par défaut le **même** chemin, `/var/www/FreshRSS/data`, si bien que l'activation du PVC alors que NFS est actif place deux volumes sur un même chemin, ce que le plan refuse. Ce lab monte le disque sur un chemin distinct pour montrer le mécanisme. Déplacer le répertoire de données vers un disque signifierait désactiver NFS — le nouveau disque démarrerait vide, sans `config.php`, et le point d'entrée réexécuterait l'installateur sur une base de données qui possède déjà des tables. *Ce chemin n'a pas été testé ; ne l'essayez pas sur un déploiement que vous souhaitez conserver.*

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
workload_type                  = "StatefulSet"
stateful_pvc_enabled           = true
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/srv/appdata"  # NOT /var/www/FreshRSS/data while NFS is mounted there
stateful_pvc_storage_class     = "rad-hdd-rwo"      # HDD: keeps SSD_TOTAL_GB quota free
stateful_headless_service      = true
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Le formulaire avertit : `workload_type` et `stateful_pvc_enabled` ne sont pas protégés contre les mises à jour. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une courte interruption. Environ 10 minutes. Ensuite :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/appdata /var/www/FreshRSS/data   # a block device + the NFS share

kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/i/"                           # 200: same data, same config.php
```

*La conversion en StatefulSet et le cycle écriture–redémarrage–lecture ont été vérifiés sur `App_GKE` ; non réexécutés sur FreshRSS.*

#### Pour aller plus loin {#explore-further-5}

- Définissez `stateful_pvc_mount_path = "/var/www/FreshRSS/data"` (sa valeur par défaut) alors que `enable_nfs = true` :
  le plan échoue — *« Un conteneur ne peut pas monter deux volumes sur un même chemin. »*

#### Points de vigilance {#watch-out-for-5}

- La classe par défaut du module ici est `standard-rwo` (SSD), ce qui consomme le petit quota régional `SSD_TOTAL_GB` ; ce lab utilise `rad-hdd-rwo`.
- `stateful_fs_group` ne peut être défini qu'à la création sur un StatefulSet.
- Une mise à jour de StatefulSet échoue parfois avec l'erreur *« Missing Resource Identity After Update »* (un bogue du fournisseur). Exécutez à nouveau **Update** sans modifier les paramètres.
- **Les PVC survivent au StatefulSet.**

#### Rétablir {#revert-5}

```hcl
workload_type             = null       # back to Deployment
stateful_pvc_enabled      = null
stateful_pvc_mount_path   = "/var/www/FreshRSS/data"
stateful_pvc_storage_class = "standard-rwo"
stateful_headless_service = null
```

`export WL="deploy/$SERVICE"`, puis supprimez la revendication pour cesser de payer : `kubectl delete pvc data-$SERVICE-0 -n "$NS"`.

---

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objective :** Plafonner les totaux de processeur, de mémoire et le nombre d'objets que l'espace de noms peut utiliser, dimensionnés de manière à ce que les déploiements normaux tiennent toujours.

**Vous allez :** créer un ResourceQuota doté d'une marge de sécurité · lire l'utilisation en direct par rapport à celui-ci · constater que le plan rejette une valeur mémoire exprimée en entier brut.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée le ResourceQuota `app-quota` dans l'espace de noms. |
| `quota_cpu_requests` | `""` | Oui | Requêtes de CPU totales sur l'ensemble des pods (vide = pas de limite). |
| `quota_cpu_limits` | `""` | Oui | Limites de CPU totales ; ≥ requêtes. |
| `quota_memory_requests` | `""` | Oui | Requêtes de mémoire totales. **Suffixe binaire requis** — un entier brut représente des octets et est rejeté au moment du plan. |
| `quota_memory_limits` | `""` | Oui | Limites de mémoire totales ; ≥ requêtes. Suffixe binaire requis. |

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_resource_quota = true
quota_cpu_requests    = "4"       # >= 2x what the app + sidecar + jobs request,
quota_cpu_limits      = "8"       # so a surge pod or a Job can still be admitted
quota_memory_requests = "8Gi"     # binary suffix: "8Gi", never "8"
quota_memory_limits   = "16Gi"
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.cpu, limits.memory
```

Résultat attendu : `Used` montre le pod en cours d'exécution — FreshRSS ainsi que le sidecar proxy — largement en deçà de `Hard`. *ResourceQuota vérifié sur `App_GKE` ; non réexécuté sur FreshRSS.*

#### Pour aller plus loin {#explore-further-6}

- Définissez `quota_memory_requests = "8"` : le plan échoue sur la validation des variables avant que quoi que ce soit ne soit modifié.
- Réduisez le quota juste au-dessus de l'utilisation actuelle (par ex. `quota_cpu_requests` égal à la valeur utilisée) et effectuez une montée de version ou `kubectl rollout restart "$WL" -n "$NS"`. FreshRSS utilise `Recreate`, de sorte que l'ancien pod est supprimé en premier et que le redémarrage passe toujours ; avec une stratégie RollingUpdate, le pod de surtension (surge) serait refusé (`kubectl get events -n "$NS" | grep -i quota` indique `exceeded quota`) ; c'est pourquoi le lab dimensionne le quota à environ deux fois l'état stable.

#### Points de vigilance {#watch-out-for-6}

- Le quota comptabilise **chaque** pod de l'espace de noms, y compris les jobs d'initialisation, le CronJob de sauvegarde et les services supplémentaires (Lab 11). Dimensionnez pour le pic, pas pour l'état stable.
- Un quota qui correspond exactement à l'ensemble des éléments en cours d'exécution bloque les mises à jour progressives (rolling updates).

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objective :** Comprendre comment les paramètres de fiabilité s'appliquent à un lecteur de flux à réplica unique, et pourquoi le module omet le PodDisruptionBudget pour celui-ci.

**You will:** confirmer l'absence de PDB à un réplica · ajouter des contraintes de répartition topologique (topology spread constraints) et les observer sur la spécification du pod · comprendre pourquoi deux répliques ne constituent pas la solution pour FreshRSS.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_pod_disruption_budget` | `false` | Oui | Crée un PodDisruptionBudget (PDB) Kubernetes qui limite le nombre de pods pouvant être indisponibles simultanément lors d'interruptions volontaires telles que les mises à niveau de nœuds ou la maintenance du cluster. Empêche l'application de devenir totalement hors ligne lors des opérations de mise à jour progressive. Désactivé par défaut car le max_instance_count par défaut est 1, et un PDB dont le min_available est égal au nombre de réplicas bloque définitivement le vidage des nœuds (node drains). |
| `pdb_min_available` | `"1"` | Oui | Nombre ou pourcentage qui doit rester actif. Un nombre doit être strictement inférieur à `max_instance_count` (vérification au moment du plan). |
| `enable_topology_spread` | `false` | Oui | Ajoute la zone et le nœud `topologySpreadConstraints` à la spécification du pod. |
| `topology_spread_strict` | `false` | Oui | `true` = `DoNotSchedule` (les pods peuvent rester Pending) ; `false` = `ScheduleAnyway`. |

**Un PDB nécessite deux réplicas, et FreshRSS ne doit en avoir qu'un.** Le module ne crée un PDB que lorsque `max_instance_count > 1`. Deux pods FreshRSS lanceraient tous les deux la tâche cron d'actualisation des flux et écriraient tous les deux dans le même répertoire de données NFS ; avec `Recreate` (déduit de NFS), une mise à jour arrête également tous les pods en même temps, de sorte qu'un second réplica n'éviterait même pas l'interruption de service liée à la mise à jour. Pour FreshRSS, une mise à niveau de nœud Autopilot se traduit donc par un bref intervalle pendant lequel le pod est replanifié ; `config.php` et la base de données y survivent.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
enable_topology_spread = true
topology_spread_strict = false   # ScheduleAnyway: never blocks scheduling
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Le modèle de pod acquiert des contraintes de répartition et le pod est remplacé. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
kubectl get pdb -n "$NS"                                  # No resources found (max_instance_count = 1)
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

*Les règles de PDB et la répartition topologique ont été vérifiées sur `App_GKE` ; non réexécutées sur FreshRSS.*

#### Pour aller plus loin {#explore-further-7}

- Définissez `max_instance_count = 2` et `pdb_min_available = "1"` sur un déploiement jetable : le PDB apparaît (`kubectl get pdb -n "$NS"`), et deux pods comptent chacun des processus cron (Tâche 2, étape 5) — le double rafraîchissement que le réplica unique évite.

#### Points de vigilance {#watch-out-for-7}

- Un PDB dont le minimum est égal au nombre de réplicas bloque chaque vidage (drain) et chaque mise à niveau GKE.

#### Rétablir {#revert-7}

```hcl
enable_topology_spread = false
max_instance_count     = 1
```

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** ajuster les sondes qui déterminent quand FreshRSS est démarré, vivant et prêt (ce qui pilote également la vérification de santé de la Gateway) et ajouter une surveillance synthétique et basée sur les métriques.

**Vous allez :** modifier la sonde de vivacité et l'observer sur le pod et la politique de vérification de santé de la Gateway · créer un test de disponibilité ciblant l'hôte `nip.io` · ajouter une politique d'alerte personnalisée.
**Temps :** 25 min · **Coût :** faible (exécutions de tests de disponibilité) · **Prérequis / configuration externe :** le composant `support_users` du lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la vérification de santé. REMARQUE : cette variable est INERTE sur le câblage par défaut : App_GKE lit selected_module.liveness_probe, et les deux wrappers FreshRSS mappent var.liveness_probe dans la configuration Common, de sorte que liveness_probe pilote en réalité à la fois la sonde kubelet et le HealthCheckPolicy de la Gateway. Elle est conservée dans l'étape de toute façon car elle S'AFFICHE toujours sur le formulaire de déploiement : sa valeur par défaut précédente de /healthz est un chemin que FreshRSS ne sert pas du tout (404 mesurée), ce qui transmettait une information fausse à tout opérateur lisant le formulaire. |
| `startup_probe_config` | voir `variables.tf` | Oui | Sonde de démarrage : `type` (`HTTP`/`TCP`), `path`, `initial_delay_seconds` (10), `timeout_seconds` (5), `period_seconds` (10), `failure_threshold` (3). |
| `uptime_check_config` | voir `variables.tf` | **Non** | Test de disponibilité Cloud Monitoring : `enabled`, `path`, `check_interval` (`"60s"`), `timeout` (`"10s"`). Créé uniquement lorsqu'il y a un hôte public stable (voir Points de vigilance). |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Kubernetes, qui détermine quand le conteneur FreshRSS est prêt à recevoir du trafic après son démarrage. Kubernetes n'acheminera pas de requêtes vers le pod tant que cette sonde n'aura pas réussi. FreshRSS a besoin d'un failure_threshold généreux pour laisser le temps à l'installation du premier démarrage (do-install) de créer le schéma de base de données. Exemple : &#123; enabled = true, type = "TCP", path = "/", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 15, failure_threshold = 20 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness). Le chemin NE DOIT PAS être '/' : FreshRSS répond à / par une redirection 302 vers /i/?rid=&lt;token>, et bien que kubelet accepte un code 3xx, le service backend GCP que la Gateway construit à partir de cette même sonde exige un 200 LITTÉRAL — le backend passe donc en ÉTAT INSAISISSABLE/INVALIDE (UNHEALTHY) et la Gateway renvoie une erreur 503 indéfiniment derrière un pod pourtant parfaitement sain. Confirmé en production le 2026-09-12 : pod 2/2 avec zéro redémarrage, / renvoyait 302, backend UNHEALTHY, Gateway 503 ; la propre sonde de Cloud Run a enregistré le même 302 une fois par minute. /i/ est le véritable index de FreshRSS, renvoie un 200 littéral et s'affiche à partir de la base de données, ce qui prouve bien plus que le simple fait qu'Apache écoute. Une version antérieure de cette description affichait que FreshRSS servait son index sur / avec un code HTTP 200 — c'était tout simplement faux, et c'est ce qui empêchait quiconque d'y regarder de plus près. |

**Quelles variables de sonde sont actives.** Sur ce module, les sondes proviennent de `startup_probe` et
`liveness_probe`, que le wrapper transmet à la configuration de l'application FreshRSS ; le
socle (foundation) récupère les sondes de vivacité et de disponibilité du pod, ainsi que le `HealthCheckPolicy` de la Gateway,
à partir de `liveness_probe`. `health_check_config` et `startup_probe_config` sont transférées mais ne sont pas lues
sur ce câblage, les modifier ne change donc rien. Les valeurs par défaut :

- `startup_probe` : **TCP** sur le port 80, après 30 s, toutes les 15 s, jusqu'à 20 échecs — Apache répond en
  TCP dès qu'il démarre, et le premier démarrage exécute également le programme d'installation.
- `liveness_probe` : **HTTP `/i/`**, après 300 s, toutes les 60 s, délai d'attente de 60 s, 3 échecs. `/i/` renvoie
  un **200** littéral (il génère la page de connexion à partir de la base de données). `/` renvoie un **302**, ce
  que kubelet accepte mais pas la vérification de santé de la Gateway — cette incohésion est le défaut qu'un test
  précédent a corrigé.

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/i/"         # must return a literal 200 for the Gateway
  initial_delay_seconds = 300
  timeout_seconds       = 30            # visible change from 60
  period_seconds        = 60
  failure_threshold     = 3
}
uptime_check_config = {
  enabled        = true
  path           = "/i/"         # a real page that reads the database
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

**Mise à jour** (avertissement : `uptime_check_config` n'est pas protégé contre les mises à jour). Le pod est remplacé (Recreate) ;
un test de disponibilité et une politique d'alerte sont créés. ~5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness: httpGet /i/, timeoutSeconds 30 ; startup: tcpSocket port 80
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /i/

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /i/   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

*La sonde de vivacité et la politique `/i/` ont été enregistrées sur ce module lors d'un test précédent ; le réglage des sondes,
la création du test de disponibilité sur l'hôte de la Gateway et les alertes personnalisées sont vérifiés sur `App_GKE`.*

#### Pour aller plus loin {#explore-further-8}

- Définissez `path = "/"` dans `liveness_probe` sur un déploiement jetable : le pod reste prêt (kubelet
  accepte le 302) tandis que `kubectl get healthcheckpolicy` affiche `/` et que la Gateway commence à répondre
  par **503** — le mode de défaillance enregistré lors d'un test précédent. Rétablissez rapidement.
- Modifiez plutôt `health_check_config.path` et confirmez que rien ne change sur le pod ou sur la politique.

#### Points de vigilance {#watch-out-for-8}

- Conservez `initial_delay_seconds` généreux : le premier démarrage exécute le programme d'installation de FreshRSS.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont supprimées sans erreur.

#### Rétablir {#revert-8}

```hcl
liveness_probe      = { enabled = true, type = "HTTP", path = "/i/", initial_delay_seconds = 300, timeout_seconds = 60, period_seconds = 60, failure_threshold = 3 }
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** exécuter des jobs de configuration ponctuels dans un ordre contrôlé, un CronJob planifié et un service auxiliaire (sibling) que l'application atteint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs init · ajouter un CronJob et l'exécuter à la demande · ajouter un service auxiliaire `nginx` et l'appeler depuis l'intérieur du conteneur FreshRSS.
**Temps :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Kubernetes `<SERVICE>-<name>`. Champs : `name`, `image`, `command`, `args`, `script_path`, `env_vars`, `secret_env_vars`, `cpu_limit`, `memory_limit`, `timeout_seconds`, `max_retries`, `task_count`, `mount_nfs`, `mount_gcs_volumes`, `depends_on_jobs`, `execute_on_apply`, `needs_db` (par défaut true), `needs_secrets` (par défaut true). Vos jobs s'exécutent en parallèle de ceux intégrés ; un job du même nom remplace le job existant. |
| `cron_jobs` | `[]` | Oui | CronJobs `<SERVICE>-<name>` : `schedule` (UTC), `image`, `command`, `args`, ressources, `concurrency_policy` (`Forbid`), limites d'historique, `suspend`, `mount_nfs`, `mount_gcs_volumes`, `script_path`. |
| `additional_services` | `[]` | **Non** | Déploiements + Services supplémentaires `<SERVICE>-<name>` dans l'espace de noms. L'application obtient `<NAME>_URL = http://<SERVICE>-<name>:<port>` (ou `output_env_var_name`). Les champs incluent `image`, `port`, `env_vars`, `secret_env_vars`, les ressources, la mise à l'échelle (scaling), `persistent_volume`, les sondes. La suppression d'une entrée dotée d'un persistent_volume supprime ce disque ainsi que ses données. |

#### Étape 1 — Configurer {#step-1--configure-9}

**Le composant `db-init` par défaut et votre liste.** La configuration de l'application FreshRSS fournit un job
d'initialisation, `db-init` (crée la base de données et l'utilisateur à l'aide d'un script du module FreshRSS). Les jobs que
vous listez dans `initialization_jobs` s'exécutent à ses côtés ; seul un job de votre part nommé `db-init` le
remplacerait, n'utilisez donc pas ce nom.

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

**Mise à jour**. De nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, ainsi qu'un déploiement progressif de l'application (elle acquiert `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. ~8 minutes.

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
kubectl exec -n "$NS" "$WL" -c "$APP" -- php -r 'echo substr(file_get_contents(getenv("NGINX_URL")), 0, 60), "\n";'
# <!DOCTYPE html>...
```

*Jobs ordonnés, CronJobs et services auxiliaires vérifiés sur `App_GKE` ; non réexécutés sur FreshRSS.*

#### Pour aller plus loin {#explore-further-9}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son `args` pour que le job soit recréé). Les deux jobs démarrent désormais dans la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` oblige Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle provoque l'échec du plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Les jobs que vous listez dans `initialization_jobs` s'exécutent **aux côtés** du job intégré `db-init`. Un job portant le même nom **remplace** le job intégré, il doit donc effectuer la même tâche.
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans modification laisse les jobs terminés tranquilles.
- Les pods auxiliaires (siblings) comptent dans un ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []      # restores the FreshRSS db-init job
cron_jobs           = []
additional_services = []
```

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** Activer l'autorisation binaire (Binary Authorization) pour cette application, observer ses effets, et comprendre la configuration du pipeline Cloud Build déclenché par GitHub ainsi que du pipeline de promotion Cloud Deploy.

**Vous allez :** activer l'autorisation binaire et consulter les paramètres du cluster ainsi que la règle du projet · constater que la règle par défaut ne bloque rien · parcourir les paramètres de CI/CD et de Cloud Deploy.
**Durée :** 20 min pour l'autorisation binaire ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour l'autorisation binaire ; minutes de Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un jeton d'accès personnel GitHub (GitHub Personal Access Token) (`repo`, `admin:repo_hook`) ou une installation de l'application Cloud Build GitHub. L'autorisation binaire ne nécessite rien en externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Modifiable sans redéploiement | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Crée une connexion GitHub Cloud Build et un déclencheur (trigger) qui compile et déploie à chaque push. Nécessite `github_repository_url` (vérification lors du plan). |
| `github_repository_url` | `""` | Oui | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Oui | Jeton d'accès personnel (PAT) utilisé pour créer la connexion lors du premier apply ; stocké dans Secret Manager (`secret-<SERVICE>-github-token`) et réutilisé. |
| `github_app_installation_id` | `""` | Oui | Installation de l'application Cloud Build GitHub (recommandé pour les organisations). |
| `cicd_trigger_config` | voir `variables.tf` | Oui | `branch_pattern`, `included_files`, `ignored_files`, `trigger_name`, `description`, `substitutions`. |
| `enable_cloud_deploy` | `false` | **Non** | Remplace les déploiements directs par un pipeline Cloud Deploy. Nécessite `enable_cicd_trigger` (vérification lors du plan). |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Étapes : `name`, `target_name`, `namespace` (par défaut `<SERVICE>-<stage>`), `cluster`, `project_id`, `region`, `require_approval`, `auto_promote`. La suppression d'une étape de la liste supprime la base de données et les buckets associés à cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour l'autorisation binaire. Cela ne bloque rien en soi : la règle par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les examine et que la règle du projet exige des attestations. Ces deux éléments sont définis dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true    # the mode is the foundation default, ALWAYS_ALLOW
```

Le mode d'évaluation ne peut pas être choisi sur ce module : `binauthz_evaluation_mode` est déclaré dans
le Groupe 0 et n'est pas transmis, de sorte que la valeur par défaut du socle `ALWAYS_ALLOW` (toutes les images s'exécutent) s'applique.

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour** (le formulaire prévient : non modifiable sans redéploiement). Attendez-vous à ce que l'attestateur, la note et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La règle du projet reste inchangée. ~5–8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la règle par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la règle du projet exige des attestations **et** que le cluster vérifie les images. Ces deux éléments sont définis dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et s'appliquent ensuite à chaque pod du cluster. *Autorisation binaire sur GKE vérifiée le `App_GKE` ; non réexécutée sur FreshRSS.*

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un jeton, vous configureriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez un commit et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par étape ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-10}

- Des modes plus stricts existent dans le socle mais ne peuvent pas être sélectionnés depuis le formulaire de ce module ; lisez la règle actuelle du projet avec `gcloud container binauthz policy export --project="$PROJECT"`.

#### Points de vigilance {#watch-out-for-10}

- La règle d'autorisation binaire est un **singleton à l'échelle du projet** : son durcissement affecte l'ensemble des charges de travail de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur de CI/CD est refusé lors du plan — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms propres à chaque étape.

#### Rétablir {#revert-10}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Constater que le répertoire de données de FreshRSS **est** le partage NFS, prouver qu'il survit au remplacement d'un pod, et comprendre les conséquences d'une désactivation de NFS.

**Vous allez :** lire le point de montage et les fichiers que FreshRSS y conserve · écrire, redémarrer, lire · lire les règles du plan concernant NFS.
**Durée :** 20 min · **Coût :** nul (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Modifiable sans redéploiement | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `true` | **Non** | Monte le partage NFS de Services_GCP (sous-arbre spécifique à l'application `/share/<SERVICE>`) dans le pod et les jobs qui le demandent. Rend également disponible l'hôte Redis par défaut. |
| `nfs_mount_path` | `"/var/www/FreshRSS/data"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. FreshRSS conserve sa configuration générée et son état par utilisateur sous /var/www/FreshRSS/data. Utilisé uniquement lorsque enable_nfs est défini sur true. (ex. : '/var/www/FreshRSS/data') |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume Kubernetes pour le montage. |
| `nfs_instance_name` | `""` | **Non** | Utilise une machine virtuelle NFS spécifique au lieu d'en découvrir une. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour une machine virtuelle NFS intégrée (déploiements autonomes uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est découvert ou créé par la plateforme. |

**C'est le propre répertoire de données de l'application.** `nfs_mount_path` a pour valeur par défaut `/var/www/FreshRSS/data`,
où FreshRSS écrit `config.php`, `applied_migrations.txt`, `favicons/`, `cache/`, des
répertoires par utilisateur et bien plus encore. Les articles et les abonnements eux-mêmes se trouvent dans PostgreSQL. Comme le
partage conserve `config.php`, l'installateur ne s'exécute qu'une seule fois. FreshRSS n'y stocke rien dans SQLite (sa base de données est PostgreSQL), de sorte que la contrainte de verrouillage du système de fichiers réseau qui s'applique aux applications SQLite ne s'applique pas ici. Lorsque NFS est monté, le module déduit la stratégie **Recreate**.

#### Step 1 — Inspect (no change needed) {#step-1--inspect-no-change-needed}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.volumes[*]}{.name}{"\t"}{.nfs.server}{"\t"}{.nfs.path}{"\n"}{end}'
# nfs-data-volume   <nfs-ip>   /share/<SERVICE>
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /var/www/FreshRSS/data
kubectl exec -n "$NS" "$WL" -c "$APP" -- ls -la /var/www/FreshRSS/data
```

#### Step 2 — Prove persistence {#step-2--prove-persistence}

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /var/www/FreshRSS/data/lab13-marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /var/www/FreshRSS/data/lab13-marker.txt   # lab13-marker
kubectl logs -n "$NS" "$WL" -c "$APP" | head -20     # no install run: config.php was found
```

*Un test précédent a enregistré le partage en tant que montage `nfs4` de `/var/www/FreshRSS/data`, avec les fichiers que FreshRSS
y écrit, ainsi qu'un fichier écrit avant le remplacement d'un pod et relu ensuite.*

#### Pour aller plus loin {#explore-further-11}

- `nfs_volume_name` ne fait que renommer le volume dans la spécification du pod ; essayez `nfs_volume_name = "lab-nfs-vol"`
  et lisez à nouveau la spécification.
- **À ne pas tenter sur un déploiement que vous conservez :** avec `enable_nfs = false`, le répertoire de données se trouve sur
  le propre disque du pod, de sorte que chaque remplacement de pod démarre sans `config.php` et que l'installateur s'exécute à nouveau
  face à une base de données qui contient déjà les tables de FreshRSS. *Non testé.*

#### Points de vigilance {#watch-out-for-11}

- Modifier `nfs_mount_path` pour l'éloigner du répertoire de données amène FreshRSS à écrire sur le propre
  disque du pod — ce qui se traduit par un partage sain mais vide et une perte de configuration au redémarrage suivant.
- `job_active_deadline_seconds` est déclaré dans le Groupe 0 mais n'est pas transmis sur ce module.

#### Rétablir {#revert-11}

Supprimez le marqueur : `kubectl exec -n "$NS" "$WL" -c "$APP" -- rm /var/www/FreshRSS/data/lab13-marker.txt`.
Si vous avez renommé le volume, définissez `nfs_volume_name = "nfs-data-volume"`.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** provisionner un bucket supplémentaire, le monter dans le pod FreshRSS avec le pilote CSI GCS Fuse, y écrire, et chiffrer les buckets du module avec une clé gérée par le client (CMEK).

**Vous allez :** créer un bucket `assets` avec le versionage · le monter sur `/srv/gcs` avec les options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage de bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Interrupteur principal pour les buckets dans `storage_buckets`. |
| `storage_buckets` | voir `variables.tf` | **Non** | Buckets nommés `gcs-<SERVICE>-<name_suffix>` : `location`, `storage_class`, `force_destroy` (par défaut **true**), `versioning_enabled`, `lifecycle_rules`, `public_access_prevention`, `uniform_bucket_level_access`, `cors`. **La suppression d'une entrée détruit ce bucket et ses objets.** |
| `gcs_volumes` | `[]` | **Non** | Montages GCS Fuse : `name`, `bucket_name` (vide = l'entrée `storage_buckets` dont le `name_suffix` correspond à `name`), `mount_path`, `readonly`, `mount_options` (par défaut `implicit-dirs`, `stat-cache-ttl=60s`, `type-cache-ttl=60s`). |
| `manage_storage_kms_iam` | `false` | **Non** | Crée (ou réutilise) un trousseau de clés KMS et `storage-key`, accorde l'accès à l'agent de service GCS, et définit CMEK comme clé par défaut des buckets. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Crée une clé Artifact Registry ; elle n'est appliquée qu'à un registre créé par ce module lui-même, ce qu'il ne fait pas sur un socle Services_GCP. |
| `max_images_to_retain` | `7` | Oui | Protection de la rétention des images — uniquement pour un registre créé par le module ; aucun effet sur le registre partagé Services_GCP. |
| `delete_untagged_images` | `true` | Oui | Même portée que ci-dessus. |
| `image_retention_days` | `30` | Oui | Même portée que ci-dessus. |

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
  # mount_options REPLACES the defaults, so restate them; uid/gid 33 is www-data,
  # the user Apache runs FreshRSS as in the Debian-based image
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=33", "gid=33", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour** (avertissement : `storage_buckets` et `manage_storage_kms_iam` ne sont pas update-safe). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le sidecar Fuse. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket**, et pas seulement réussir dans le conteneur — la dernière commande le prouve. FreshRSS lui-même n'utilise pas ce bucket : ses fichiers se trouvent sur le partage NFS (lab 13) et ses données dans PostgreSQL. *Montages GCS Fuse et CMEK vérifiés sur `App_GKE` ; non réexécuté sur FreshRSS.*

#### Pour aller plus loin {#explore-further-12}

- Sans les options `uid`/`gid`, le montage appartient à root, de sorte qu'un processus s'exécutant en tant que `www-data` ne pourrait pas y écrire — le pilote GKE Fuse ne définit pas par défaut un propriétaire inscriptible pour les utilisateurs non root. (`kubectl exec` s'exécute en tant que root, testez donc en tant qu'utilisateur web : `kubectl exec … -- su -s /bin/sh www-data -c 'touch /srv/gcs/x'`.)
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` n'est **pas** update-safe et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **avec son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne changent rien sur un socle Services_GCP, dont le registre partagé possède sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage du PVC (vérification au moment du plan). Ne montez jamais un bucket par-dessus `/var/www/FreshRSS/data`.

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** pointer l'application vers un serveur Redis et comprendre exactement quelles variables le module injecte, avec et sans mot de passe.

**Vous allez :** modifier le port Redis · définir `redis_auth` et voir `REDIS_URL` disparaître et `REDIS_AUTH` apparaître en tant que secret.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (FreshRSS ne prend pas en charge Redis, ce lab inspecte donc la configuration injectée).

FreshRSS ne lit aucune variable `REDIS_*` et `enable_redis` a pour valeur par défaut `false` ; laissez-la désactivée en
utilisation réelle. Les textes d'aide `enable_redis` et `redis_host` décrivent toujours la mise en cache d'objets pour un
autre produit. Avec `enable_redis = true` et sans `redis_host`, l'hôte prend par défaut l'adresse du
serveur NFS.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | Oui | Injecte REDIS_HOST et REDIS_PORT dans le conteneur. FreshRSS n'a pas de backend de cache d'objets et ne les lit pas, c'est donc sans effet ici et désactivé par défaut. Non recommandé pour les déploiements de production FreshRSS afin de réduire la charge de la base de données et d'améliorer les temps de chargement des pages via la mise en cache d'objets persistants. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis utilisé par FreshRSS pour la mise en cache d'objets. Requis lorsque enable_redis est true. Laissez vide pour utiliser la configuration Redis par défaut. Remplacez par un hôte Redis externe tel qu'une instance Memorystore (par ex., '10.0.0.5', 'redis.example.internal'). |
| `redis_port` | `"6379"` | Oui | Port TCP sur lequel le serveur Redis est à l'écoute. Doit correspondre au port configuré sur l'instance Redis. FreshRSS l'utilise pour se connecter pour les opérations de cache d'objets (par ex., '6379'). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec AUTH activé, définissez cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie peut être stockée dans l'état Terraform, restreignez donc l'accès à l'état. La définition d'une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que variable d'environnement simple et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe n'est jamais placé dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
enable_redis = true                        # FreshRSS ignores it; this shows what is injected
redis_port   = "6380"                      # visible change in the pod env
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour**. Le Secret explicite est mis à jour et le pod subit un redémarrage progressif (roll). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

Avec `enable_redis = true` mais sans mot de passe, `REDIS_URL=redis://<nfs-ip>:6380` est injecté à la place de `REDIS_AUTH` ; la ligne de base (Redis désactivé) ne comporte aucune variable `REDIS_*`. *Injection de variables Redis vérifiée sur `App_GKE` ; non réexécuté sur FreshRSS.*

#### Pour aller plus loin {#explore-further-13}

- Définir `enable_redis = false` : toutes les variables `REDIS_*` disparaissent. C'est le bon paramètre pour FreshRSS.
- Pointer `redis_host` vers l'IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`) pour un Redis managé.

#### Points de vigilance {#watch-out-for-13}

- Une application qui lit `REDIS_URL` doit le construire elle-même une fois que `redis_auth` est défini, car le module cesse de composer une URL plutôt que d'y intégrer le mot de passe.
- Pointer `redis_host` vers une adresse inexistante se déploie correctement et échoue uniquement à l'intérieur de l'application. Lorsque la segmentation réseau (lab 6) est activée, la NetworkPolicy autorise l'accès sortant (egress) vers l'hôte Redis configuré.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
redis_port   = "6379"
redis_auth   = ""
```

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** voir quels paramètres de base de données sont actifs, où FreshRSS conserve ses identifiants de base de données et comprendre pourquoi la rotation des mots de passe demande de la prudence sur ce module.

**Vous allez :** confirmer quelles variables nomment réellement la base de données · lire la connexion avec laquelle FreshRSS a été installé · lire (ou, sur un déploiement jetable, exécuter) la rotation automatique des mots de passe.
**Temps :** 30–40 min · **Coût :** faible (un job de rotation et un déclencheur Eventarc) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL à provisionner. FreshRSS utilise PostgreSQL. Utilisez 'POSTGRES' pour la dernière version prise en charge, une version épinglée telle que 'POSTGRES_15', ou 'NONE' pour ignorer complètement le provisionnement de la base de données. |
| `application_database_name` | `"freshrss"` | Oui | Nom de la base de données à créer dans l'instance Cloud SQL. Injecté dans FreshRSS en tant que variable d'environnement DB_DATABASE. Utilisé uniquement lorsque database_type n'est pas 'NONE'. (par exemple, 'freshrss', 'freshrss_production') REMARQUE : cette valeur ne nomme PAS la base de données. Les deux modules socles dérivent le nom réel de la base de données du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour compatibilité et INERTE : le modifier ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"freshrss"` | Oui | Nom d'utilisateur de la base de données créé pour l'application FreshRSS. Injecté dans l'application en tant que variable d'environnement DB_USERNAME. Utilisé uniquement lorsque database_type n'est pas 'NONE'. (par exemple, 'freshrss', 'freshrss_svc') REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux modules socles dérivent l'utilisateur réel du NOM DE SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour compatibilité et INERTE : le modifier ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe généré (16–64). **Le modifier sur un déploiement en cours d'exécution interrompt l'authentification à la base de données** jusqu'à ce que le job `db-create` soit relancé. |
| `enable_postgres_extensions` | `false` | Oui | Permet l'installation des extensions PostgreSQL listées dans postgres_extensions après le provisionnement de la base de données. S'applique uniquement lorsque database_type est une variante de PostgreSQL (par exemple, 'POSTGRES', 'POSTGRES_15'). |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application. Utilisé uniquement lorsque enable_postgres_extensions est true et que database_type est une variante de PostgreSQL. (par exemple, ['postgis', 'uuid-ossp', 'pg_trgm']) |
| `enable_mysql_plugins` | `false` | Oui | Permet l'installation des plugins MySQL listés dans mysql_plugins après le provisionnement de la base de données. S'applique uniquement lorsque database_type est une variante de MySQL (par exemple, 'MYSQL', 'MYSQL_8_0'). |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application. Utilisé uniquement lorsque enable_mysql_plugins is true et que database_type est une variante de MySQL. (par exemple, ['audit_log', 'validate_password']) |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job Cloud Run de rotation `<SERVICE>-pw-rotator`, un service de répartition (dispatcher) et un déclencheur Eventarc activé par le calendrier de rotation du secret (`secret_rotation_period`). |
| `rotation_propagation_delay_sec` | `90` | Oui | Temps d'attente en secondes, après l'écriture d'un nouveau mot de passe de base de données dans Secret Manager, avant de redémarrer les pods GKE. Permet à la réplication globale de Secret Manager de se terminer afin que le nouveau mot de passe soit disponible pour tous les pods avant que l'ancien ne soit invalidé. Utilisé uniquement lorsque enable_auto_password_rotation est true. (par exemple, 90) |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement additionnel pour exposer le secret du mot de passe de la base de données aux côtés du DB_PASSWORD standard. Défini par les modules de substitution (wrappers) pour les applications qui attendent un nom non standard. Laissez vide pour n'injecter que DB_PASSWORD. (par exemple, 'FRESHRSS_DB_PASSWORD') |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |

**Ce que fait réellement chaque paramètre ici.**

- `database_type` est fusionné dans la configuration de l'application FreshRSS et transmis, il est donc
  **actif** — mais il doit rester sur PostgreSQL : le point d'entrée installe toujours FreshRSS avec
  `--db-type pgsql` et `db-init` utilise un client PostgreSQL. Le formulaire propose `MYSQL` ; le choisir
  provisionnerait une base de données MySQL que FreshRSS ne peut pas utiliser.
- `application_database_name` et `application_database_user` ne nomment rien : la base de données
  et l'utilisateur portent le nom du service (`$SERVICE`, tirets remplacés par des underscores), et le socle
  les injecte en tant que `DB_NAME` et `DB_USER`.
- **FreshRSS ne lit pas les variables de base de données à l'exécution.** Au **premier** démarrage, le
  point d'entrée transmet `DB_HOST` (`127.0.0.1`, le conteneur secondaire proxy), `DB_USER`, `DB_NAME` et
  `DB_PASSWORD` au programme d'installation de FreshRSS, qui les écrit dans `config.php` sur le partage NFS.
  Chaque démarrage ultérieur trouve `config.php` et ignore l'installation, de sorte que FreshRSS continue de se connecter avec
  les valeurs avec lesquelles il a été installé.
- `enable_postgres_extensions` / `postgres_extensions` installent des extensions dont FreshRSS n'a pas besoin.
- `enable_mysql_plugins` / `mysql_plugins` s'appliquent uniquement à MySQL.
- Les alias `db_*_env_var_name` ajoutent des copies des variables de connexion sous d'autres noms ;
  FreshRSS n'en lit aucune.

**Pourquoi la rotation demande de la prudence ici.** Le job de rotation modifie le mot de passe de l'utilisateur de la base de données ainsi que le
secret, et le pod redémarré reçoit le nouveau `DB_PASSWORD` — mais FreshRSS lit son mot de passe
depuis `config.php`, qui contient toujours l'ancien. D'après le code, il faut donc s'attendre à ce qu'une rotation
laisse FreshRSS incapable d'atteindre sa base de données tant que `config.php` n'est pas mis à jour. *Cela n'a pas été
testé.* **N'exécutez les étapes de rotation que sur un déploiement que vous pouvez jeter**, ou lisez-les et
laissez la rotation désactivée.

#### Step 1 — Read the installed connection (safe on any deployment) {#step-1--read-the-installed-connection-safe-on-any-deployment}

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo DB_NAME=$DB_NAME DB_USER=$DB_USER DB_HOST=$DB_HOST'
kubectl exec -n "$NS" "$WL" -c "$APP" -- grep -E "'(type|host|user|base)'" /var/www/FreshRSS/data/config.php
# 'type' => 'pgsql', 'host' => '127.0.0.1', 'user' => <DB_USER>, 'base' => <DB_NAME>
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
  'grep -q "$DB_PASSWORD" /var/www/FreshRSS/data/config.php && echo "config.php matches DB_PASSWORD" || echo "config.php differs"'
```

#### Step 2 — Configure (throwaway deployment only) {#step-2--configure-throwaway-deployment-only}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

#### Step 3 — Apply and rotate {#step-3--apply-and-rotate}

**Mise à jour**. Crée le job de rotation `<service>-pw-rotator` et le déclencheur Eventarc. Environ 5–8 minutes.
Exécutez ensuite une rotation :

```bash
DB_SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)" \
  | grep -v -e admin-password -e github -e rotation | head -1)
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version
sleep 150
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
curl -s -o /dev/null -w "%{http_code}\n" "$URL/i/"
```

Répétez ensuite la vérification `config.php differs` de l'étape 1. Un code autre que 200 provenant de `/i/`, ou `config.php
differs`, signifie que FreshRSS utilise toujours l'ancien mot de passe. *Le mécanisme de rotation est vérifié sur
`Odoo_GKE`, où l'application réécrit son mot de passe
à partir de l'environnement à chaque démarrage ; ce n'est pas le cas de FreshRSS, c'est pourquoi le résultat attendu diffère.*

#### Pour aller plus loin {#explore-further-14}

- Pour réparer un déploiement après une rotation, l'outil en ligne de commande propre à FreshRSS peut réécrire la
  connexion dans `config.php` ; FreshRSS documente un script `cli/reconfigure.php` pour cela. Exécutez-le
  dans le pod avec le nouveau `$DB_PASSWORD`. *Non testé ici — vérifiez d'abord les options de l'outil avec
  `php /var/www/FreshRSS/cli/reconfigure.php --help`.*

#### Points de vigilance {#watch-out-for-14}

- **Ne modifiez pas `database_password_length` sur un déploiement en cours d'exécution.** Cela écrit un nouveau mot de passe dans
  Secret Manager tandis que la base de données conserve l'ancien, et l'ancienne version du secret est détruite.
  Relancer `db-init` réinitialiserait alors l'utilisateur de la base de données au nouveau mot de passe, qui ne
  correspondrait toujours pas à `config.php`.
- **Ne modifiez pas `database_type`.** `config.php` nomme PostgreSQL et cette base de données.
- `database_type = "NONE"` avec `enable_cloudsql_volume = true` entraîne l'échec du plan.

#### Rétablir {#revert-14}

`enable_auto_password_rotation = false` (le job et le déclencheur sont supprimés ; la base de données conserve le
mot de passe le plus récent, qui après une rotation ne correspond plus à `config.php`).

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** Planifier l'export de la base de données, effectuer une sauvegarde à la demande et savoir en restaurer une.

**Vous allez :** modifier la planification CronJob et la rétention des sauvegardes · exécuter un export immédiat et retrouver le fichier dans le bucket de sauvegarde · voir ce qu'implique une restauration.
**Temps :** 25 min · **Coût :** faible (stockage du bucket de sauvegarde) · **Prérequis / configuration externe :** aucun. Une restauration (étape 4) nécessite un second déploiement.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron (UTC) du CronJob d'export `<SERVICE>-db-export`. |
| `backup_retention_days` | `7` | Oui | Nombre de jours pendant lesquels le job de sauvegarde conserve ses archives dans `gcs-<SERVICE>-backups` : une fois une nouvelle sauvegarde terminée, il supprime les plus anciennes pour n'en garder que les trois plus récentes. Il ne s'agit pas d'une règle de cycle de vie du bucket. |
| `enable_backup_import` | `false` | **Non** | Exécute le job d'import `<SERVICE>-db-import`, restaurant `backup_file` dans une base de données **vide**. Le processus refuse une base de données contenant déjà des tables. Nécessite une base de données et un `backup_file` (vérifications au moment du plan). |
| `backup_source` | `"gcs"` | Oui | Laisser sur `gcs` : sur GKE, l'import lit uniquement le bucket de sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_file` | `"backup.sql"` | Oui | Un simple **nom de fichier** dans le bucket de sauvegarde — le module construit lui-même l'URI `gs://`. |
| `backup_format` | `"sql"` | Oui | `sql`, `tar`, `gz`, `tgz`, `tar.gz`, `zip`, `auto`. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. La planification du CronJob et le paramètre de rétention du job de sauvegarde sont mis à jour. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"    # a new backup-<time>.tar.gz
```

*Planification, rétention et export vérifiés sur `Odoo_GKE` et `App_GKE`, Groupe 17 ; non réexécuté sur FreshRSS.*

#### Étape 4 — Une restauration, si vous en avez besoin {#step-4--a-restore-if-you-need-one}

Une sauvegarde effectuée par ce module contient la base de données (abonnements, articles, utilisateurs) **ainsi que** le disque partagé (`config.php`, favicons, fichiers utilisateurs). Une sauvegarde ne peut être restaurée que dans une base de données **vide** ; sur un site contenant déjà des données, l'import s'arrête et ne modifie rien. Par conséquent, effectuez la restauration dans un nouveau déploiement et conservez l'ancien jusqu'à ce que vous ayez vérifié le résultat.

1. Recherchez le fichier de sauvegarde le plus récent : `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Créez un second déploiement avec **un autre `application_name`**, le `application_version` de l'ancien
   site et `deploy_application = false`. Cela crée la base de données vide et le bucket de sauvegardes, mais ne démarre pas FreshRSS.
3. Copiez le fichier d'un bucket à l'autre. `<NEW_SERVICE>` est le nom de service du nouveau
   déploiement :
   `gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"`
4. Mettez à jour le nouveau déploiement. Le job `<NEW_SERVICE>-db-import` restaure la sauvegarde avant le démarrage de FreshRSS :

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Connectez-vous avec un compte de l' **ancien** site et vérifiez vos abonnements. Les mots de passe de l'ancien site s'appliquent, de même que celui de l'administrateur ; le mot de passe présent dans le secret du nouveau site ne s'applique pas.
6. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour. Les données restaurées sont conservées.

Le mot de passe de la base de données ne figure pas dans la sauvegarde : dans `config.php`, les termes `NOT-IN-THE-BACKUP` occupent sa place. FreshRSS insère le mot de passe et l'adresse du nouveau site lors de son démarrage.

*Ces étapes sont lues à partir du code ; la restauration n'a pas été exécutée sur FreshRSS.*

#### Pour aller plus loin {#explore-further-15}

- Téléchargez l'export (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) et listez son contenu (`tar tzf <file>`) : `database.sql`, ainsi que les fichiers du disque partagé sous `nfs_files/`.
- Essayez `enable_backup_import = true` avec `backup_file = ""` : le plan échoue.

#### Points de vigilance {#watch-out-for-15}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'interrompt avec le message *"already has … tables, so the backup was not restored"* (contient déjà … tables, la sauvegarde n'a donc pas été restaurée), et la mise à jour échoue. Définissez `enable_backup_import = false` et relancez la mise à jour.
- `backup_file` est un nom de fichier, pas un URI `gs://`.
- Supprimez votre job manuel par la suite : `kubectl delete job lab-export-now -n "$NS"`.

#### Rétablir {#revert-15}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** Exécuter vos propres scripts SQL, dans un ordre garanti, sur la base de données de l'application pendant le déploiement.

**Vous allez :** préparer deux scripts dont l'ordre d'exécution importe · les exécuter en tant qu'utilisateur de l'application · lire les logs du job prouvant le respect de l'ordre.
**Temps :** 20 min · **Coût :** négligeable · **Prérequis / configuration externe :** un bucket GCS que vous créez (étape 1). Le module accorde au compte de service de la charge de travail un accès en lecture à ce bucket.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute le job `<SERVICE>-custom-sql-scripts`, en exécutant chaque fichier `.sql` situé sous le préfixe dans l'ordre lexicographique. Nécessite une base de données, un bucket et un chemin (vérifications au moment du plan). |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket contenant les scripts ; le module y accorde `roles/storage.objectViewer` au compte de service de la charge de travail. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe à l'intérieur du bucket ; une valeur vide est refusée car elle entraînerait l'exécution silencieuse d'aucun script. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécution en tant qu'utilisateur root de la base de données (pour `CREATE EXTENSION`, les rôles, etc.) au lieu de l'utilisateur de l'application. |

#### Étape 1 — Configurer {#step-1--configure-14}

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

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mise à jour** (avertissement sur `enable_custom_sql_scripts`). Une attribution IAM sur le bucket et le job de scripts sont créés. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

*Scripts SQL personnalisés vérifiés sur `App_GKE` ; non réexécutés sur FreshRSS.* Conservez vos propres tables séparées de celles de FreshRSS (qui comportent le nom d'utilisateur en préfixe, par exemple `admin_entry`) ; ne modifiez jamais les tables de FreshRSS à partir d'un script.

#### Pour aller plus loin {#explore-further-16}

- Ajoutez `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) et modifiez un script quelconque de sorte que le job soit recréé ; le compteur augmente à chaque exécution car `02` n'est pas idempotent — concevez de vrais scripts pour qu'ils puissent être réexécutés sans risque.
- `custom_sql_scripts_use_root = true` et un script `CREATE EXTENSION IF NOT EXISTS pg_trgm;` montrent à quel moment l'utilisateur root est nécessaire.

#### Points de vigilance {#watch-out-for-16}

- Les scripts s'exécutent dans l'ordre des **noms de fichiers** ; préfixez-les par `01-`, `02-`, etc.
- Les scripts doivent exister avant la mise à jour ; un préfixe manquant fera en sorte que le job ne trouve rien.

#### Rétablir {#revert-16}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le bucket préparé (la tâche 6 le mentionne également) : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Comprendre la passerelle HTTPS (HTTPS Gateway) que le socle exécute déjà — son certificat `nip.io`, son IP statique et sa sonde de santé —, ainsi que ce qui change si vous utilisez votre propre domaine ou désactivez la passerelle.

**Vous allez :** inspecter la passerelle, le certificat et la règle de sonde de santé · constater que le Service n'a pas de deuxième porte publique · apprendre l'impact d'un changement de domaine sur l'URL de base enregistrée de FreshRSS.
**Temps :** 25 min (plus le délai d'obtention du certificat si vous ajoutez un domaine) · **Coût :** un équilibreur de charge applicatif externe mondial (global external Application Load Balancer) et une IP statique mondiale (déjà présents dans le socle) · **Prérequis / configuration externe :** un domaine et la possibilité de créer un enregistrement DNS `A`, uniquement si vous utilisez votre propre domaine.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Balises réseau appliquées aux nœuds et pods GKE. Utilisées pour cibler les règles de pare-feu VPC. La balise par défaut 'nfsserver' est requise pour la connectivité NFS lorsque enable_nfs est à true. Ajoutez des balises supplémentaires si nécessaire pour des règles de pare-feu personnalisées (par ex., ['allow-ingress', 'nfsserver']). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les balises de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Active la passerelle (`gke-l7-global-external-managed`) avec des écouteurs HTTP et HTTPS et un certificat Certificate Manager. Sans `application_domains`, l'hôte est le nom en tirets `<a-b-c-d>.nip.io` de l'IP de la passerelle. |
| `application_domains` | `[]` | **Non** | Vos noms d'hôte ; chacun nécessite un enregistrement DNS `A` pointant vers l'IP de la passerelle avant qu'un certificat puisse être émis. |
| `reserve_static_ip` | `true` | Oui | Réserve une IP statique : `<SERVICE>-lb-ip` (régionale) pour un LoadBalancer simple, `<SERVICE>-gateway-ip` (mondiale) pour la passerelle. |
| `static_ip_name` | `""` | **Non** | Remplace le nom de la ressource IP. Un renommage libère l'ancienne adresse et en réserve une **nouvelle** — l'IP et l'hôte `nip.io` changent. |

Le socle possède déjà `enable_custom_domain = true`, `application_domains = []` et
`reserve_static_ip = true` : une passerelle `$PREFIX-gateway`, une IP mondiale `$SERVICE-gateway-ip`, un
HTTPRoute, un `HealthCheckPolicy` et un `GCPBackendPolicy`, ainsi qu'un certificat pour le nom
en tirets `<a-b-c-d>.nip.io`.

#### Step 1 — Inspect {#step-1--inspect}

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /i/
kubectl get svc "$SERVICE" -n "$NS"                            # ClusterIP, EXTERNAL-IP <none>
curl -sI "http://$HOST/i/" | grep -i -E "^HTTP|^location"      # plain HTTP
curl -s "$URL/i/" | grep -o "<title>[^<]*</title>"             # Login · FreshRSS
```

*La règle de sonde de santé `/i/` et le service de la passerelle `Login · FreshRSS` ont été enregistrés sur ce
module lors d'un test précédent ; le comportement de la passerelle, du certificat et de l'IP statique est vérifié sur `App_GKE`.*

#### Step 2 — (optional) Use your own domain {#step-2--optional-use-your-own-domain}

```hcl
application_domains = ["rss.example.com"]
```

**Mettez à jour** (**Update**), puis créez un enregistrement `A` pour `rss.example.com` pointant vers `$GW_IP`. Le certificat
reste `PROVISIONING` jusqu'à ce que le DNS se résolve, puis devient `ACTIVE` (10 à 60 minutes).

FreshRSS a enregistré son URL de base (l'URL `nip.io`) dans `config.php` au moment de l'installation, et le
programme d'installation ne s'exécute pas une deuxième fois ; l'URL enregistrée ne suit donc pas le nouveau domaine. Les pages de FreshRSS
utilisent des liens relatifs et devraient fonctionner sur le nouvel hôte ; l'URL de base enregistrée importe pour l'adresse de l'API
que FreshRSS affiche pour les applications mobiles. Modifiez-la dans l'écran **Administration → System
configuration** de FreshRSS si nécessaire. *Rien de tout cela n'a été testé.*

#### Pour aller plus loin {#explore-further-17}

- **Renommage de l'IP statique (non compatible avec la mise à jour) :** `static_ip_name = "lab-gke-ip"` réadresse la passerelle — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat, et la même réserve concernant l'URL de base mentionnée ci-dessus.
- **Désactivation de la passerelle** (`enable_custom_domain = false`, avec Cloud Armor, IAP et le CDN désactivés) ramène le Service à `LoadBalancer` sur du HTTP simple à une IP régionale — à nouveau une nouvelle adresse que `config.php` ne connaît pas.

#### Points de vigilance {#watch-out-for-17}

- Utilisez la forme en **tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points se résout également mais n'a pas de certificat.
- `network_tags` (valeur par défaut `["nfsserver"]`) est transféré mais le socle ne l'applique à rien ; le NFS fonctionne sans.

#### Rétablir {#revert-17}

```hcl
application_domains = []
static_ip_name      = ""
```

Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant qu'quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la passerelle · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée aboutir.
**Temps :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; la passerelle active (`enable_custom_domain = true` du Lab 19 ou `enable_cloud_armor = true` du Lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les vérifications au moment du plan (plan-time guards) de l'étape 2 se déclenchent sans celle-ci.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Ajoute `iap` au `GCPBackendPolicy` et accorde `roles/iap.httpsResourceAccessor` au niveau du **projet** aux identités listées (ainsi qu'à l'identité qui déploie). |
| `iap_authorized_users` | `[]` | Oui | `user:…` ou `serviceAccount:…` (une adresse e-mail simple se voit ajouter `user:`). |
| `iap_authorized_groups` | `[]` | Oui | `group:…`. Au moins un utilisateur ou groupe est requis (vérification au moment du plan). |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth. Requis (vérification au moment du plan). |
| `iap_oauth_client_secret` | `""` | Oui | Stocké en tant que secret Kubernetes `<SERVICE>-iap-oauth`. Requis (vérification au moment du plan). |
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

Essayez d'abord **sans** l'ID client / secret : le plan échoue avec l'erreur *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* — ainsi que le contrôle associé pour une identité autorisée. Renseignez-les ensuite et cliquez sur **Update**. Environ 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `$URL/i/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous atteignez la page de connexion de FreshRSS, dont le mot de passe propre s'applique toujours. Un utilisateur ne figurant pas sur la liste voit une page d'accès refusé d'IAP. *IAP sur la passerelle vérifié sur `App_GKE` ; non réexécuté sur FreshRSS.*

#### Pour aller plus loin {#explore-further-18}

- Les applications mobiles utilisant l'API Google Reader ou Fever de FreshRSS ne peuvent pas effectuer de connexion Google, IAP les bloque donc. N'utilisez IAP que si chaque lecteur utilise le navigateur.
- Essayez `enable_cdn = true` avec IAP activé : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."*

#### Points de vigilance {#watch-out-for-18}

- IAP protège uniquement le chemin de la **passerelle**. Lorsque la passerelle est active, un service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de deuxième adresse (voir la section *Explore further* du Lab 19) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il ouvre donc également d'autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée au moment du plan plutôt que de bloquer tout le monde.

#### Rétablir {#revert-18}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` vers `https://$HOST/` renvoie à nouveau 200. Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément le rôle de `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor sur la Gateway du socle · trouver la règle (policy) associée au service de backend de la Gateway · observer le passage des sondes d'injection SQL et XSS de 200 à 403 · activer le CDN hors bande.
**Durée :** 35 min (propagation des règles ~5–10 min) · **Coût :** une règle Cloud Armor (frais mensuels et par règle) et l'équilibreur de charge mondial · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Crée la règle `<SERVICE>-waf-policy` (SQLi, XSS, LFI, RCE aux priorités 1000–1003 ; blocage par débit à 200 req/min par IP à la priorité 2000 ; autorisation par défaut) et l'attache via `GCPBackendPolicy`. Active la Gateway. Nécessite `service_type = "LoadBalancer"` ou `enable_custom_domain` (vérification lors du plan). |
| `admin_ip_ranges` | `[]` | Oui | CIDR autorisés à la priorité 100, en amont des règles du WAF. Également utilisés comme niveau d'accès administrateur VPC-SC (Lab 22). |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et attache toujours sa propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune règle n'est attachée. |
| `enable_cdn` | `false` | Oui | Active uniquement le chemin de la Gateway. La `GCPBackendPolicy` ne dispose pas de champ CDN, le service de backend conserve donc `enableCDN: false` tant que vous n'activez pas le CDN vous-même. Exclusif avec l'IAP. |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mise à jour** (attention : `enable_cloud_armor` n'est pas update-safe). La Gateway est déjà active dans le socle, seule la règle est donc créée et attachée. ~10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-16}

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/i/"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/i/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/i/?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

*Cloud Armor sur la Gateway vérifié sur `App_GKE` ; non réexécuté sur FreshRSS.*

Activez le CDN vous-même (le module ne peut pas le faire), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-19}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/i/"; done | sort | uniq -c`) — dès que la règle basée sur le débit se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles du WAF.

#### Points de vigilance {#watch-out-for-19}

- Les règles prennent **5 à 10 minutes** à se propager ; un code 200 immédiat sur une sonde d'attaque ne signifie pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de règle — seule la règle propre au module est attachée.
- Armor protège uniquement la Gateway ; lorsque la Gateway est active, il n'y a pas d'autre adresse publique, sauf si `service_type = "NodePort"`.
- La récupération de flux (feed fetching) est sortante et n'est pas affectée par Cloud Armor.
- Un paramètre CDN ajouté hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors d'une réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-19}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La règle est détachée et supprimée ; la Gateway est conservée, car `enable_custom_domain` la maintient.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit des accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Durée :** 15 min · **Coût :** volume Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur doit disposer du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et pour un projet imbriqué dans un dossier, `organization_id` est requis. Dans un projet géré par RAD, les champs VPC-SC sont masqués. L'activation des journaux d'audit ne nécessite rien en externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Crée un périmètre standard avec des niveaux d'accès pour le VPC, les IP admin, l'IAP et la CI/CD. Ignore l'action avec un avertissement (et signale `vpc_sc_enabled = false`) lorsqu'aucune organisation n'est trouvée, que `admin_ip_ranges` est vide ou que le déployeur n'a pas les permissions requises. |
| `vpc_cidr_ranges` | `[]` | Oui | CIDR VPC pour le niveau d'accès réseau ; vide = découvert (valeur de repli `10.0.0.0/8`). |
| `vpc_sc_dry_run` | `true` | Oui | Enregistre les violations sans bloquer. Conservez `true` tant que les journaux ne sont pas propres. |
| `organization_id` | `""` | Oui | Nécessaire pour les projets imbriqués dans un dossier ; découvert automatiquement sinon. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge dans le projet. Capture les événements DATA_READ, DATA_WRITE et ADMIN_READ en plus de ADMIN_WRITE par défaut. Recommandé pour les environnements soumis à des exigences de conformité. Augmente le volume des journaux et les coûts de stockage Cloud Logging associés. |

#### Étape 1 — Configurer {#step-1--configure-16}

```hcl
enable_audit_logging = true
# Only in a bring-your-own project inside an organisation:
# enable_vpc_sc    = true
# vpc_sc_dry_run   = true
# admin_ip_ranges  = ["<your-ip>/32"]     # Group 21 field; required for VPC-SC
# organization_id  = "<your-org-id>"      # if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Mise à jour** (avertissement sur `enable_audit_logging`). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-17}

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"   # a pod start reads secrets; or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

*Journaux d'audit et rapport d'omission VPC-SC vérifiés sur `App_GKE` ; non réexécutés sur FreshRSS.*

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et violations en mode simulation sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-20}

- Dans **IAM & Admin → Journaux d'audit** (IAM & Admin → Audit Logs), consultez les cases à cocher par service configurées par le module.
- Avec un périmètre en mode simulation, examinez une journée de journaux de violations avant de configurer `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-20}

- Les configurations d'audit sont **globales au projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux de simulation (dry-run) peut bloquer simultanément le téléchargement d'images, le proxy Cloud SQL et les lectures Secret Manager.

#### Rétablir {#revert-20}

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspect the workload:**

   ```bash
   kubectl get deploy,sts,pods,hpa,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers
   ```

2. **Keep one replica.** Laissez `min_instance_count = max_instance_count = 1` (Lab 4) : chaque pod exécute le cron de rafraîchissement des flux. Le HPA ne descend jamais en dessous d'un, donc pour libérer de la capacité sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Task 6).

3. **Update FreshRSS** en modifiant `application_version` (Lab 3). Le pod est remplacé (Recreate, une courte interruption) et FreshRSS applique ses propres migrations au démarrage.

4. **Refresh feeds now** au lieu d'attendre le cron :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- su -s /bin/sh www-data -c 'php /var/www/FreshRSS/app/actualize_script.php' | tail -5
   ```

   *Le chemin du script est celui qu'utilise le propre cron de FreshRSS ; il n'est pas exécuté dans l'enregistrement de test.*

5. **Manage users and the admin password.** Le mot de passe généré n'est utilisé que lorsque la première installation crée `admin` ; ensuite, FreshRSS en a la propriété. Modifiez-le dans FreshRSS (**Settings → Profile**), ou avec la CLI de FreshRSS dans le pod (`php /var/www/FreshRSS/cli/update-user.php --help`). Modifier la valeur dans Secret Manager ne change pas le mot de passe FreshRSS.

6. **Secrets, storage and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$PREFIX" --format="value(name)"
   kubectl get jobs,cronjobs -n "$NS"                       # db-create, db-init, db-export
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

7. **Back up both halves.** Le CronJob `db-export` (Lab 17) regroupe les deux dans une seule archive : le dump PostgreSQL et le partage NFS (`config.php`, favicons, fichiers utilisateurs) sous `nfs_files/`. FreshRSS peut également exporter les abonnements de chaque utilisateur au format OPML (**Subscription management → Import / export**).

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs:**

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50             # entrypoint lines, then Apache access/error log
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de logs (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   resource.labels.container_name="freshrss"
   ```

2. **Monitoring** — avec `support_users` configuré (Lab 2), ouvrez le `FreshRSS - GKE Dashboard` et examinez **Alerting → Policies** et **Uptime checks** (Lab 10).

3. **Load-balancer view** — **Network services → Load balancing** affiche le taux de requêtes, la latence et l'intégrité du backend pour la Gateway, et les décisions de Cloud Armor apparaissent dans les logs de requêtes du load balancer (`resource.type="http_load_balancer"`).

4. **Feed health** — La page **Subscription management** de FreshRSS signale les flux qui ne parviennent pas à se rafraîchir ; vérifiez-la après toute modification réseau (Lab 6).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

- **Gateway returns 503 while the pod is Ready with zero restarts:** la vérification d'intégrité (health check) échoue.
  `kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}'`
  doit afficher `/i/`, et `/i/` doit renvoyer un 200 littéral au niveau du pod :

  ```bash
  POD_IP=$(kubectl get pods -n "$NS" -l app="$APP" -o jsonpath='{.items[0].status.podIP}')
  kubectl run dbg -n "$NS" --rm -i --restart=Never --image=curlimages/curl:8.10.1 -- \
    curl -s -o /dev/null -w '%{http_code}\n' "http://$POD_IP/i/"          # 200
  ```

  Un chemin qui redirige (tel que `/`) passe le kubelet mais pas la Gateway. C'était le défaut corrigé par un test précédent. N'oubliez pas que la sonde est définie par `liveness_probe` et non par `health_check_config`.
- **Fresh Gateway returns 404/502 or refuses TLS:** attendez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat ; utilisez `kubectl port-forward` en attendant.
- **FreshRSS shows a database error after a password change or rotation:** `config.php` et la base de données ne sont plus synchronisées (Lab 16). Comparez-les avec la vérification de l'étape 1 du Lab 16.
- **The installer ran again / FreshRSS asks to be installed:** `config.php` est absent du répertoire de données — vérifiez que le partage NFS est monté sur `/var/www/FreshRSS/data` (Lab 13).
- **Pod not Ready / CrashLoopBackOff:**

  ```bash
  kubectl describe pod -n "$NS" <pod>
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  Les logs du point d'entrée affichent `FreshRSS DB host resolved to: …` en premier ; un hôte vide signifie que le câblage de `DB_*` est manquant. `exitCode 137` avec `reason: Error` correspond à une suppression par une sonde et non à un dépassement de mémoire (OOM).
- **Feeds stop updating:** vérifiez le cron (Task 2 step 5), la segmentation du réseau (Lab 6 bloque les flux en HTTP simple) et la page d'abonnement de FreshRSS pour identifier les erreurs par flux.
- **`db-init` Job stuck or failed:** `kubectl logs -n "$NS" job/"$SERVICE"-db-init --all-containers`.
  Le script attend PostgreSQL sans limite de temps, et si une étape `psql` échoue, il s'arrête avant d'indiquer au sidecar proxy de s'arrêter.
- **Pending pod:** `exceeded quota` (Lab 8), l'ajout d'un nœud par Autopilot (patienter) ou `FailedScaleUp` (quota de processeur du projet) — `kubectl describe pod` indique la raison.
- **Image build failed:** consultez **Cloud Build → History** ; un tag `application_version` incorrect fait échouer l'étape `FROM` et le pod conserve l'image précédente.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — l'espace de noms et la charge de travail, la base de données et l'utilisateur, les secrets Secret Manager (y compris le mot de passe administrateur), les buckets, les Jobs Kubernetes, la Gateway, le certificat et l'IP statique, la règle Cloud Armor et les objets de surveillance. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, l'instance Cloud SQL partagée, le serveur NFS, le registre) ne sont pas supprimées ici.

**Ce que les labs de fonctionnalités laissent derrière eux — supprimez-les vous-même :**

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 | PersistentVolumeClaim et disque si vous avez rétabli le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-le, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 18 | Votre bucket SQL intermédiaire | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les chez votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; règle de projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Les fichiers situés sur le partage NFS (`/share/<SERVICE>`) appartiennent au serveur NFS partagé.

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une IP statique globale peut prendre 20 à 30 minutes pour être libérée après la suppression de son load balancer.

---

Ces variables du groupe 0 sont déclarées par le module FreshRSS mais **ne sont pas transmises** au socle, leur modification n'a donc aucun effet : `requires_services`, `require_services_gcp_module`, `shared_users` (c'est la plateforme qui l'impose, pas Terraform), `technical_support_users`, `explicit_secret_values`, `scripts_dir`, `network_name`, `gke_cluster_selection_mode`, `quota_max_pods`, `quota_max_services`, `quota_max_pvcs`, `sql_instance_name`, `sql_instance_base_name`, `prereq_gke_subnet_cidr`, `prereq_gke_master_cidr_override`, `prereq_subnet_cidr_override`, `binauthz_evaluation_mode`, `job_execution_wait_timeout`, `job_active_deadline_seconds` et `extra_service_ports`.


## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif et les fonctionnalités du module. Utilisé pour la documentation et l'affichage dans l'interface utilisateur. À modifier uniquement lors de la personnalisation du module pour votre organisation. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant vers la documentation externe de ce module. Affichée dans l'interface utilisateur de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Énumère les autres modules de la plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre des déploiements. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface utilisateur de confirmation du déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reprennent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que reçoit tout déploiement automatisé ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Énumère les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. |
| `credit_cost` | `110` | **Non** | Nombre de crédits de plateforme consommés lorsque ce module est déployé. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. (par exemple, 100) |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si vrai, les utilisateurs doivent disposer de crédits suffisants pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur vrai pour qu'il soit répertorié publiquement dans le catalogue ; faux le restreint aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. Lorsque vrai, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux pour autoriser un déploiement autonome avec des ressources préalables intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir un support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé par Terraform pour créer et gérer les ressources. Doit disposer des autorisations IAM nécessaires dans le projet cible. Remplacez-le par un compte de service spécifique au projet pour les déploiements de production. (par exemple, 'deployer@my-project.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont l'identité doit être empruntée (impersonation) lors de l'appel des API GCP à partir de scripts shell (scripts de découverte, mise en miroir des images, configuration NFS, etc.). Requis pour les déploiements inter-projets où l'exécuteur Terraform ne dispose pas d'autorisations directes sur le projet. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (par exemple, 'deployer@my-project.iam.gserviceaccount.com') |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les Kubernetes Secrets, en contournant les lectures de sources de données Secret Manager. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `scripts_dir` | `""` | Oui | Chemin d'accès au répertoire contenant les scripts d'initialisation et utilitaires. Par défaut, il s'agit du répertoire de scripts intégré au module lorsqu'il est laissé vide. À remplacer lors de la fourniture de scripts personnalisés à partir d'un module conteneur (wrapper). Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `network_name` | `""` | Oui | Nom du réseau VPC à utiliser pour ce déploiement. Laissez vide pour découvrir automatiquement un unique réseau géré par Services_GCP. Requis lorsqu'il existe plus d'un réseau géré par Services_GCP dans le projet. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Sélection de cluster. Stratégie de choix du cluster cible. (par exemple, 'explicit', 'round-robin' ou 'primary') Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pods` | `""` | Oui | Nombre maximal de pods autorisés dans l'espace de noms. Laissez vide pour ne pas appliquer de quota sur le nombre de pods. Utilisé uniquement lorsque enable_resource_quota est vrai. (par exemple, '20') Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_services` | `""` | Oui | Nombre maximal de Kubernetes Services autorisés dans l'espace de noms. Laissez vide pour ne pas appliquer de quota sur le nombre de services. Utilisé uniquement lorsque enable_resource_quota est vrai. (par exemple, '10') Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pvcs` | `""` | Oui | Nombre maximal de PersistentVolumeClaims autorisés dans l'espace de noms. Laissez vide pour ne pas appliquer de quota sur le nombre de PVC. Utilisé uniquement lorsque enable_resource_quota est vrai et que workload_type est défini sur 'StatefulSet'. (par exemple, '5') Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante à utiliser. Lorsqu'il est défini, le déploiement cible directement cette instance au lieu d'en découvrir une automatiquement. Laissez vide pour découvrir automatiquement une instance gérée par Services_GCP ou utiliser l'instance intégrée (inline) créée par ce déploiement. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour l'instance Cloud SQL intégrée (inline) créée lorsqu'aucune instance existante n'est trouvée. L'ID de déploiement est ajouté pour garantir l'unicité entre les déploiements. (par exemple, 'app-sql') Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | Plage CIDR pour le sous-réseau GKE intégré (inline) créé lorsqu'un VPC Services_GCP existe mais qu'aucun cluster GKE n'est présent. Ne doit pas chevaucher d'autres sous-réseaux du VPC. Chaque déploiement App_GKE partageant le même VPC doit utiliser un CIDR distinct. (par exemple, '10.201.0.0/24') Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour la politique Binary Authorization. Utilisez 'ALWAYS_ALLOW' (par défaut) pour la configuration initiale, 'REQUIRE_ATTESTATION' pour imposer des images signées, ou 'ALWAYS_DENY' pour le verrouillage. Utilisé uniquement lorsque enable_binary_authorization est vrai et que Services_GCP n'a pas préconfiguré la politique. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend la fin du job de configuration de la base de données (db-create) avant de s'interrompre, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de se figer jusqu'à l'expiration du délai global (timeout) du build. Définissez-le au moins sur la propre durée d'exécution du job plus une marge. |
| `prereq_subnet_cidr_override` | `""` | **Non** | Remplacement du sous-réseau VPC intégré (inline). Intégré (inline) uniquement. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le Kubernetes Service, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reprend la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc sa définition n'a aucun effet ici. Par défaut, une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | Plan de contrôle `/28` du cluster intégré (inline). Intégré (inline) uniquement. |
| `job_active_deadline_seconds` | `3600` | Oui | Budget temporel pour un Kubernetes Job, mesuré à partir de la CRÉATION DU JOB — et non à partir du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, le premier job après une période d'inactivité attend donc qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives de backoff_limit. Déclaré ici pour refléter la Foundation ; main.tf ne le transmet pas, la valeur par défaut propre à App_GKE s'applique donc — le même schéma inerte que job_execution_wait_timeout. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Identity | Router les alertes de surveillance vers les équipes et appliquer des libellés d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes générés |
| Lab 3 — Application Identity | Renommer les éléments visibles par les opérateurs (tableau de bord, descriptions) sans modifier les noms des ressources, et comprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime & Scaling | Dimensionner le pod FreshRSS, le maintenir à un seul réplica, et apprendre quels paramètres d'exécution prennent effet et lesquels n'en ont pas |
| Lab 5 — Environment Variables & Secrets | Injecter une configuration en clair et des secrets Secret Manager dans le pod, et observer la relocalisation automatique des valeurs apparentées à des identifiants dans un Secret Kubernetes |
| Lab 6 — GKE Backend & Cluster | Isoler l'espace de noms avec une NetworkPolicy sans perturber la récupération des flux, et ajuster les délais d'arrêt et de déploiement |
| Lab 7 — StatefulSet / PVC | Convertir la charge de travail en un StatefulSet doté d'un disque par pod sur un chemin distinct, **prouver** la persistance et comprendre pourquoi le répertoire de données reste sur NFS |
| Lab 8 — Resource Quota | Plafonner la consommation de l'espace de noms à l'aide d'un ResourceQuota dimensionné pour préserver le bon fonctionnement des mises à jour progressives |
| Lab 9 — Reliability | Comprendre pourquoi un FreshRSS à réplica unique ne dispose pas de PodDisruptionBudget, et ajouter des contraintes de répartition topologique |
| Lab 10 — Observability | Ajuster la `liveness_probe` sur `/i/` (qui pilote également le test de santé de la Gateway), et ajouter un test de disponibilité et une alerte personnalisée |
| Lab 11 — Workload Automation | Exécuter des jobs d'initialisation ordonnés (et observer le comportement de `db-init`), un CronJob planifié et un service auxiliaire contacté par FreshRSS via une URL injectée |
| Lab 12 — CI/CD | Signer l'image pour Binary Authorization et consulter la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Constater que le répertoire de données de FreshRSS correspond au partage NFS, et prouver que `config.php` et vos fichiers survivent à un redémarrage |
| Lab 14 — Cloud Storage | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur web et le chiffrer avec CMEK |
| Lab 15 — Redis Cache | Identifier les variables Redis injectées par le module sur une application qui n'utilise pas Redis |
| Lab 16 — Database Backend | Identifier quels paramètres de base de données sont actifs, où FreshRSS conserve ses identifiants de base de données, et pourquoi la rotation des mots de passe requiert de la vigilance |
| Lab 17 — Backup & Maintenance | Planifier le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et examiner les prérequis d'une restauration |
| Lab 18 — Custom SQL Scripts | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS vers la base de données de l'application |
| Lab 19 — Access & Networking | Inspecter la Gateway HTTPS de référence et le certificat `nip.io`, et observer l'impact d'un changement de domaine ou d'adresse IP sur l'URL de base enregistrée par FreshRSS |
| Lab 20 — Identity-Aware Proxy | Imposer une authentification Google en amont de FreshRSS grâce à IAP |
| Lab 21 — Cloud Armor & CDN | Associer un WAF Cloud Armor pour bloquer les attaques SQLi/XSS et appliquer une limitation du taux de requêtes, et observer le rôle exact de `enable_cdn` |
| Lab 22 — VPC Service Controls & Audit Logging | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) |
