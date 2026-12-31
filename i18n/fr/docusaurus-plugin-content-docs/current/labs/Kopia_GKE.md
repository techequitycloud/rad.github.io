---
title: "Kopia sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer Kopia sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/Kopia_GKE.md @ ce7fdd13 sha256:309303ab0f9e -->

# Kopia sur GKE Autopilot — Guide de lab {#kopia-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Kopia_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 40 à 60 minutes, dont une grande partie à attendre
le premier déploiement et le passage au load balancer L4 ; chaque lab thématique 5 à 40 minutes ;
ensemble du lab de bout en bout environ 6 à 7 heures.

Kopia est un outil de sauvegarde open source : les clients réalisent des snapshots chiffrés, dédupliqués
et compressés de leurs fichiers et les stockent dans un *référentiel*. Le module **Kopia sur GKE Autopilot**
exécute Kopia en **mode serveur de référentiel** (repository-server mode) : un serveur Kopia unique possède
un référentiel conservé dans Cloud Storage, permettant à des clients de ligne de commande `kopia` distants
sur d'autres machines d'y envoyer des snapshots et de les restaurer. Le module construit une image légère
de wrapper avec Cloud Build (`FROM kopia/kopia:<version>`, où `latest` correspond au `0.23.1` épinglé) dont le script de démarrage
se connecte au référentiel — ou le crée au premier démarrage — dans le bucket `gcs-<service>-storage` sous le préfixe
`repository/`, en utilisant le propre client Cloud Storage de Kopia. Il provisionne ensuite un utilisateur de
référentiel `admin@kopia`, active la liste de contrôle d'accès (ACL) de Kopia et lance le serveur sur le port
**51515** avec **son propre certificat TLS auto-signé**. Le certificat est généré une seule fois et conservé
à l'emplacement `/var/lib/kopia/tls/`, qui est le même bucket `storage` monté avec GCS Fuse, de sorte que les redémarrages
le réutilisent. Deux secrets générés le pilotent : `ADMIN_PASSWORD` (l'interface Web et l'API de contrôle du
serveur) et `REPO_PASSWORD` (le mot de passe de chiffrement du référentiel, qui est également le mot de passe
utilisé par une session client). Il n'y a **pas de base de données Cloud SQL** (`database_type = "NONE"`), pas de Redis (le
wrapper force sa désactivation) et pas de NFS par défaut. Tout le reste — réseau, secrets, jobs, sécurité
et surveillance — provient du socle App_GKE.

**Pourquoi GKE uniquement.** Les sessions client de Kopia reposent sur gRPC, que Kopia ne prend en charge
qu'au-dessus de son propre protocole TLS. Une variante Cloud Run a été développée puis supprimée : la façade
de Cloud Run termine toujours le TLS elle-même, de sorte que les sessions de snapshot échouaient tandis que
l'API REST fonctionnait. Sur GKE, le module publie Kopia via un service **LoadBalancer L4** simple qui transmet
le flux TLS directement au pod. **Le paramètre `enable_custom_domain = true` par défaut du module ne fait pas cela** — il place Kopia
derrière la passerelle (Gateway), un équilibreur de charge HTTPS — ce qui amène la tâche 1 à le désactiver.
Voir le lab 19.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur la stratégie
de sauvegarde. C'est de nombreux labs en un : tout le monde déploie et vérifie une base de référence, puis vous
choisissez les labs thématiques qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (tâches 1 à 2).** Déployer une base de référence, la basculer vers le load balancer L4,
  et la vérifier avec un client `kopia` réel et un snapshot. Tout le monde réalise cette partie.
- **Partie 2 — Labs thématiques.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté
  par groupe (lab 4 = groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent
  être exécutés dans n'importe quel ordre. Chacun énonce son objectif, son temps, son coût et ses prérequis,
  puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
  Deux groupes (base de données, SQL personnalisé) n'ont aucune action à mener car il n'y a pas de base de données,
  et trois (Gateway, IAP, Cloud Armor) placent un proxy HTTPS devant Kopia que ses clients ne peuvent pas
  utiliser ; leurs labs expliquent pourquoi.
- **Partie 3 — Exploiter, observer, dépannage, supprimer (tâches 3 à 6).**

### Ce qui a été testé, et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code de socle partagé et de déploiements antérieurs de ce catalogue.
Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu du lab {#lab-menu}

| Lab | Groupe | Objectif (ce que vous saurez faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Kopia, le basculer vers le load balancer L4, connecter un client `kopia` et réaliser un snapshot | 40 à 60 min | Base de référence | La CLI `kopia` sur votre poste de travail |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des destinataires et apposer des libellés d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes qui apparaissent | 15 min | Non (alerte / tableau de bord uniquement) | Aucun |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que voient les opérateurs, épingler la version de Kopia et apprendre quels champs d'identité sont immuables | 15 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Comprendre pourquoi Kopia s'exécute sur exactement un pod, et quels paramètres de taille permettent d'atteindre un pod en cours d'exécution | 20 min | Oui (pod plus grand) | Aucun |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets Secret Manager dans le pod, et observer les valeurs ayant l'apparence de secrets être déplacées automatiquement dans un Secret Kubernetes | 20 min | Négligeable | Aucun (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Empêcher deux serveurs Kopia de se chevaucher lors d'un déploiement progressif, et ajouter une NetworkPolicy sans couper l'accès aux clients | 30 min | Non | Le service mesh nécessite ASM (non disponible dans les projets gérés par RAD) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Déplacer le certificat TLS sur un disque par pod, comprendre pourquoi cela modifie l'empreinte, et le remettre en place | 35 min | Oui (disque de 10 Go) | Aucun |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Créer le ResourceQuota d'espace de noms et voir laquelle de ses tailles ce module vous permet de définir | 15 min | Non | Aucun |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Comprendre pourquoi un Kopia à serveur unique ne dispose pas de PodDisruptionBudget, et l'impact d'une mise à niveau de nœud sur celui-ci | 10 min | Non | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes TCP de Kopia, comprendre pourquoi un test de disponibilité (readiness) HTTP ne peut pas fonctionner ici, et ajouter une alerte personnalisée | 20 min | Faible | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter une paire ordonnée de jobs d'initialisation et un CronJob planifié qui vérifie que le serveur Kopia répond | 25 min | Faible | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Monter le partage NFS partagé, prouver qu'un fichier survit à un redémarrage, et comprendre pourquoi Kopia n'en a pas besoin | 20 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Lire le bucket du référentiel, et ajouter un bucket, un montage GCS supplémentaire ainsi que CMEK | 25 min | Faible (bucket, clé KMS) | Aucun |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Confirmer que le wrapper maintient Redis désactivé quel que soit le contenu du formulaire | 5 min | Non | Aucun |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Confirmer l'absence de base de données, et identifier les champs de base de données qui n'ont aucun effet ici | 10 min | Non | Aucun |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Comprendre pourquoi la sauvegarde de base de données du socle n'a pas lieu d'être ici, et protéger à la place le bucket du référentiel | 15 min | Faible | Aucun |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Constater que les scripts SQL personnalisés n'ont aucune base de données sur laquelle s'exécuter | 5 min | Non | Aucun |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Attribuer une IP réservée stable au load balancer L4, et comprendre pourquoi la passerelle ne peut pas acheminer Kopia | 25 min | Oui (IP statique régionale) | Aucun |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Comprendre pourquoi IAP ne peut pas se placer devant Kopia, et la protection de plan qui s'active sans identifiants | 10 min | Non | Aucun (lecture seule) |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Comprendre pourquoi Cloud Armor et CDN ne peuvent pas protéger Kopia, et ce qui le protège à la place | 10 min | Non | Aucun (lecture seule) |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'enregistrement d'audit du projet ; lire la configuration d'un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le serveur de dépôt Kopia depuis la plateforme RAD, le publier sur un équilibreur de charge L4 et connecter un vrai client `kopia` avec le bon mot de passe et la bonne empreinte de certificat.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a bien pris effet en relisant l'objet Kubernetes déployé, le bucket, le secret ou la stratégie (policy).
- Distinguer les paramètres qui s'appliquent à Kopia de ceux qui sont inertes ou nuisibles ici.
- Exploiter, observer, dépanner et supprimer le déploiement sans perdre les données de sauvegarde.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer cela vous-même au préalable : la plateforme détecte automatiquement si le projet cible existe déjà et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et
  `gcloud auth application-default login` terminés.
- **Propriétaire du projet** (Project Owner, ou équivalent) IAM sur le projet, afin de pouvoir lire le cluster, Secret Manager, les buckets et Monitoring. `kubectl` a besoin au minimum du rôle **Développeur Kubernetes Engine** (Kubernetes Engine Developer).
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifient ensuite à l'aide du bouton **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- La **CLI `kopia`** sur votre poste de travail (le client), ainsi que `curl` et `openssl`.

Définissez ces variables de shell une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="kopia"              # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
export LOCATION=$(gcloud container clusters list --project="$PROJECT" --format="value(location)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --location="$LOCATION" --project="$PROJECT"

# Derived names. The workload, Service, namespace and buckets are named after the SERVICE NAME
# (application_name + tenant_id + an 8-character hash); the Kopia secrets use the TENANT prefix.
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"
export PREFIX="${SERVICE#${APP}}"                 # tenant prefix, e.g. demo1a2b3c4d
export WL="deploy/$SERVICE"                       # a Deployment by default
export BUCKET="gcs-$SERVICE-storage"              # the Kopia repository bucket
SECRETS="$PREFIX"; [ "$APP" = "kopia" ] || SECRETS="$PREFIX-$APP"   # another name than kopia is part of the secrets' names
export ADMIN_SECRET="secret-$SECRETS-admin-password"
export REPO_SECRET="secret-$SECRETS-repo-password"
echo "Namespace=$NS  Service=$SERVICE  Prefix=$PREFIX  Bucket=$BUCKET"
```

Exécutez à nouveau le bloc de noms dérivés après la tâche 1, une fois que l'espace de noms existe. `LB_IP`, `FP` et les deux mots de passe sont définis dans la tâche 2.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plans) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Modifiable sans risque ou non.** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées du module. Un champ marqué comme modifiable sans risque peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce marquage affiche un avertissement avant que vous ne le modifiiez, car le changement peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est réglé sur **Enforce Update Safe**, les champs non marqués sont en lecture seule — c'est la plateforme qui protège un déploiement de production, il ne s'agit pas d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis continuez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel.
- **La validation au moment du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue au moment du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en montrent délibérément un.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis faites un **Revert** (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de l'origine d'un changement.
- **Vérifier en relisant la ressource déployée.** Chaque étape de vérification lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` du point de terminaison (endpoint), ou un cycle écriture-redémarrage-lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres sont passés au vert sans rien modifier (ils sont signalés dans la section *Watch out for* de chaque lab). Une application réussie (verte) n'est pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

La ligne de base (baseline) correspond aux valeurs par défaut du module plus **un changement** : `enable_custom_domain = false`. Le groupe 1
(`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez définir lors de la création.

Ce que les valeurs par défaut vous offrent : un pod Kopia (1 vCPU / 1 Go) exécuté en tant que **Deployment** — sur GKE, `min_instance_count = 0` exécute toujours un pod, et `max_instance_count = 1` le maintient à un ; des sondes TCP de démarrage et de vivacité sur le port 51515 ; le bucket `storage` monté avec GCS Fuse à
`/var/lib/kopia` (pour le certificat TLS) et utilisé directement par Kopia comme dépôt ; les secrets
`secret-<tenant-prefix>-admin-password` et `secret-<tenant-prefix>-repo-password` (pour le nom par défaut `kopia`), synchronisés dans l'espace de noms ; les buckets `gcs-<service>-storage` et le bucket `gcs-<service>-backups` du socle ; pas de base de données, pas de proxy Cloud SQL, pas de NFS et pas de Redis. Avec `enable_custom_domain = true` (valeur par défaut), le module crée également une passerelle (Gateway) avec un certificat géré par Google `nip.io` et transforme le Service en `ClusterIP` ; lorsqu'il est défini sur `false`, le Service est un **L4 LoadBalancer** qui écoute sur le port **80** et redirige vers le port 51515 de Kopia.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Kopia (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie Services_GCP en premier si le projet ne l'a pas, puis construit l'image conteneur wrapper avec Cloud Build, crée les deux secrets, les buckets, l'espace de noms et les secrets Kubernetes synchronisés depuis Secret Manager, puis le Deployment et la Gateway. Lors de son premier démarrage, Kopia crée le dépôt et le certificat TLS. Un premier déploiement prend environ **20 à 35 minutes**.

   > Sur un cluster tout neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les logs.

3. **Passer à l'équilibreur de charge L4.** Ouvrez le déploiement, cliquez sur **Update**, cochez **Enable advanced mode**, et dans le groupe 19, définissez :

   ```hcl
   enable_custom_domain = false     # publish Kopia on an L4 LoadBalancer, not the Gateway
   ```

   La Gateway, son certificat et son IP globale sont supprimés et le Service devient un
   `LoadBalancer` avec une adresse régionale (réservée, car `reserve_static_ip = true`). Environ
   10 minutes. Le lab 19 explique pourquoi cela est nécessaire.

4. Réexécutez le bloc de noms dérivés de la section **Prerequisites**, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get deploy,pods,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway -n "$NS"                                   # none after step 3
   kubectl get svc "$SERVICE" -n "$NS" \
     -o jsonpath='{.spec.type}{"  "}{range .spec.ports[*]}{.port}->{.targetPort}{"\n"}{end}'
   # LoadBalancer  80->51515
   export LB_IP=$(kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
   echo "Kopia server: https://$LB_IP:80"
   ```

   Attendez-vous à un Deployment `$SERVICE` avec un pod, aucun job de base de données, le CronJob
   `$SERVICE-files-export` (lab 17), et un
   service `LoadBalancer` sur le port 80. Il n'y a pas de conteneur `cloud-sql-proxy`.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'il fait |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par ex., 'us-central1'). Utilisé comme solution de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |
| `project_id` | *(required)* | **No** | Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant de tenant utilisé dans la nommant des ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms séparé. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par ex., prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID du compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Health.** Le port 80 utilise TLS (le certificat propre à Kopia), et non pas du HTTP en clair, et chaque point de terminaison Kopia nécessite une authentification — la réponse correcte est donc **401** :

   ```bash
   curl -sk -o /dev/null -w "%{http_code}\n" "https://$LB_IP:80/"     # 401
   ```

   *Le code 401 sur le port HTTPS 80 est la réponse correcte enregistrée dans le référentiel de base du 12-08-2026.* Une requête `http://` en clair vers le même port est refusée, et rien n'écoute sur le port 443.

2. **Lire le journal de démarrage.** Il affiche chaque étape du script de démarrage :

   ```bash
   export POD=$(kubectl get pods -n "$NS" -o jsonpath='{.items[0].metadata.name}')
   kubectl logs -n "$NS" "$POD" -c "$APP" | grep cloud-entrypoint
   ```

   Attendez-vous à voir `Creating a new repository at gs://…/repository/` lors du tout premier démarrage (après une ligne
   `Connect failed`) puis `Connected to existing repository.` par la suite ; `Created repository
   user admin@kopia.` (ou `…already existed — password refreshed.`) ; la ligne ACL ; et
   `No persisted TLS certificate found — generating one now` lors du premier démarrage uniquement, puis
   `Reusing persisted TLS certificate`.

3. **Obtenir l'empreinte du certificat.** Chaque client l'épingle (pin). Kopia l'affiche une seule fois, au premier démarrage ; vous pouvez la recalculer à tout moment à partir du certificat présent dans le bucket :

   ```bash
   export FP=$(gcloud storage cat "gs://$BUCKET/tls/cert.pem" \
     | openssl x509 -noout -fingerprint -sha256 | cut -d= -f2 | tr -d : | tr 'A-F' 'a-f')
   echo "$FP"
   ```

4. **Obtenir les deux mots de passe.** Ils ne sont **pas interchangeables** :

   ```bash
   export ADMIN_PASSWORD=$(gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT")
   export REPO_PASSWORD=$(gcloud secrets versions access latest --secret="$REPO_SECRET" --project="$PROJECT")
   ```

   `ADMIN_PASSWORD` permet de se connecter à l'interface web et à l'API de contrôle du serveur en tant que `admin`. `REPO_PASSWORD`
   est le mot de passe de chiffrement du dépôt **ainsi que** le mot de passe de l'utilisateur du dépôt
   `admin@kopia` auprès duquel une session client s'authentifie. **Ne modifiez jamais `REPO_PASSWORD`** : il
   dérive la clé de chaque instantané jamais écrit.

5. **Connecter un client et effectuer un instantané.** Sur votre station de travail :

   ```bash
   kopia repository connect server \
     --url="https://$LB_IP:80" \
     --server-cert-fingerprint="$FP" \
     --password="$REPO_PASSWORD" \
     --override-username=admin --override-hostname=kopia

   mkdir -p ./kopia-lab && echo "hello from the Kopia GKE lab" > ./kopia-lab/hello.txt
   kopia snapshot create ./kopia-lab
   kopia snapshot list
   ```

   Un instantané listé prouve que la session gRPC fonctionne de bout en bout, et pas seulement l'API REST. Se connecter
   avec `--password="$ADMIN_PASSWORD"` à la place échoue avec `PermissionDenied: access denied` —
   *observé lors du développement du module*.
   Le référentiel de base du 12-08-2026 n'a pas enregistré d'instantané, vous pouvez donc considérer cette étape comme votre propre preuve.
   `--override-username=admin --override-hostname=kopia` fait en sorte que le client se présente comme
   `admin@kopia`, l'utilisateur fourni au serveur ; l'ACL par défaut de Kopia permet à chaque `user@host` de lire et
   d'écrire les instantanés de son propre nom d'hôte.

6. **L'interface web (facultatif).** Ouvrez `https://<LB_IP>:80/` dans un navigateur, acceptez l'avertissement concernant le certificat auto-signé, et connectez-vous en tant que `admin` avec `ADMIN_PASSWORD`. *Non enregistré lors des exécutions.*

7. **Voir ce que le déploiement de base a provisionné :**

   ```bash
   gcloud storage ls "gs://$BUCKET/"                       # repository/ and tls/
   gcloud storage ls "gs://$BUCKET/repository/" | head     # Kopia's own pack and index blobs
   gcloud secrets list --project="$PROJECT" --filter="name~$PREFIX" --format="value(name)"
   kubectl get pod "$POD" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'
   ```

   Le contenu du dépôt est chiffré par Kopia avant d'atteindre le bucket.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent à un espace de noms, un Deployment et un bucket **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs devant se voir accorder l'accès au projet Google Cloud, aux alertes de surveillance et aux notifications (par ex., ['admin@example.com', 'ops@example.com']). |
| `resource_labels` | `{}` | Oui | Libellés fusionnés avec les libellés de chaque ressource (en plus des propres libellés du module `application`, `deployment`, `tenant`, `managed-by`, `module`). |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update** (Mettre à jour). Attendez-vous à ce que les canaux de notification, deux règles d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour sur place** sur l'espace de noms, le Deployment, les objets de compte de service et les buckets. Rien n'est remplacé. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

```bash
# Labels reached the live Kubernetes objects (they existed before this update)
kubectl get ns "$NS" --show-labels | tr ',' '\n' | grep -E "env=|cost-team="
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.labels}{"\n"}'          # contains cost-team: platform

# ...and a GCS bucket
gcloud storage buckets describe "gs://$BUCKET" --format="yaml(labels)"

# Monitoring objects created by support_users
gcloud beta monitoring channels list --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,type,labels.email_address)"
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,enabled)"                                      # cpu- and memory-utilization-alert
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "GKE Dashboard"
```

Résultat attendu : les deux libellés présents sur les trois éléments ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord GKE pour le déploiement. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

*Vérifié sur `App_GKE`*, Groupe 2, qui appelle le même code de socle ; non réexécuté sur Kopia.

#### Pour aller plus loin {#explore-further}

- Ajoutez une seconde adresse et confirmez qu'un second canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et prenez un instantané plus important depuis votre client pour voir le panneau processeur (CPU) bouger (Kopia hache, compresse et chiffre lors du téléversement).

#### Points de vigilance {#watch-out-for}

- Les clés et valeurs des libellés doivent être en minuscules (règles des libellés GCP). Un libellé invalide provoque l'échec de l'apply sur la première ressource GCP qui le rejette.
- `support_users` est réservé aux alertes. L'accès à l'application est contrôlé par IAP (Lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

Le retour arrière supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonction de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance activée).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, et identifier quel champ d'identité ne doit jamais être modifié.

**Vous allez :** définir un nom d'affichage et une description et trouver où ils apparaissent · comprendre pourquoi `application_name` est fixe · voir ce que `application_version` fait sur un build personnalisé.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** le paramètre `support_users` du Lab 2 permet l'existence du tableau de bord, qui est l'endroit où le nom d'affichage apparaît.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `application_name` | `"kopia"` | **Non** | Nom de l'application utilisé dans le nommage des ressources. Doit commencer par une lettre et contenir uniquement des lettres minuscules, des chiffres et des tirets (1 à 20 caractères). (par ex., "kopia") |
| `application_version` | `"latest"` | Oui | Tag de version de l'image Docker Kopia. Utilisez 'latest' pour la version stable la plus récente, ou épinglez une version spécifique pour des déploiements reproductibles. (par ex., 'latest', 'v1.9.0') |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif du déploiement Kopia. Alimente la description de la charge de travail GKE et la documentation de la plateforme. (par ex., 'Serveur de dépôt de sauvegarde, adossé à Cloud Storage') |
| `application_display_name` | `"Kopia"` | Oui | Nom d'application lisible par l'homme à des fins d'affichage. (par ex., "Kopia") |

**Ce que chaque paramètre fait réellement dans ce module.**

- `application_version` sélectionne le tag `kopia/kopia` à partir duquel l'image est construite, via l'argument de build
  `KOPIA_VERSION` : `latest` (la valeur par défaut) construit la version épinglée **0.23.1**, toute autre
  valeur construit ce tag. Le module utilise délibérément son propre argument de build, afin que le paramètre
  `APP_VERSION` du socle ne puisse pas l'écraser. L'exemple du formulaire `v1.9.0` n'est pas un format de tag Kopia
  à copier — utilisez un véritable tag de version de `kopia/kopia`.
- `application_display_name` et `description` sont transmis au socle en tant que nom d'affichage
  et description (tableaux de bord et documentation de la plateforme). Ils ne modifient pas la charge de travail.
- `application_name` fait partie de chaque nom de ressource. Ne le modifiez jamais après le premier déploiement.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Kopia (lab)"
description              = "Kopia repository server for the lab"
application_version      = "0.23.1"     # the version latest already maps to: same image, explicit pin
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Les champs d'affichage se mettent à jour sur place. Épingler la version que `latest` construit déjà peut
tout de même déclencher un build, car la chaîne de version a changé ; dans les deux cas, le dépôt n'est pas touché.
Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep -i "kopia"
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

*Vérifié sur `App_GKE`*, Groupe 3, qui appelle le même code de socle ; non réexécuté sur Kopia. Le tableau de bord n'existe que lorsque la surveillance est activée (paramètre `support_users` du Lab 2).

#### Pour aller plus loin {#explore-further-1}

- **Mettre à niveau Kopia.** Définissez `application_version` sur une version `kopia/kopia` plus récente, appliquez, puis exécutez
  `kopia snapshot list` depuis votre client. Le format du dépôt est géré par Kopia lors de la mise à niveau ; lisez les
  notes de version de Kopia avant un saut majeur, et effectuez d'abord une copie du bucket (Lab 17).
- Lisez la règle de sonde de vivacité (liveness) du pod (`imagePullPolicy`) :
  `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].imagePullPolicy}'` : `Always` pour les builds personnalisés, afin qu'une image reconstruite sous un tag réutilisé soit tout de même récupérée.

#### Points de vigilance {#watch-out-for-1}

- Une augmentation de version reconstruit l'image ; si le build échoue, la charge de travail conserve l'image précédente.
- La stratégie par défaut de ce module est `RollingUpdate` (pas de NFS), ce qui fait qu'un changement de version
  exécute brièvement **deux** serveurs Kopia sur un même dépôt. Consultez le Lab 6 avant la mise à niveau.
- **Ne modifiez jamais `application_name` (ni `tenant_id`) après le premier déploiement.** Un nouveau nom signifie
  de nouveaux buckets — un dépôt entièrement neuf et vide — et l'ancien est abandonné ou supprimé.

#### Rétablir {#revert-1}

```hcl
application_display_name = "Kopia"
description              = "Kopia — a fast, secure, open-source backup tool running in repository-server mode, backed by Cloud Storage"
application_version      = "latest"     # optional; triggers another build
```

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** comprendre pourquoi Kopia exécute un seul pod, et quels paramètres de dimensionnement permettent d'obtenir un pod en cours d'exécution.

**Vous allez :** lire le HPA et voir que `min_instance_count = 0` exécute toujours un pod · modifier le CPU/la mémoire et voir le pod remplacé.
**Temps :** 20 min · **Coût :** le pod plus grand est facturé à sa taille jusqu'à ce que vous fassiez un retour arrière · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Définissez sur true pour déployer l'infrastructure de l'application. Si false, seules les ressources partagées (secrets, stockage, IAM) sont créées sans déployer la charge de travail GKE proprement dite. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active l'autoscaling vertical des pods (VPA). Lorsqu'il est activé, le HPA basé sur le CPU/la mémoire est désactivé pour éviter les conflits. Le VPA optimise automatiquement les requêtes de ressources. (ex. : false) |
| `min_instance_count` | `0` | Oui | Nombre minimal de réplicas de pods à maintenir en cours d'exécution à tout moment. Par défaut à 0 (mise à l'échelle à zéro ou scale-to-zero) — le dépôt de Kopia réside nativement dans Cloud Storage, et non sur un volume local à l'instance, de sorte qu'un démarrage à froid se reconnecte simplement et (uniquement lors du premier démarrage) régénère son certificat TLS. Doit être inférieur ou égal à max_instance_count. (ex. : 0) |
| `max_instance_count` | `1` | Oui | Nombre maximal de réplicas de pods autorisés à s'exécuter simultanément. Pour Kopia sans mode distribué, 1 est typique. Doit être supérieur ou égal à min_instance_count. (ex. : 1, 3) |
| `timeout_seconds` | `300` | Oui | Délai d'attente de la requête en secondes (0-3600). Temps maximal qu'une requête peut prendre. (ex. : 300) |
| `enable_cloudsql_volume` | `false` | Oui | Injecte un conteneur sidecar Cloud SQL Auth Proxy dans le pod GKE. Kopia n'utilise pas Cloud SQL — cela doit rester à false, sauf si vous exécutez un sidecar personnalisé aux côtés de Kopia. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image du conteneur Kopia dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub et améliorer la fiabilité des pull dans les environnements de production. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Kubernetes Service. (ex. : &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Oui | Libellés personnalisés appliqués spécifiquement à la ressource Kubernetes Service. (ex. : &#123; category = "production", tier = "database" }) |
| `cloud_sql_proxy_version` | `"2-alpine"` | Oui | Tag de l'image Cloud SQL Auth Proxy. Non applicable — Kopia n'a pas de base de données Cloud SQL. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée au conteneur Kopia. (ex. : '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Oui | Limite de mémoire allouée au conteneur Kopia. Kopia est un serveur Go léger ; 256Mi suffisent amplement. (ex. : '256Mi', '512Mi') |

**Ce qui s'applique ici.** Un serveur de dépôt Kopia suppose qu'il est le **seul** serveur pour son
dépôt : la maintenance (ramasse-miettes ou garbage collection, compaction) et les étapes de configuration initiale de l'utilisateur/des ACL s'exécutent
directement sur le dépôt. Conservez `max_instance_count = 1`. Sur GKE, le module n'exécute jamais moins
d'un pod : `min_instance_count = 0` devient un minimum de HPA de 1, de sorte que la formulation "scale-to-zero" du formulaire
ne s'applique pas ici. `cpu_limit` et `memory_limit` sont les champs de taille en direct de ce module
(`container_resources` est déclaré mais n'est pas transmis ; voir l'Annexe). `timeout_seconds` est le
délai d'attente du backend de la Gateway, et Kopia n'utilise pas la Gateway (Lab 19). `enable_cloudsql_volume` et
`cloud_sql_proxy_version` n'ont aucune base de données sur laquelle agir.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit    = "2000m"     # the pod is replaced with this size (see Verify)
memory_limit = "2Gi"
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour (Update)**. Le pod est remplacé par la nouvelle taille. La valeur par défaut `RollingUpdate` démarre le nouveau pod avant que l'ancien ne s'arrête, de sorte que deux serveurs se chevauchent un instant ; `deployment_strategy = "Recreate"` (Lab 6) évite cela. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get hpa -n "$NS"                                       # MINPODS 1  MAXPODS 1
kubectl get pods -n "$NS" -o custom-columns=\
"NAME:.metadata.name,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Attendu : un pod, et les limites affichent la taille que vous avez définie (CPU `2` / `2Gi` ; Autopilot peut arrondir une taille
à une valeur qu'il autorise) : le pod est remplacé par la nouvelle taille. *À lire à partir du code
(`App_GKE/container_sizes.tf`).*

#### Pour aller plus loin {#explore-further-2}

- Les uploads de snapshots sont gourmands en CPU (hachage, compression, chiffrement). Surveillez
  `kubectl top pods -n "$NS" --containers` lors d'un gros snapshot pour décider si 1 vCPU
  suffit.
- `enable_vertical_pod_autoscaling = true` remplace le HPA par un VPA ; avec un seul pod et
  `min_instance_count` à 0 ou 1, le plan l'accepte. *Code uniquement sur Kopia.*

#### Points de vigilance {#watch-out-for-2}

- **N'augmentez pas `max_instance_count` au-dessus de 1.** Deux serveurs sur un même dépôt entrent en concurrence pour les opérations de maintenance et de démarrage.
- Sur Autopilot, vous payez pour les **requêtes** ; si aucune requête n'est définie, les requêtes sont égales aux limites.

#### Rétablir {#revert-2}

```hcl
cpu_limit    = "1000m"
memory_limit = "1Gi"
```

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** transmettre des configurations et des secrets au pod en toute sécurité — valeurs en clair sous forme de variables d'environnement, secrets de Secret Manager via la synchronisation GKE Secret Manager, et valeurs en clair d'apparence confidentielle retirées automatiquement de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement en clair · voir une valeur nommée comme un jeton (token) devenir un `secretKeyRef` · lire le calendrier de rotation.
**Temps :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques pour le conteneur Kopia sous forme de paires clé-valeur. (ex. : &#123; FB_LOG_LEVEL = "info" }) |
| `secret_environment_variables` | `{}` | Oui | Variables d'environnement provenant de Secret Manager. Associe le nom de la variable d'environnement au nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création ou la mise à jour d'un secret avant de procéder aux opérations dépendantes. (ex. : 30) |
| `secret_rotation_period` | `"2592000s"` | Oui | Calendrier de rotation des secrets. (ex. : '2592000s' pour 30 jours) |

**Propres variables de Kopia.** La configuration de Kopia définit toujours `ADMIN_USERNAME = "admin"`, et
vos `environment_variables` y sont fusionnées, de sorte que la définition de `ADMIN_USERNAME` ici renomme à la fois l'utilisateur de l'interface Web et l'utilisateur du dépôt (`<name>@kopia`) au prochain démarrage. Le script de démarrage lit également
`ADMIN_PASSWORD`, `REPO_PASSWORD` et `KOPIA_GCS_BUCKET` ; ne les surchargez pas.

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant fait échouer le déploiement). Éinglelez le réplica
à votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-kopia-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Puis dans **Mise à jour (Update)** :

```hcl
environment_variables = {
  LAB_GROUP     = "5"                     # plain config, visible in the pod spec
  LAB_API_TOKEN = "not-really-secret"     # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-kopia-key"           # env name -> Secret Manager secret name
}                                         # use single underscores: the sync rejects "__"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Mise à jour (Update)**. Le secret est ajouté à la synchronisation Secret Manager, les secrets Kubernetes sont mis à jour et
le pod est redémarré (rolling). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_API_KEY LAB_API_TOKEN'
# 5 / lab-secret-value / not-really-secret
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^(LAB_|ADMIN_PASSWORD|REPO_PASSWORD|KOPIA_GCS_BUCKET)"
gcloud secrets describe "$ADMIN_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Attendez-vous à ce que `LAB_GROUP` et `KOPIA_GCS_BUCKET` soient des valeurs en clair, et que `LAB_API_KEY`, `LAB_API_TOKEN`,
`ADMIN_PASSWORD` et `REPO_PASSWORD` soient des références de secrets. *Vérifié sur `App_GKE`*, Groupe 5, qui appelle le même code Foundation ; non réexécuté sur Kopia. Un pod qui est
`Running` constitue en soi une preuve : une référence de secret non résoluble empêche un pod de démarrer. Kopia
ignore les variables `LAB_*`. Relancez `kopia snapshot list` depuis votre client pour confirmer que
le redémarrage n'a rien perdu.

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret et observez le secret Kubernetes s'aligner en l'espace de deux
  minutes environ ; le processus en cours d'exécution conserve l'ancienne valeur jusqu'à `kubectl rollout restart "$WL" -n "$NS"`.

#### Points de vigilance {#watch-out-for-3}

- **Ne modifiez jamais `REPO_PASSWORD`.** C'est le mot de passe de chiffrement du dépôt ; une valeur différente
  ne peut pas ouvrir le dépôt existant. `secret_rotation_period` programme uniquement des notifications — il
  ne fait pivoter aucun secret.
- `ADMIN_PASSWORD` peut être modifié en toute sécurité dans Secret Manager (ajoutez une version, puis redémarrez le pod) ; cela
  protège uniquement l'interface Web et l'API de contrôle.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-kopia-key --project="$PROJECT" --quiet`.

---

### Lab 6 — Configuration du backend GKE (Groupe 6) {#lab-6--gke-backend-config-group-6}

> **Objectif :** empêcher deux serveurs Kopia de se chevaucher lors d'un déploiement progressif, et isoler l'espace de noms avec une NetworkPolicy sans couper l'accès aux clients.

**Vous allez :** définir la stratégie de déploiement sur `Recreate` · définir le délai de grâce · activer la segmentation réseau et prouver qu'un client se connecte toujours.
**Durée :** 30 min · **Coût :** aucun · **Prérequis / configuration externe :** le service mesh nécessite Cloud Service Mesh sur le cluster et n'est pas disponible dans les projets gérés par RAD ; les CIDR `prereq_*` s'appliquent uniquement à un cluster intégré.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `configure_service_mesh` | `false` | **Non** | Active l'injection d'Istio service mesh pour l'espace de noms de l'application. Nécessite l'installation de Cloud Service Mesh ou d'Anthos Service Mesh sur le cluster. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de service Kubernetes. Le mode serveur de dépôt (repository-server) de Kopia existe pour accepter les connexions de clients CLI `kopia` distants, ce paramètre prend donc par défaut la valeur « LoadBalancer » pour l'accessibilité externe. N'utilisez « ClusterIP » que si chaque client se connectant à ce dépôt s'exécute déjà dans le même cluster ou le même VPC. « ClusterIP » seul ne rend pas le site interne : définissez également enable_custom_domain sur false, et laissez enable_cdn et enable_cloud_armor désactivés. (par ex., « ClusterIP », « LoadBalancer » ou « NodePort ») |
| `workload_type` | `null` | **Non** | Type de charge de travail Kubernetes. Utilisez « StatefulSet » (recommandé pour Kopia) pour une identité de pod stable et des redémarrages ordonnés, ou « Deployment » pour un fonctionnement sans état avec un stockage adossé à GCS. (par ex., « Deployment » ou « StatefulSet ») |
| `termination_grace_period_seconds` | `60` | Oui | Nombre de secondes pendant lesquelles Kubernetes attend après SIGTERM avant d'interrompre l'exécution de force. À augmenter pour permettre à Kopia d'écrire les données en cours. Plage valide : 0–3600. (par ex., 60) |
| `enable_network_segmentation` | `false` | **Non** | Active les objets Kubernetes NetworkPolicies pour la micro-segmentation. (par ex., false) |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE dans lequel effectuer le déploiement. Laissez vide pour une découverte automatique. (par ex., « gke-cluster-1 ») |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes pour le déploiement. Laissez vide pour une génération automatique à partir de application_name et tenant_id. (par ex., « kopia-prod »). Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site ainsi que ses disques. Pour le déplacer, effectuez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `session_affinity` | `"None"` | Oui | Mode d'affinité de session pour le service Kubernetes. (par ex., « None » ou « ClientIP ») |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes pendant lesquelles Terraform attend que le déploiement Kubernetes se termine. (par ex., 1800) |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Stratégie de choix du cluster GKE cible. (par ex., « primary ») Non affiché dans le formulaire : ce paramètre n'a aucun effet ; la plateforme trouve le cluster par elle-même. |
| `prereq_subnet_cidr_override` | `""` | **Non** | Remplacement pour le CIDR du sous-réseau primaire VPC intégré. |
| `prereq_gke_pod_cidr_override` | `""` | **Non** | Remplacement pour le CIDR de la plage secondaire des pods GKE intégrés. |
| `prereq_gke_service_cidr_override` | `""` | **Non** | Remplacement pour le CIDR de la plage secondaire des services GKE intégrés. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : « RollingUpdate » (zéro interruption, deux pods se chevauchent brièvement) ou « Recreate » (arrêter complètement l'ancien pod avant de démarrer le nouveau). Laisser null pour laisser le système déduire : Recreate pour les applications adossées à NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

**Ce qui s'applique ici.** Kopia n'a pas de partage NFS, le socle déduit donc la stratégie `RollingUpdate` : lors de tout déploiement, un nouveau serveur Kopia démarre sur le dépôt avant que l'ancien ne s'arrête. `deployment_strategy` **est** transmis au socle, bien que le texte de son formulaire indique « Non référencé » ; définissez-le sur `Recreate` pour qu'un seul serveur ne s'exécute jamais en même temps. Conservez `service_type =
"LoadBalancer"` — les clients situés à l'extérieur du cluster en ont besoin — et laissez `workload_type` non défini (Lab 7).

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
deployment_strategy              = "Recreate"   # one Kopia server at a time
termination_grace_period_seconds = 60           # time to finish in-flight client sessions
enable_network_segmentation      = true
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Mise à jour** (non modifiable en toute sécurité : le formulaire avertit). La stratégie du Deployment change, une NetworkPolicy est créée et le pod est remplacé une fois. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}{" "}{.spec.template.spec.terminationGracePeriodSeconds}{"\n"}'   # Recreate 60
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy -n "$NS" | head -60

# Clients still reach Kopia, and Kopia still reaches Cloud Storage
curl -sk -o /dev/null -w "%{http_code}\n" "https://$LB_IP:80/"     # 401
kopia snapshot create ./kopia-lab && kopia snapshot list
```

*Vérifié sur `App_GKE`*, Groupe 6, qui appelle le même code de socle ; non réexécuté sur Kopia. La NetworkPolicy autorise les plages d'adresses du répartiteur de charge (load balancer) et des sondes de santé, le trafic client sur le port du conteneur (un répartiteur de charge L4 préserve l'adresse IP du client), le DNS et HTTPS vers les API Google — ce qui permet à Kopia d'atteindre son bucket de dépôt. Un instantané réussi après la modification constitue la preuve.

#### Pour aller plus loin {#explore-further-4}

- Effectuez une montée de version (Lab 3) avec `Recreate` et observez `kubectl get pods -n "$NS" -w` : l'ancien pod se termine avant que le nouveau ne démarre, et un client connecté à ce moment-là doit se reconnecter.
- `session_affinity = "ClientIP"` ne change rien d'utile avec un seul pod.

#### Points de vigilance {#watch-out-for-4}

- `service_type = "ClusterIP"` supprime l'adresse externe : tous les clients situés hors du cluster perdent l'accès.
- La NetworkPolicy ne filtre **pas** les adresses IP des clients autorisés à se connecter ; le répartiteur de charge L4 est ouvert sur Internet. L'authentification propre de Kopia (l'utilisateur et le mot de passe du dépôt) constitue le verrou.
- `configure_service_mesh = true` dans un projet géré par RAD échoue lors du apply avec l'erreur `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Rétablir {#revert-4}

```hcl
enable_network_segmentation      = false
termination_grace_period_seconds = 60
# keep deployment_strategy = "Recreate" — it is the safer setting for Kopia
```

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** voir ce qu'un disque par pod changerait pour Kopia — et pourquoi le module le déconseille.

**Vous allez :** convertir le Deployment en StatefulSet avec un disque HDD de 10 Gio sur `/var/lib/kopia` · voir un nouveau certificat TLS généré et l'empreinte épinglée (pinned) de chaque client devenir obsolète · prouver que le dépôt lui-même n'est pas touché · revenir en arrière et récupérer l'ancien certificat.
**Durée :** 35 min · **Coût :** un disque standard de 10 Gio tant qu'il existe · **Prérequis / configuration externe :** un client connecté (Tâche 2).

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **Non** | Active une réclamation de volume persistant (Persistent Volume Claim / StatefulSet) au lieu du montage GCS FUSE par défaut. NON recommandé ni nécessaire pour Kopia : ses données de dépôt réelles résident nativement dans Cloud Storage (accédées via le client API GCS propre à Kopia, et non via un système de fichiers monté), et le seul élément monté sur /var/lib/kopia est un petit certificat TLS persistant, qui n'a aucun besoin d'IOPS ou de verrouillage significatif qu'un périphérique de bloc pourrait améliorer. Laissez à false (la valeur par défaut) sauf si vous avez une raison spécifique de préférer un périphérique de bloc. Lorsque défini à true sans workload_type explicite, se résout automatiquement en « StatefulSet ». (par ex., false) |
| `stateful_pvc_size` | `"20Gi"` | Oui | Taille de stockage pour chaque PVC approvisionné par le StatefulSet, pertinent uniquement si stateful_pvc_enabled = true. Seul le certificat TLS persistant y réside — un PVC de taille minimale amplement suffisant. (par ex., « 10Gi ») |
| `stateful_pvc_mount_path` | `"/var/lib/kopia"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur Kopia où le PVC par pod est monté, pertinent uniquement si stateful_pvc_enabled = true. Doit être /var/lib/kopia — le même chemin que celui utilisé par le montage GCS FUSE par défaut pour persister le certificat TLS auto-signé. (par ex., « /var/lib/kopia ») |
| `stateful_pvc_storage_class` | `"rad-hdd-rwo"` | **Non** | StorageClass Kubernetes pour les PVC du StatefulSet, pertinent uniquement si stateful_pvc_enabled = true. Défini par défaut sur « rad-hdd-rwo » (HDD pd-standard) — le certificat TLS persistant est un tout petit fichier qui ne nécessite pas d'IOPS élevées, et le type HDD pioche dans le quota DISKS_TOTAL_GB (beaucoup plus large) au lieu du quota restrictif SSD_TOTAL_GB. (par ex., « rad-hdd-rwo », « standard-rwo », « premium-rwo ») |
| `stateful_headless_service` | `null` | **Non** | Crée un service sans têtes (headless service) pour le StatefulSet afin de permettre des identités réseau stables. (par ex., true) |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre dans lequel les pods sont créés et supprimés. « OrderedReady » est requis pour des redémarrages de Kopia en toute sécurité. (par ex., « OrderedReady » ou « Parallel ») |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet. Utilisez « RollingUpdate » pour des mises à jour sans interruption. (par ex., « RollingUpdate » ou « OnDelete ») |
| `stateful_fs_group` | `3000` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Kopia s'exécute en tant qu'UID 1000 / GID 2000 ; le fsGroup 3000 (valeur par défaut du chart Helm Kopia) garantit que le PVC est accessible en écriture par le groupe. Définissez sur 0 pour laisser fsGroup non défini. (par ex., 3000) |

**Ce qui s'applique ici.** Le dépôt de Kopia se trouve dans Cloud Storage, atteint par le client propre de Kopia, et non via un système de fichiers monté. Le seul élément présent sur `/var/lib/kopia` est le certificat TLS. Avec `stateful_pvc_enabled = true`, le wrapper désactive le montage GCS Fuse `storage` et le disque par pod prend le relais `/var/lib/kopia` ; le disque démarre vide, de sorte que Kopia **génère un nouveau certificat** au prochain démarrage. `workload_type` laissé non défini devient automatiquement `StatefulSet` lorsque le PVC est activé. (Le texte du formulaire `workload_type` qualifie le StatefulSet de « recommandé pour Kopia » ; celui de `stateful_pvc_enabled` indique le contraire. Le code suit le second.)

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
stateful_pvc_enabled       = true
stateful_pvc_size          = "10Gi"        # the 20Gi default is far more than one certificate needs
stateful_pvc_mount_path    = "/var/lib/kopia"
stateful_pvc_storage_class = "rad-hdd-rwo"    # HDD: keeps the SSD quota free
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Mise à jour** (non modifiable en toute sécurité). Le Deployment est **détruit** et un StatefulSet `$SERVICE` est créé avec son propre disque, de sorte que les clients ne peuvent pas se connecter pendant quelques minutes. Environ 10 minutes. Ensuite :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
kubectl get sts,pvc -n "$NS"                                     # sts 1/1; pvc data-$SERVICE-0 Bound 10Gi
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /var/lib/kopia   # a block device, not gcsfuse
kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" | grep -E "TLS certificate|Connected to existing"
# "No persisted TLS certificate found — generating one now" and "Connected to existing repository."

kopia snapshot list          # FAILS: the server now presents a different certificate
```

Recalculez l'empreinte à partir du nouveau certificat, reconnectez-vous et listez les instantanés pris avant la modification :

```bash
FP=$(kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /var/lib/kopia/tls/cert.pem \
  | openssl x509 -noout -fingerprint -sha256 | cut -d= -f2 | tr -d : | tr 'A-F' 'a-f')
kopia repository connect server \
  --url="https://$LB_IP:80" \
  --server-cert-fingerprint="$FP" \
  --password="$REPO_PASSWORD" \
  --override-username=admin --override-hostname=kopia
kopia snapshot list          # the earlier snapshots are still there
```

**Écrire, redémarrer et lire sur le disque :**

```bash
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /var/lib/kopia/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /var/lib/kopia/marker.txt   # lab7-marker
```

*Vérifié sur `App_GKE`*, Groupe 7, qui appelle le même code de socle ; non réexécuté sur Kopia. Le comportement du certificat est lu à partir du script de démarrage et n'a pas été exécuté sur Kopia : le script génère un certificat chaque fois qu'aucun n'est présent sur `/var/lib/kopia/tls/`.

#### Pour aller plus loin {#explore-further-5}

- `stateful_fs_group` (valeur par défaut `3000`) n'a pas d'importance ici : Kopia s'exécute en tant que root.

#### Points de vigilance {#watch-out-for-5}

- **Chaque client doit réépingler l'empreinte** après cette modification, et à nouveau après le retour en arrière.
- Une mise à jour du StatefulSet échoue parfois avec l'erreur *"Missing Resource Identity After Update"* (un bogue du fournisseur). Exécutez à nouveau **Apply** sans modifier les paramètres.
- Les PVC sont conservés lorsque le StatefulSet disparaît ; supprimez-les vous-même (Rétablir).

#### Rétablir {#revert-5}

```hcl
stateful_pvc_enabled = null      # back to a Deployment with the GCS Fuse mount
stateful_pvc_size    = "20Gi"
```

Le StatefulSet est remplacé par un Deployment (`export WL="deploy/$SERVICE"`). Le bucket `storage` contient toujours le certificat **d'origine** sous `tls/`, de sorte que l'empreinte d'origine revient : redéfinissez `FP` à partir du bucket (Tâche 2, étape 3) et reconnectez-vous. Supprimez ensuite le disque : `kubectl delete pvc "data-$SERVICE-0" -n "$NS"`.

---

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** créer le ResourceQuota de l'espace de noms et voir quelles tailles de ce quota ce module vous permet de définir.

**Vous allez :** activer le quota · lire ses limites strictes et l'utilisation en direct · comprendre pourquoi les tailles proviennent du socle.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée un ResourceQuota Kubernetes dans l'espace de noms de l'application. |

**Ce qui s'applique ici.** Seul `enable_resource_quota` est présent sur le formulaire. Les sept champs de taille `quota_*`
sont déclarés par ce module mais ne sont jamais transmis au socle (Annexe), de sorte que le quota
obtient toujours les valeurs par défaut du socle : 4 requêtes de CPU, 4 limites de CPU, 4Gi de requêtes de mémoire, 8Gi de limites de mémoire, 20 pods, 10 Services et 5 PVC.

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_resource_quota = true
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Mise à jour** (non update-safe). Un objet ResourceQuota est créé ; le pod n'est pas touché. Environ 
3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
kubectl get resourcequota -n "$NS"
kubectl describe resourcequota -n "$NS"
```

Attendu : des limites strictes correspondant aux valeurs par défaut du socle ci-dessus, et `Used` montrant le pod Kopia unique
(1 CPU / 1Gi) bien en deçà de celles-ci. *Vérifié sur `App_GKE`*, Groupe 8, qui appelle le même code du socle ; non réexécuté sur Kopia. Les valeurs par défaut laissent de la place pour un second pod lors d'un
`RollingUpdate` et pour les jobs du Lab 11.

#### Points de vigilance {#watch-out-for-6}

- Définir `quota_cpu_requests` et associés ne change rien sur ce module (Annexe).
- Le quota compte chaque pod de l'espace de noms, y compris les Jobs et les CronJobs.

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** comprendre pourquoi un serveur Kopia unique n'a pas de PodDisruptionBudget, et ce qu'une mise à niveau de nœud lui fait subir.

**Vous allez :** confirmer qu'aucun PDB n'existe à un réplica · comprendre pourquoi la solution de fiabilité pour Kopia est un redémarrage rapide, et non un second pod.
**Temps :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `pdb_min_available` | `"1"` | Oui | Nombre minimal de pods disponibles lors des interruptions volontaires. (par ex. '1') |
| `enable_pod_disruption_budget` | `true` | Oui | Crée un PodDisruptionBudget Kubernetes pour limiter l'indisponibilité des pods lors des interruptions volontaires. |

**Ce qui s'applique ici.** `enable_pod_disruption_budget` est défini par défaut à `true`, mais le socle
ignore le PDB lorsque `max_instance_count` vaut 1 — un budget qui maintient un pod sur un bloquerait
chaque drainage de nœud et mise à niveau GKE. Kopia doit rester à un seul pod (Lab 4), il n'y a donc jamais de PDB,
et une mise à niveau de nœud Autopilot redémarre le pod : les clients connectés à ce moment-là se reconnectent et
poursuivent. `enable_topology_spread` et `topology_spread_strict` sont déclarés mais ne sont pas transmis
(Annexe).

#### Étape 1 — Configurer {#step-1--configure-7}

Rien à modifier. Vous pouvez éventuellement définir `pdb_min_available = "1"` explicitement et appliquer : rien n'est
créé.

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour** uniquement si vous avez modifié quelque chose. Aucun changement de ressource.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
kubectl get pdb -n "$NS"                            # No resources found
kubectl get pods -n "$NS" -o wide                   # one pod; note its node
```

*L'omission du PDB à un réplica se déduit du code (`App_GKE/pdb.tf`) — code uniquement.* *Vérifié sur `App_GKE`*, Groupe 9, qui appelle le même code du socle ; non réexécuté sur Kopia.

#### Pour aller plus loin {#explore-further-6}

- Simulez un événement de nœud avec `kubectl delete pod -n "$NS" "$POD"` et chronométrez le temps nécessaire pour que
  `curl -sk -o /dev/null -w "%{http_code}\n" "https://$LB_IP:80/"` renvoie à nouveau 401.

#### Rétablir {#revert-7}

Rien à rétablir.

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** ajuster les sondes TCP de Kopia, comprendre pourquoi un test de disponibilité HTTP ne peut pas fonctionner ici, et ajouter une alerte de métrique.

**Vous allez :** allonger la sonde de vivacité et la lire sur le pod · comprendre pourquoi le test de disponibilité reste désactivé · ajouter une alerte de CPU.
**Temps :** 20 min · **Coût :** faible · **Prérequis / configuration externe :** `support_users` du Lab 2 si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Kubernetes. Utilise / (point de terminaison de vivacité dédié de Kopia). Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Kubernetes. Kopia expose /. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité (uptime check). Surveille la disponibilité du service. Exemple : &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage. Chaque point de terminaison de l'API du serveur Kopia requiert une authentification (confirmé par le code source — il n'y a pas de route de santé/ping sans authentification), il s'agit donc d'une sonde TCP sur le port d'écoute plutôt que d'un chemin HTTP. Exemple : &#123; enabled = true, type = "TCP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité. TCP sur le port d'écoute, pour la même raison que startup_probe — le serveur de Kopia n'a aucun point de terminaison HTTP sans authentification à cibler. Exemple : &#123; enabled = true, type = "TCP", path = "/", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |

**Que sont les sondes.** Chaque point de terminaison du serveur Kopia requiert une authentification, le module
sonde donc le port **TCP** 51515 plutôt qu'un chemin HTTP. `startup_probe` (première vérification après 15 s, toutes les
10 s, 10 échecs autorisés) et `liveness_probe` (après 30 s, toutes les 30 s, 3 échecs) sont les
champs de sonde **en direct** de ce module ; ils pilotent kubelet et, sur le chemin de la Gateway, la vérification de santé
de la Gateway. `startup_probe_config` et `health_check_config` ne sont pas lus pour les sondes.

**Laissez `uptime_check_config` désactivé.** Sur le chemin L4, le test de disponibilité du socle sonde
`http://<reserved-ip>.nip.io:80/` en HTTP simple et attend un code 2xx ; Kopia ne répond qu'en TLS et
renvoie ensuite `401`, de sorte que le test signalerait un serveur sain comme étant hors service indéfiniment (lu depuis le code).

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
liveness_probe = {
  enabled = true, type = "TCP", path = "/"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 20, failure_threshold = 5
}
alert_policies = [{
  name               = "kopia-cpu-limit"
  metric_type        = "kubernetes.io/container/cpu/limit_utilization"   # a GAUGE metric
  comparison         = "COMPARISON_GT"
  threshold_value    = 0.85
  duration_seconds   = 300
  aggregation_period = "60s"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-8}

**Mise à jour**. Le modèle de pod change (un redémarrage) et la règle d'alerte est créée. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# tcpSocket port 51515; liveness periodSeconds 20, failureThreshold 5
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~kopia-cpu-limit" \
  --format="table(displayName,enabled)"
```

*Vérifié sur `App_GKE`*, Groupe 10, qui appelle le même code du socle ; non réexécuté sur Kopia. Les sondes TCP elles-mêmes ont réussi lors de la référence du 12-08-2026.

#### Pour aller plus loin {#explore-further-7}

- Pour une vérification externe de la disponibilité, utilisez un test de disponibilité TCP que vous créez vous-même dans **Monitoring
  → Uptime checks** sur le port 80 de `$LB_IP` ; le module ne peut pas en créer un.

#### Points de vigilance {#watch-out-for-7}

- Ne basculez pas les sondes vers HTTP : il n'y a pas de chemin sans authentification, kubelet redémarrerait donc un
  serveur sain.

#### Rétablir {#revert-8}

```hcl
liveness_probe = {
  enabled = true, type = "TCP", path = "/"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
alert_policies = []
```

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** exécuter des jobs ponctuels dans un ordre contrôlé, ainsi qu'un CronJob planifié qui vérifie que le serveur Kopia répond.

**Ce que vous allez faire :** ajouter deux jobs d'initialisation chaînés · ajouter un CronJob et l'exécuter à la demande.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Kubernetes pour les tâches d'initialisation. Kopia ne nécessite aucune initialisation par défaut ; ne fournissez des jobs que pour des tâches de chargement de données personnalisées ou de migration. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND la fin du job (wait_for_completion), et cette valeur est définie sur false par défaut ici. Par conséquent, un job dépendant est créé dès que l'objet Job de son prédécesseur existe, et non après la réussite de ce job — les deux pods s'exécutent alors simultanément. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les jobs d'init y s'exécutent entièrement avant la création du Service. |
| `cron_jobs` | `[]` | Oui | Liste de CronJobs à déployer aux côtés de Kopia (par exemple, une exécution de maintenance/GC du référentiel Kopia — les clients distants poussent leurs propres instantanés selon leur propre calendrier et n'ont pas besoin d'un job ici). |
| `additional_services` | `[]` | **Non** | Liste de services Kubernetes supplémentaires à déployer aux côtés de Kopia (par exemple, sidecars, services d'assistance). La suppression d'une entrée dotée d'un persistent_volume entraîne la suppression de ce disque et de ses données. |

**Ce qui s'applique ici.** Kopia n'a **pas de job d'init par défaut** : le script de démarrage effectue lui-même le travail de référentiel, d'utilisateur et d'ACL à chaque démarrage. Ainsi, `initialization_jobs` ne s'ajoute à rien et ne peut rien supprimer. Il est préférable d'exécuter la maintenance du référentiel à l'intérieur du pod du serveur (Tâche 3) plutôt que depuis un Job séparé, car un référentiel Kopia s'attend à un seul propriétaire.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
initialization_jobs = [
  {
    name             = "lab-base"
    image            = "alpine:3.19"
    command          = ["sh", "-c"]
    args             = ["echo base start; sleep 30; echo base done"]
    execute_on_apply = true            # Terraform WAITS for it
    needs_db         = false
    needs_secrets    = false
  },
  {
    name            = "lab-dependent"
    image           = "alpine:3.19"
    command         = ["sh", "-c"]
    args            = ["echo dependent start"]
    depends_on_jobs = ["lab-base"]
    needs_db        = false
    needs_secrets   = false
  }
]
cron_jobs = [{
  name     = "server-check"
  schedule = "0 3 * * *"               # daily 03:00 UTC
  image    = "curlimages/curl:8.11.1"
  command  = ["sh", "-c"]
  args     = ["curl -sk -D - -o /dev/null https://<service>:80/ | head -1"]
}]
```

Collez la valeur de `$SERVICE` à la place de `<service>` (le nom du Service dans l'espace de noms).

#### Étape 2 — Appliquer {#step-2--apply-9}

**Update**. Deux Jobs et un CronJob sont créés ; l'apply attend environ 30 s pour `lab-base`. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
kubectl logs -n "$NS" job/"$SERVICE"-lab-base --all-containers
kubectl get cronjob "$SERVICE-server-check" -n "$NS"
kubectl create job lab-check-now --from=cronjob/"$SERVICE"-server-check -n "$NS"
kubectl wait --for=condition=complete job/lab-check-now -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-check-now            # HTTP/1.1 401 Unauthorized
```

*Vérifié sur `App_GKE`*, Groupe 11, qui appelle le même code de socle ; non réexécuté sur Kopia. La ligne `401` provenant de l'intérieur du cluster est lue à partir de la réponse saine de la référence de base ; le CronJob lui-même n'a pas été exécuté sur Kopia.

#### Pour aller plus loin {#explore-further-8}

- Supprimez `execute_on_apply = true` de `lab-base` et modifiez son `args` : les deux Jobs démarrent désormais à la même seconde. `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` fait en sorte que Terraform attende l'achèvement.
- `additional_services` ajoute un Deployment et un Service frères que le pod Kopia peut atteindre via une URL injectée ; Kopia n'en a aucun besoin. *Code uniquement sur Kopia.*

#### Points de vigilance {#watch-out-for-8}

- Supprimez les Jobs manuels que vous créez (`kubectl delete job lab-check-now -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []
cron_jobs           = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** Activer Binary Authorization pour cette application, voir ce que cela fait et ne fait pas, et comprendre la configuration du pipeline Cloud Build déclenché par GitHub et du pipeline de promotion Cloud Deploy.

**Ce que vous allez faire :** activer Binary Authorization et relire le paramètre du cluster ainsi que la politique du projet · constater que la politique par défaut ne bloque rien · parcourir les paramètres de CI/CD et de Cloud Deploy.
**Durée :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un jeton d'accès personnel GitHub (Personal Access Token) (`repo`, `admin:repo_hook`) ou une installation de l'application Cloud Build GitHub. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Activer le déclencheur Cloud Build automatisé pour la CI/CD. (par ex. false) |
| `github_repository_url` | `""` | Oui | URL du dépôt GitHub pour la CI/CD automatisée (par ex. 'https://github.com/username/repo'). |
| `github_token` | `""` | Oui | Jeton d'accès personnel (PAT) GitHub. Requis lorsque enable_cicd_trigger est défini sur true. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration du déclencheur Cloud Build pour le pipeline CI/CD automatisé. Exemple : &#123; branch_pattern = "^main$", included_files = [], ignored_files = [], trigger_name = null, description = "Automated build and deployment trigger", substitutions = &#123; } }. |
| `enable_cloud_deploy` | `false` | **Non** | Activer Google Cloud Deploy pour un pipeline de promotion managé Dev → Staging → Prod. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes du pipeline Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) laisse s'exécuter chaque image. Les images ne sont refusées que lorsque le cluster les vérifie et que la politique du projet exige des attestation (attestations). Les deux sont définis dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` est déclaré par ce module mais n'est jamais transmis (Annexe), de sorte que le mode d'évaluation est celui qu'indique déjà la politique Binary Authorization du projet.

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update** (le formulaire avertit : non update-safe). Attendez-vous à ce que l'attestateur, la note et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

*Vérifié sur `App_GKE`*, Groupe 12, qui appelle le même code de socle ; non réexécuté sur Kopia.

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations **et** que le cluster vérifie les images. Les deux sont définis dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et ils comptent alors pour chaque pod du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un jeton, vous configureriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez un commit, et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par étape ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-9}

- Un pipeline CI/CD se compile à partir du Dockerfile de votre dépôt, remplaçant le wrapper Kopia du module ; le dépôt doit conserver le script de démarrage (`entrypoint.sh`) sous peine de voir le serveur refuser de se configurer.

#### Points de vigilance {#watch-out-for-9}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD est refusé au moment du plan (plan time) — les versions (releases) proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms propres à chaque étape.

#### Rétablir {#revert-10}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objective :** monter le partage NFS, prouver qu'un fichier survit au remplacement d'un pod et comprendre pourquoi Kopia n'en a pas besoin.

**Ce que vous allez faire :** activer NFS · écrire, redémarrer, lire · le désactiver.
**Durée :** 20 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** un serveur NFS Services_GCP.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le pod GKE en tant que volume persistant partagé. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. (par ex., '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (par ex., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une machine virtuelle GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la machine virtuelle GCE NFS intégrée. (par ex., 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**Ce qui s'applique ici.** Kopia ne conserve rien sur un système de fichiers partagé : son référentiel se trouve dans Cloud Storage et son certificat sur le point de montage `storage`. NFS est désactivé par défaut et Redis est forcé à l'arrêt par le wrapper, de sorte que rien ne dépend du serveur NFS. Ce lab démontre uniquement le montage. (`job_active_deadline_seconds`, que le lab de référence définit ici, n'est pas transmis par ce module.)

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs     = true
nfs_mount_path = "/mnt/nfs"
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour** (non sécurisée pour les mises à jour). Le pod est recréé avec le partage monté ; avec NFS activé, la stratégie déduite devient `Recreate`. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /mnt/nfs
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /mnt/nfs/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /mnt/nfs/marker.txt     # lab13-marker
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo REDIS=$REDIS_HOST'   # empty: Redis is off
```

*Vérifié sur `App_GKE`*, Groupe 13, qui appelle le même code de socle ; non réexécuté sur Kopia.

#### Points de vigilance {#watch-out-for-10}

- Ne pointez pas le référentiel d'un client Kopia vers ce partage : le référentiel est le bucket.

#### Rétablir {#revert-11}

```hcl
enable_nfs = false
```

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objective :** comprendre le bucket du référentiel et ajouter un bucket, un chiffrement géré par le client (CMEK) et un point de montage GCS supplémentaire en plus de celui du module.

**Ce que vous allez faire :** lire la structure du bucket `storage` · ajouter un bucket `scratch` · activer le CMEK · ajouter un point de montage supplémentaire et relire les deux points de montage.
**Durée :** 25 min · **Coût :** faible (un bucket, une clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **Non** | Buckets Cloud Storage à créer en plus du bucket de stockage Kopia. |
| `gcs_volumes` | `[]` | **Non** | Montages de volumes GCS FUSE via le pilote CSI. Le bucket de stockage Kopia est ajouté automatiquement ; utilisez ceci pour des volumes supplémentaires. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés KMS CMEK et une clé de chiffrement de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK des images de conteneurs dans Artifact Registry. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneurs récentes à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. (par ex., 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneurs sans tag d'Artifact Registry. (par ex., true) REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée (inline). Dans un déploiement de socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet là-bas — vérifié en direct : définir 7 jours a laissé la politique du référentiel à 30 selon Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneurs peuvent être supprimées. Définissez sur 0 pour désactiver. (par ex., 30) REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée (inline). Dans un déploiement de socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet là-bas — vérifié en direct : définir 7 jours a laissé la politique du référentiel à 30 selon Services_GCP. |

**Ce qui s'applique ici.** `gcs-$SERVICE-storage` est à la fois le référentiel Kopia (sous `repository/`, écrit par le propre client Cloud Storage de Kopia) et le point de montage GCS Fuse à l'emplacement `/var/lib/kopia` qui contient le certificat (`tls/`). Vos entrées `gcs_volumes` sont ajoutées à ce point de montage. Seule une entrée nommée `storage` le remplace, n'utilisez donc pas ce nom : avec un autre chemin, le certificat ne serait plus conservé. *À lire à partir du code.*

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
create_cloud_storage   = true
storage_buckets        = [{ name_suffix = "scratch" }]   # -> gs://gcs-<service>-scratch
manage_storage_kms_iam = true                            # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour** (non sécurisée pour les mises à jour : `storage_buckets` et `manage_storage_kms_iam`). Un bucket et éventuellement une clé KMS sont créés. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
# …-storage, …-backups, …-scratch
gcloud storage buckets describe "gs://gcs-$SERVICE-scratch" --format="yaml(default_kms_key,iamConfiguration.publicAccessPrevention)"
kubectl get pod -n "$NS" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- ls /var/lib/kopia/tls     # cert.pem key.pem
```

*Vérifié sur `App_GKE`*, Groupe 14, qui appelle le même code de socle ; non réexécuté sur Kopia. Kopia ignore le bucket `scratch`.

Ajoutez maintenant un point de montage supplémentaire pour le bucket `scratch` (conservez les paramètres de l'étape 1) et choisissez **Update** :

```hcl
gcs_volumes = [{ name = "scratch", mount_path = "/mnt/scratch" }]
```

Relisez les points de montage :

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].volumeMounts[*]}{.name}{"  "}{.mountPath}{"\n"}{end}'
# storage  /var/lib/kopia   and   scratch  /mnt/scratch
```

*Code uniquement :* la présence des deux points de montage se déduit du code et n'a pas été testée sur Kopia.

#### Pour aller plus loin {#explore-further-10}

- `gcloud storage du -s "gs://$BUCKET/repository/"` montre la quantité de données contenues dans le référentiel ; la déduplication de Kopia maintient la taille des instantanés (snapshots) réduite.

#### Points de vigilance {#watch-out-for-11}

- **Ne supprimez et ne renommez jamais le bucket `storage`**, et ne supprimez jamais manuellement les objets sous `repository/` ou `tls/` : le premier correspond à vos données de sauvegarde, le second à l'identité épinglée de vos clients.
- Les entrées `storage_buckets` sont supprimées avec leur contenu en cas de suppression (`force_destroy` est défini sur true par défaut).
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient en rien un socle Services_GCP, dont le registre partagé possède sa propre politique.

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<service>-scratch
manage_storage_kms_iam = false
```

Les clés KMS ne peuvent pas être supprimées dans GCP ; la clé reste (inutilisée) dans le projet.

---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objective :** confirmer que Kopia n'obtient jamais Redis, quel que soit le contenu du formulaire.

**Ce que vous allez faire :** lire l'environnement du pod à la recherche des variables `REDIS_*`.
**Durée :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `redis_auth` | `""` | Oui | Mot de passe d'authentification Redis. Non applicable à Kopia. Transmis au module socle pour des raisons de compatibilité. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

**Ce qui s'applique ici.** Le wrapper transmet `enable_redis = false` au socle de manière inconditionnelle, et `redis_host` / `redis_port` ne sont pas transmis du tout. Kopia n'a aucune utilité pour Redis. `redis_auth` est transmis mais n'a aucun effet lorsque Redis est désactivé.

#### Étape 1 — Configurer {#step-1--configure-13}

Rien à modifier.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv | grep -c "^REDIS_"'     # 0
```

*Lu à partir du wrapper (`main.tf` définit `enable_redis = false`) ; code uniquement sur Kopia.*

#### Rétablir {#revert-13}

Rien à annuler.

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** confirmer l'absence de base de données et voir quels champs de base de données n'ont aucun effet sur Kopia.

**Vous allez :** confirmer qu'il n'y a pas de base de données Cloud SQL, d'utilisateur, de proxy ou de job de base de données · comprendre pourquoi les protections relatives à la base de données de ce module ne s'activent pas.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_password_length` | `32` | **No** | Longueur du mot de passe de base de données généré aléatoirement. Non référencé — Kopia n'a pas de base de données SQL. Transmis au module socle pour assurer la compatibilité. (ex. : 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS d'exécution interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données conserve l'ancienne, et l'ancienne version est détruite, de sorte qu'aucun retour arrière n'est possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même chemin que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez cette valeur une seule fois, lors du premier déploiement. |
| `enable_mysql_plugins` | `false` | Yes | Activer les plugins MySQL. Non référencé — Kopia n'a pas de base de données SQL. (ex. : false) |
| `mysql_plugins` | `[]` | Yes | Liste des plugins MySQL à installer. Non référencé — Kopia n'a pas de base de données SQL. |
| `enable_auto_password_rotation` | `false` | Yes | Activer la rotation automatisée du mot de passe de la base de données. Sans objet — Kopia n'a pas de base de données SQL. |
| `rotation_propagation_delay_sec` | `90` | Yes | Secondes à attendre après un événement de rotation du mot de passe de la base de données. Sans objet — Kopia n'a pas de base de données SQL. |
| `db_password_env_var_name` | `""` | Yes | Variable d'environnement supplémentaire pour exposer le mot de passe de la base de données. Sans objet — Kopia n'a pas de base de données SQL. |
| `db_name` | `"kopiadb"` | Yes | Non référencé — Kopia n'a pas de base de données SQL. Transmis au module socle pour assurer la compatibilité. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"kopiauser"` | Yes | Non référencé — Kopia n'a pas de base de données SQL. Transmis au module socle pour assurer la compatibilité. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_host_env_var_name` | `""` | Yes | Nom d'environnement supplémentaire transportant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Yes | Nom d'environnement supplémentaire transportant le nom de la base de données. |
| `db_port_env_var_name` | `""` | Yes | Nom d'environnement supplémentaire transportant le port de la base de données. |
| `db_user_env_var_name` | `""` | Yes | Nom d'environnement supplémentaire transportant l'utilisateur de la base de données. |

**Ce qui s'applique ici.** La configuration de Kopia définit `database_type = "NONE"`, de sorte que le socle
ne crée aucune base de données, aucun utilisateur, aucun secret de mot de passe de base de données, aucun sidecar proxy et aucun job de base de données.
`db_name`, `db_user`, `database_password_length` et les champs de plugins MySQL n'ont aucune cible
sur laquelle agir ; les alias `db_*_env_var_name` ne feraient que copier les valeurs de substitution `DB_*` que le socle
continue d'injecter. **Les protections du socle « nécessite une base de données » ne s'activent pas ici :** elles testent la
propre entrée `database_type` du socle, que ce wrapper ne transmet pas (elle reste donc à la
valeur par défaut du socle `POSTGRES`), tandis que le moteur réel provient de la configuration de Kopia. Laissez
`enable_auto_password_rotation` et `enable_cloudsql_volume` désactivés plutôt que de compter sur une
erreur de plan.

#### Étape 1 — Configurer {#step-1--configure-14}

Rien à modifier.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
kubectl get pod -n "$NS" -o jsonpath='{.items[0].spec.containers[*].name}{"\n"}'   # no cloud-sql-proxy
kubectl get jobs,cronjobs -n "$NS"                                               # no db-* jobs
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv | grep -E "^DB_" | cut -d= -f1'
```

*Vérifié sur Homepage_GKE (exécuté de manière représentative le 2026-11-18), la référence pour un module GKE sans base de données ; non réexécuté sur Kopia.* Là aussi, le socle a tout de même injecté les valeurs de substitution `DB_NAME`, `DB_USER`,
`DB_PORT=0` et `DB_HOST`/`DB_IP` vides ; Kopia les ignore. Le fait que les protections ne s'activent pas se déduit
du code (`App_GKE/validation.tf` teste `var.database_type`) — code uniquement.

#### Points de vigilance {#watch-out-for-12}

- **Ne modifiez pas `database_type`** : le champ n'est pas transmis et Kopia n'a aucune utilité de SQL.

#### Rétablir {#revert-14}

Rien à annuler.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** voir comment le socle sauvegarde un site sans base de données (ici : une copie du bucket de dépôt) et conserver également une copie du dépôt en dehors du déploiement.

**Vous allez :** confirmer le CronJob `files-export` · constater que le paramètre de rétention n'a rien à supprimer ici · copier le dépôt vers un deuxième bucket.
**Durée :** 15 min · **Coût :** une deuxième copie du dépôt · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Planification Cron pour les sauvegardes automatisées (ex. : '0 2 * * *' pour tous les jours à 2h du matin). Laisser vide pour désactiver. |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket de sauvegarde GCS. (ex. : 7) |
| `enable_backup_import` | `false` | **No** | Activer l'importation automatique d'une sauvegarde lors du déploiement. (ex. : false) |
| `backup_source` | `"gcs"` | Yes | Laisser à `gcs` : sur GKE, l'importation lit uniquement le bucket de sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_format` | `"tar"` | Yes | Format du fichier de sauvegarde. (ex. : 'tar') |
| `backup_uri` | `""` | **No** | Inutilisé. L'importation lit `backup_file`, un nom de fichier situé dans le bucket de sauvegardes. |

**Ce qui s'applique ici.** En l'absence de base de données, le socle ne crée aucun CronJob `db-export`. Un site
qui en est dépourvu obtient à la place le CronJob `$SERVICE-files-export`, sur `backup_schedule`. Kopia n'a pas
de disque propre ni de disque partagé, seulement son bucket `storage`, de sorte que le job ne crée aucune archive : il
copie le bucket dans `files/storage/` de `gcs-$SERVICE-backups`, une copie unique que chaque exécution
met à jour et dans laquelle rien n'est jamais supprimé. `backup_retention_days` n'a rien à supprimer
ici : le job supprime les anciennes archives et ce site n'en a aucune ; la copie dans `files/` n'est jamais élaguée.
Il ne s'agit pas d'une règle de cycle de vie de bucket. `enable_backup_import = true` copie `files/storage/` dans
le bucket `storage` d'un **nouveau** site dont le bucket est encore vide (déployez-le avec
`deploy_application = false`, copiez le dossier `files/` dans son bucket de sauvegardes, puis définissez
`deploy_application = true` et `enable_backup_import = true`) ; `backup_file` ne nomme aucune archive
ici mais ne doit pas être vide. `backup_uri` n'est pas transmis. **Les sauvegardes de Kopia sont les instantanés (snapshots)
dans le bucket `storage`**, et la copie se trouve dans le même déploiement : protégez le bucket en dehors de celui-ci.
*Lu dans le code du socle (`App_GKE/files_backup.tf`) ; non exécuté sur Kopia.*

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
backup_retention_days = 21          # how long the backup job keeps archives (this site has none)
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Seul le paramètre de rétention du job de sauvegarde change. Environ 2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

```bash
kubectl get cronjobs -n "$NS"                                                        # …-files-export, no …-db-export
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

*Lu dans le code du socle ; non exécuté sur Kopia.*

**Protection du dépôt.** Copiez-le vers un bucket dont vous êtes propriétaire, en dehors du déploiement, afin que la suppression du
déploiement ne puisse pas l'emporter avec lui :

```bash
gcloud storage buckets create "gs://<your-copy-bucket>" --project="$PROJECT" --location="$REGION" --uniform-bucket-level-access
gcloud storage rsync -r "gs://$BUCKET/repository" "gs://<your-copy-bucket>/repository"
```

La copie est chiffrée par Kopia, elle n'est donc lisible qu'avec `REPO_PASSWORD`. Exécutez le
contrôle de cohérence propre à Kopia depuis votre client avant de vous y fier : `kopia snapshot verify`. *Code uniquement.*

#### Points de vigilance {#watch-out-for-13}

- Le bucket `storage` — vos sauvegardes — est **supprimé avec le déploiement** (Tâche 6), tout comme
  le bucket de sauvegardes et sa copie. Conservez une copie en dehors de celui-ci, et gardez `REPO_PASSWORD` en lieu
  sûr en dehors de Secret Manager.

#### Rétablir {#revert-15}

```hcl
backup_retention_days = 7
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** constater que les scripts SQL personnalisés n'ont pas de base de données sur laquelle s'exécuter avec Kopia.

**Ce que vous allez faire :** lire pourquoi cette fonctionnalité ne fait rien ici.
**Durée :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'il fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Activer l'exécution de scripts SQL personnalisés depuis GCS lors de l'initialisation. Ne s'applique pas à Kopia (pas de base de données SQL). (ex. : false) |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL personnalisés. Ne s'applique pas à Kopia. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL. Ne s'applique pas à Kopia. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécuter les scripts SQL personnalisés en tant qu'utilisateur root de la base de données. Ne s'applique pas à Kopia. (ex. : false) |

Les scripts SQL personnalisés s'exécutent sur la base de données Cloud SQL de l'application, or Kopia n'en a pas. La vérification de planification (plan-time guard) du socle qui refuserait cette configuration teste un élément `database_type` que ce wrapper ne transmet pas (Lab 16) ; ne comptez donc pas dessus, et en l'absence de base de données, le job des scripts n'est pas créé. Laissez `enable_custom_sql_scripts = false`. *Lecture du code uniquement ; pas d'exécution.*

#### Retour arrière {#revert-16}

Rien à annuler.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** attribuer une adresse stable à l'équilibreur de charge L4 de Kopia et comprendre pourquoi la Gateway ne peut pas prendre en charge Kopia.

**Ce que vous allez faire :** confirmer l'IP régionale réservée · la renommer et observer le changement d'adresse · lire l'effet de `enable_custom_domain = true` sur un client Kopia.
**Durée :** 25 min · **Coût :** une IP statique régionale · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'il fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Tags réseau appliqués aux nœuds GKE. Le tag 'nfsserver' est requis lorsque enable_nfs est true. (ex. : ['allow-ingress', 'nfsserver']) Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les tags de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Activer la configuration de domaine personnalisé via Kubernetes Gateway API avec des certificats SSL. (ex. : false) |
| `application_domains` | `[]` | **Non** | Liste de domaines personnalisés pour l'application (ex. : ['kopia.example.com']). |
| `reserve_static_ip` | `true` | Oui | Réserver une IP externe statique. Recommandé pour la production. |
| `static_ip_name` | `""` | **Non** | Nom de l'IP statique réservée. Laissez vide pour une génération automatique. |
| `gateway_backend_stage` | `"dev"` | Oui | Étape Cloud Deploy dont le Service est ciblé par la passerelle HTTPRoute du Gateway. Uniquement pertinent lorsque enable_cloud_deploy est true. (ex. : 'dev') |

**Deux voies de sortie du cluster, une seule fonctionne pour Kopia.**

- `enable_custom_domain = false` (configurée par la Tâche 1) : le Service est un **L4 LoadBalancer**. Il transmet le flux TCP au pod sans y toucher, de sorte que la session TLS du client — et le gRPC qu'elle transporte — se termine au niveau de Kopia, ce qui est requis par Kopia. Avec `reserve_static_ip = true`, l'adresse est une IP régionale réservée qui survit aux modifications de pods et de Services.
- `enable_custom_domain = true` (valeur par défaut du module), de même que `enable_cdn` ou `enable_cloud_armor` : le socle crée une **Gateway** (un équilibreur de charge HTTPS global doté d'un certificat géré par Google `nip.io`) et transforme le Service en `ClusterIP`. Le Gateway termine lui-même le trafic TLS et envoie du HTTP/1.1 en clair au pod, alors que le port de Kopia n'accepte que le TLS. D'après le code, chaque requête client passant par la Gateway échoue et il n'existe aucune autre adresse externe. C'est le même problème de contour qui a exclu une variante Cloud Run.

`application_domains` et `static_ip_name` (pour la Gateway) ainsi que `gateway_backend_stage` (Cloud Deploy) font partie du cheminement Gateway. `network_tags` ne change rien sur Autopilot.

#### Étape 1 — Configurer {#step-1--configure-16}

```hcl
enable_custom_domain = false        # keep the L4 path
reserve_static_ip    = true         # the default: a reserved regional address
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mettez à jour** uniquement si l'une des valeurs diffère. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-16}

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.spec.type}{" "}{.status.loadBalancer.ingress[0].ip}{"\n"}'
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,address,addressType,status)"        # a regional EXTERNAL address, IN_USE
curl -sk -o /dev/null -w "%{http_code}\n" "https://$LB_IP:80/"     # 401
```

*Vérifié sur `App_GKE`*, Groupe 19, qui fait appel au même code du socle ; non réexécuté sur Kopia. Le chemin L4 avec le TLS propre à Kopia est celui enregistré dans la référence du 12-08-2026.

#### Pour aller plus loin {#explore-further-11}

- **La Gateway, en lecture seule.** Si vous activez `enable_custom_domain = true` sur un déploiement sans clients, le Service devient `ClusterIP`, `LB_IP` cesse de répondre, et un client ciblant l'adresse `https://<a-b-c-d>.nip.io` de la Gateway ne peut pas établir de session. L'enregistrement du 12-08-2026 indique le Groupe 19 comme PASS, mais ne consigne aucune session client transitant par la Gateway. *Code uniquement.* Réactivez `false` ensuite ; l'adresse régionale est à nouveau réservée (nouvelle IP), mettez donc à jour l'URL de vos clients.

#### Points de vigilance {#watch-out-for-14}

- `reserve_static_ip = false` fournit une adresse éphémère qui peut changer lors de la recréation du Service ; les clients auraient alors besoin d'une nouvelle URL. L'empreinte du certificat ne change pas avec l'adresse.

#### Retour arrière {#revert-17}

```hcl
enable_custom_domain = false
reserve_static_ip    = true
```

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** comprendre pourquoi IAP ne peut pas se placer en amont de Kopia, et observer le mécanisme de vérification du plan qui se déclenche en l'absence d'identifiants.

**Ce que vous allez faire :** soumettre `enable_iap = true` sans identifiants OAuth et lire le refus.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (lecture seule).

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'il fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Activer Identity-Aware Proxy (IAP) pour l'authentification via Kubernetes Gateway. Nécessite que enable_custom_domain ou enable_cdn soit à true. (ex. : false) |
| `iap_authorized_users` | `[]` | Oui | Liste des e-mails d'utilisateurs autorisés à accéder via IAP (ex. : ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Oui | Liste des groupes Google autorisés à accéder via IAP (ex. : ['group:engineering@example.com']). |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth pour IAP. Requis lorsque enable_iap est true. |
| `iap_oauth_client_secret` | `""` | Oui | Secret client OAuth pour IAP. Requis lorsque enable_iap est true. |

**Ce qui s'applique ici.** IAP ne fonctionne que sur le cheminement Gateway (Lab 19), que les clients de Kopia ne peuvent pas utiliser, et un client CLI `kopia` ne peut pas effectuer de connexion Google. Le contrôle d'accès propre à Kopia — un utilisateur de dépôt par client doté de son propre mot de passe, ainsi que la liste de contrôle d'accès (ACL) activée au démarrage — constitue la couche d'authentification pour cette application. `iap_support_email` est déclaré mais n'est pas transmis.

#### Étape 1 — Configurer {#step-1--configure-17}

Soumettez et lisez l'erreur de planification :

```hcl
enable_iap = true          # no client ID or secret
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mettez à jour**. La planification échoue avec le message : *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* (contrôle de validation `validation.tf` propre à ce module). Rien ne change.

#### Étape 3 — Vérifier {#step-3--verify-17}

La dernière opération du déploiement affiche l'échec de la planification, et Kopia répond toujours à `curl -sk -o /dev/null -w "%{http_code}\n" "https://$LB_IP:80/"` par un code 401. *Lecture du code ; l'enregistrement du 12-08-2026 indique le Groupe 19 [sic, Groupe 20] comme PASS sans plus de détails.*

#### Retour arrière {#revert-18}

```hcl
enable_iap = false
```

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** comprendre pourquoi Cloud Armor et le CDN ne peuvent pas protéger Kopia, et découvrir ce qui assure sa protection à la place.

**Ce que vous allez faire :** lire l'impact de ces paramètres sur le trafic Kopia.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (lecture seule).

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'il fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Associe une règle de sécurité Cloud Armor au backend GKE Ingress. Nécessite que enable_custom_domain soit à true ou que service_type soit défini sur 'LoadBalancer'. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR administrateur autorisées pour l'accès privilégié. (ex. : ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe systématiquement sa propre règle `<SERVICE>-waf-policy` ; lorsqu'il est désactivé, aucune règle n'est associée. |
| `enable_cdn` | `false` | Oui | Activer Cloud CDN via GCPBackendPolicy. (ex. : false) |

**Ce qui s'applique ici.** Cloud Armor s'associe au backend de la Gateway, et `enable_cloud_armor =
true` (ou `enable_cdn = true`) active la Gateway, ce qui fait sortir Kopia de son cheminement L4 fonctionnel (Lab 19). Ses règles WAF inspectent les requêtes HTTP, or le trafic de Kopia est chiffré en TLS que seul le pod peut déchiffrer. Le CDN ne mettrait rien d'utile en cache. `admin_ip_ranges` alimente uniquement la politique Armor ; `cloud_armor_policy_name` n'est pas appliqué. Laissez ces quatre paramètres sur leurs valeurs par défaut.

Ce qui protège Kopia à la place : l'utilisateur de dépôt et le mot de passe par client (Tâche 3), l'ACL activée au démarrage, le chiffrement de tous les éléments du bucket avec `REPO_PASSWORD`, ainsi que la NetworkPolicy du Lab 6 pour le trafic à l'intérieur du cluster.

#### Étape 3 — Vérifier {#step-3--verify-18}

```bash
kubectl get gcpbackendpolicy,gateway -n "$NS"      # none on the L4 path
```

*Lecture du code ; l'enregistrement du 12-08-2026 indique le Groupe 21 comme PASS sans plus de détails.* Concernant Cloud Armor lui-même : *Vérifié sur `Odoo_GKE`*, Groupe 21, qui fait appel au même code du socle ; non réexécuté sur Kopia.

#### Retour arrière {#revert-19}

Rien à annuler.

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer les journaux d'audit Cloud détaillés pour le projet, et comprendre comment le module crée — ou refuse honnêtement de créer — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Durée :** 15 min · **Coût :** volume Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien en externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Activer l'application du périmètre VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si défini sur vrai (true), les violations VPC-SC sont consignées mais non bloquées. |
| `organization_id` | `""` | Oui | ID de l'organisation GCP pour la stratégie Access Context Manager de VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Activer les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge. |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_audit_logging = true
# Only in a bring-your-own project inside an organisation:
# enable_vpc_sc    = true
# vpc_sc_dry_run   = true
# admin_ip_ranges  = ["<your-ip>/32"]     # Group 21 field; required for VPC-SC
# organization_id  = "<your-org-id>"      # if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Update** (avertissement sur `enable_audit_logging`). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-19}

*Vérifié sur `App_GKE`*, Groupe 22, qui appelle le même code Socle ; non réexécuté sur Kopia.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"   # the restart reads the Kopia secrets again
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le log de l'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-12}

- Dans **IAM & Admin → Audit Logs**, consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de logs de violation avant même de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-15}

- Les configurations d'audit sont **globales au projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les logs du mode simulation (dry-run) peut interrompre simultanément les récupérations d'images, le proxy Cloud SQL et les lectures Secret Manager.

#### Rétablir {#revert-20}

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail :**

   ```bash
   kubectl get deploy,sts,pods,hpa,svc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers
   ```

2. **Donner à chaque source de sauvegarde son propre utilisateur de référentiel.** Les clients ne doivent pas partager `admin@kopia`.
   Ajoutez un utilisateur depuis l'intérieur du pod du serveur (le pod est connecté au référentiel) :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- \
     kopia server users add "backup-host-1@kopia" --user-password="<a-strong-password-you-choose>"
   kubectl exec -n "$NS" "$WL" -c "$APP" -- kopia server users list
   ```

   Le nouveau client se connecte avec ce mot de passe et `--override-username=backup-host-1
   --override-hostname=kopia`. L'ACL par défaut de Kopia donne à chaque `user@host` accès aux instantanés de son propre
   nom d'hôte. Un serveur en cours d'exécution prend en compte les nouveaux utilisateurs après un délai de rafraîchissement ; un redémarrage de pod
   les applique immédiatement. *Code uniquement.*

3. **La maintenance du référentiel** s'exécute depuis l'intérieur du pod du serveur, qui possède le référentiel :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- kopia maintenance info
   kubectl exec -n "$NS" "$WL" -c "$APP" -- kopia maintenance run
   ```

4. **Mettre à niveau Kopia** avec `application_version` (Lab 3). Les étapes de démarrage s'exécutent à nouveau ; le
   référentiel et le certificat ne sont pas modifiés, de sorte que les clients conservent leur empreinte. Utilisez
   `deployment_strategy = "Recreate"` (Lab 6) pour que deux serveurs ne se chevauchent jamais.

5. **Redémarrer** pour prendre en compte une modification de `ADMIN_PASSWORD` ou une image redéployée :
   `kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — les lignes `[cloud-entrypoint]` du script de démarrage, puis le propre journal du serveur Kopia :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=100
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (Logs Explorer) : `resource.type="k8s_container" AND resource.labels.namespace_name="<your-namespace>"`.

2. **Surveillance (Monitoring)** — avec `support_users` configuré (Lab 2), le tableau de bord GKE ainsi que les alertes
   de processeur et de mémoire apparaissent. Les transferts d'instantanés sont limités par le processeur (CPU-bound) ; les redémarrages s'affichent dans **Kubernetes Engine →
   Workloads**. N'activez pas le test de disponibilité HTTP (Lab 10).

3. **Taille du référentiel** — `gcloud storage du -s "gs://$BUCKET/repository/"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

- **Pod not Ready / CrashLoopBackOff.** `kubectl describe pod -n "$NS" <pod>` et
  `kubectl logs -n "$NS" <pod> -c "$APP" --previous`. Le script de démarrage se termine si
  `ADMIN_PASSWORD`, `REPO_PASSWORD` ou `KOPIA_GCS_BUCKET` est vide, et si la création du référentiel,
  de l'utilisateur ou de l'ACL échoue ; le journal indique le nom de l'étape. Un échec de création de référentiel signifie généralement que
  le compte de service de la charge de travail ne peut pas écrire dans le bucket.
- **`PermissionDenied: access denied` depuis un client.** Vous vous êtes connecté avec `ADMIN_PASSWORD`, ou en tant
  qu'utilisateur/hôte que le serveur ne connaît pas. Déconnectez-vous (`kopia repository disconnect`) et reconnectez-vous avec
  `REPO_PASSWORD` et `--override-username=admin --override-hostname=kopia` (Task 2).
- **La connexion du client est refusée ou expire (timeout).** Utilisez `https://<LB_IP>:80` — port 80, HTTPS. Vérifiez que le
  Service est un `LoadBalancer` (`kubectl get svc -n "$NS"`) ; s'il s'agit d'un `ClusterIP`, la passerelle (Gateway) est activée
  (Lab 19).
- **Non-concordance de l'empreinte du certificat.** Le certificat a changé : les objets `tls/` ont été supprimés,
  le PVC a été activé ou désactivé (Lab 7), ou vous pointez vers un autre déploiement. Recalculez `FP`
  et réépinglez (re-pin) chaque client.
- **Deux serveurs simultanés lors d'une mise à jour.** La stratégie par défaut est `RollingUpdate` ; définissez
  `deployment_strategy = "Recreate"` (Lab 6).
- **Un paramètre "appliqué" mais rien n'a changé.** Les tailles `quota_*` (Lab 8), ainsi que les champs de la
  liste des éléments non transmis de l'annexe.
- **Échec du build de l'image.** **Cloud Build → History** ; la charge de travail conserve son image précédente.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

**La suppression du déploiement supprime le bucket `storage` — votre référentiel et chaque instantané qu'il
contient.** Copiez d'abord le référentiel (Lab 17) si vous en avez besoin, et conservez `REPO_PASSWORD`.

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la **corbeille** (**Delete**). La suppression
exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un
déploiement est bloqué et que la plateforme RAD ne peut plus le gérer, utilisez plutôt **Purge** (depuis la
même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les
ressources cloud. La suppression retire la charge de travail et l'espace de noms (namespace) Kubernetes, les deux secrets Kopia, les buckets, l'IP statique et les objets de surveillance. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le registre, le serveur NFS) ne sont pas supprimées.

**Ce que les labs de fonctionnalités laissent derrière eux — supprimez-les vous-même :**

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 5 | Secret `lab-kopia-key` | `gcloud secrets delete lab-kopia-key --project="$PROJECT"` |
| Lab 7 | Le PVC `data-$SERVICE-0` si vous ne l'avez pas supprimé | `kubectl delete pvc "data-$SERVICE-0" -n "$NS"`, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Job manuel `lab-check-now` | Supprimé avec l'espace de noms |
| Lab 14 | Trousse de clés (keyring) KMS et `storage-key` | Ne peut pas être supprimé ; les clés inutilisées coûtent peu |
| Lab 17 | Votre bucket de copie de référentiel | Conservez-le, ou `gcloud storage rm -r "gs://<your-copy-bucket>"` |
| Votre station de travail | La connexion au référentiel du client | `kopia repository disconnect` |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

---


## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit.

**Déclarées mais non transmises par ce wrapper.** `main.tf` ne transmet jamais ces valeurs ; par conséquent, dans ce module,
elles n'aucun effet, peu importe ce que contient la ligne : `application_description` (utilisez `description`),
`container_image_source`, `container_image`, `container_port` (Kopia est figé sur 51515),
`container_resources` (utilisez `cpu_limit` / `memory_limit`), `container_protocol`,
`container_build_config`, `cloudsql_volume_mount_path`, `iap_support_email`, `network_name`,
`enable_multi_cluster_service`, les sept tailles `quota_*`, `database_type`, `sql_instance_name`,
`sql_instance_base_name`, `prereq_gke_subnet_cidr`, `prereq_gke_master_cidr_override`,
`application_database_name`, `application_database_user`, `enable_postgres_extensions`,
`postgres_extensions`, `enable_topology_spread`, `topology_spread_strict`,
`binauthz_evaluation_mode`, `explicit_secret_values`, `scripts_dir`, `backup_uri`, `enable_redis`,
`redis_host`, `redis_port`, `job_execution_wait_timeout`, `extra_service_ports` et
`job_active_deadline_seconds`. Inversement, `backup_file` **est** transmise bien que sa ligne indique qu'elle
ne l'est pas (elle est lue uniquement par un import de base de données).

| Variable | Valeur par défaut | Mise à jour sécurisée | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | La description du module. (par ex., « Kopia GKE: Deploy a Kopia backup repository server on GKE Autopilot. ») |
| `module_documentation` | voir `variables.tf` | **Non** | L'URL de la documentation du module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Spécifiez les noms des modules dont dépend ce module, dans l'ordre où ils doivent être déployés. (par ex., ["Services_GCP"]) |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'auto-approvisionnement ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, jamais quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Spécifiez les services du module. |
| `credit_cost` | `75` | **Non** | Spécifiez le coût du module. (par ex., 50) |
| `require_credit_purchases` | `false` | **Non** | Définissez sur true pour exiger l'achat de crédits afin de déployer ce module. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Définissez sur true pour permettre au module d'être disponible pour tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. Lorsqu'il est défini sur true, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur false pour autoriser un déploiement autonome avec des ressources préalables intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Entrez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Entrez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les requêtes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Le compte de service utilisé par terraform pour créer des ressources dans le projet de destination. (par ex., "rad-module-creator@PROJECT_ID.iam.gserviceaccount.com") |
| `impersonation_service_account` | `""` | Oui | Adresse e-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (par ex., 'deployer@my-project.iam.gserviceaccount.com') |
| `application_description` | `"Kopia on GKE Autopilot"` | Oui | Brève description de l'objectif de l'application. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_image_source` | `"custom"` | Oui | Détermine la manière dont l'image de conteneur est sourcée. Utilisez 'prebuilt' pour déployer directement un URI d'image existant, ou 'custom' pour compiler l'image à partir des sources. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_image` | `""` | Oui | URI de l'image. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_port` | `51515` | Oui | Port TCP sur lequel écoute le conteneur Kopia. Pour Kopia, il s'agit toujours de 51515 (le port serveur natif de Kopia, défini via Kopia_Common) ; cette variable n'est pas transmise à App_GKE et n'a aucun effet. |
| `container_resources` | voir `variables.tf` | Oui | Limites de CPU/mémoire pour le conteneur Kopia. Lorsqu'elles sont définies, elles remplacent cpu_limit et memory_limit. Exemple : &#123; cpu_limit = "1000m", memory_limit = "1Gi" }. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_build_config` | voir `variables.tf` | Oui | Configuration de build. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin de montage du socket Cloud SQL Auth Proxy. Non référencé — Kopia n'a pas de base de données Cloud SQL. |
| `iap_support_email` | `""` | Oui | Adresse e-mail de support pour l'écran de consentement OAuth IAP. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `network_name` | `""` | Oui | Nom du réseau VPC à utiliser. Laissez vide pour une auto-découverte. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_multi_cluster_service` | `false` | Oui | Active Multi-Cluster Services (MCS) pour l'application. Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_cpu_requests` | `""` | Oui | Quota total de requêtes de CPU pour l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_cpu_limits` | `""` | Oui | Quota total de limites de CPU pour l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_memory_requests` | `""` | Oui | Quota total de requêtes de mémoire pour l'espace de noms (par ex., '4Gi'). Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_memory_limits` | `""` | Oui | Quota total de limites de mémoire pour l'espace de noms (par ex., '8Gi'). Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_max_pods` | `""` | Oui | Nombre maximal de pods dans l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_max_services` | `""` | Oui | Nombre maximal de Services dans l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_max_pvcs` | `""` | Oui | Nombre maximal de PVC dans l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet. |
| `database_type` | `"NONE"` | **Non** | Moteur de base de données Cloud SQL. Non référencé — Kopia n'a pas de base de données SQL ; database_type est figé sur NONE par Kopia_Common. |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante. Non référencé — Kopia n'a pas de base de données SQL. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour l'instance Cloud SQL intégrée (inline). Non référencé — Kopia n'a pas de base de données SQL. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | Plage CIDR pour le sous-réseau GKE intégré (inline). Non référencé — la définition de cette variable n'a aucun effect sur le déploiement dans ce module d'application. |
| `application_database_name` | `"kopiadb"` | Oui | Nom de base de données pour Cloud SQL. Non référencé — Kopia n'a pas de base de données SQL. REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles dérivent le vrai nom de base de données à partir du NOM DU SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour la compatibilité et INERTE : le modifier ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"kopiauser"` | Oui | Utilisateur de base de données pour Cloud SQL. Non référencé — Kopia n'a pas de base de données SQL. REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles dérivent le véritable utilisateur à partir du NOM DU SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour la compatibilité et INERTE : le modifier ne crée aucun utilisateur et ne renomme rien. |
| `enable_postgres_extensions` | `false` | Oui | Activer les extensions PostgreSQL. Non référencé — Kopia n'a pas de base de données SQL. |
| `postgres_extensions` | `[]` | Oui | Extensions PostgreSQL à installer. Non référencé — Kopia n'a pas de base de données SQL. |
| `enable_topology_spread` | `false` | Oui | Ajoute des TopologySpreadConstraints Kubernetes. Non référencé — la définition de cette variable n'a aucun effet. |
| `topology_spread_strict` | `false` | Oui | Contrôle le comportement whenUnsatisfiable de la contrainte de répartition topologique (topology spread constraint). Non référencé — la définition de cette variable n'a aucun effet. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application de Binary Authorization. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `backup_file` | `"backup.tar"` | Oui | Nom du fichier à importer, dans le bucket de sauvegardes. Lu uniquement lorsque `enable_backup_import = true`. |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les Secrets Kubernetes, en contournant les lectures de source de données Secret Manager. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `scripts_dir` | `""` | Oui | Chemin vers le répertoire des scripts d'initialisation. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_redis` | `false` | Oui | Injecte `REDIS_HOST`, `REDIS_PORT` et (sans mot de passe) `REDIS_URL`. Nécessite un hôte : `redis_host`, ou NFS (vérification au moment du plan). Définissez `false` pour les applications qui n'utilisent pas Redis. |
| `redis_host` | `""` | Oui | Hôte Redis ; vide = l'IP du serveur NFS (Redis est hébergé conjointement sur la VM NFS de Services_GCP). |
| `redis_port` | `"6379"` | Oui | Port ; validé en tant que nombre au moment du plan. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend que le job de configuration de la base de données (db-create) se termine avant de s'interrompre, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de se suspendre jusqu'à l'expiration du délai global du build. Définissez-le au moins sur le temps d'exécution propre du job plus une marge. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le Service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reprend la variable App_GKE pour satisfaire aux vérifications de convention ; déclarée mais NON transmise par ce module, sa définition n'a donc aucun effet ici. Par défaut, une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré (inline). Intégré uniquement. |
| `job_active_deadline_seconds` | `3600` | Oui | Budget calendaire pour un Job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, donc le premier job après une période d'inactivité attend qu'un nœud soit approvisionné, et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives de backoff_limit. Déclaré ici pour refléter le socle ; main.tf ne le transmet pas, de sorte que la valeur par défaut propre à App_GKE s'applique - le même modèle inerte que job_execution_wait_timeout. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Identity | Acheminer les alertes de surveillance vers des personnes et apposer des libellés d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes qui apparaissent |
| Lab 3 — Application Identity | Renommer ce que voient les opérateurs, épingler la version de Kopia et apprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime & Scaling | Comprendre pourquoi Kopia exécute exactement un pod et quels paramètres de taille permettent d'atteindre un pod en cours d'exécution |
| Lab 5 — Environment Variables & Secrets | Injecter une configuration en clair et des secrets Secret Manager dans le pod, et observer les valeurs ayant l'apparence d'identifiants être automatiquement déplacées dans un Secret Kubernetes |
| Lab 6 — GKE Backend Config | Empêcher deux serveurs Kopia de se chevaucher lors d'un déploiement progressif et ajouter une NetworkPolicy sans couper les clients |
| Lab 7 — StatefulSet / PVC | Déplacer le certificat TLS sur un disque par pod, voir pourquoi cela modifie l'empreinte et le remettre en place |
| Lab 8 — Resource Quota | Créer la ResourceQuota de l'espace de noms et voir lesquelles de ses tailles ce module vous permet de configurer |
| Lab 9 — Reliability | Voir pourquoi un serveur Kopia unique ne dispose d'aucun PodDisruptionBudget et quel est l'impact d'une mise à niveau de nœud sur celui-ci |
| Lab 10 — Observability | Ajuster les sondes TCP de Kopia, comprendre pourquoi un test de disponibilité HTTP ne peut pas fonctionner ici et ajouter une alerte personnalisée |
| Lab 11 — Workload Automation | Exécuter une paire ordonnée de jobs d'initialisation et un CronJob planifié qui vérifie que le serveur Kopia répond |
| Lab 12 — CI/CD | Signer l'image pour Binary Authorization et lire la règle ; parcourir le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Monter le partage NFS partagé, prouver qu'un fichier survit à un redémarrage et comprendre pourquoi Kopia n'en a pas besoin |
| Lab 14 — Cloud Storage | Lire le bucket du dépôt et ajouter un bucket, un montage GCS supplémentaire ainsi que CMEK |
| Lab 15 — Redis Cache | Confirmer que le wrapper maintient Redis désactivé quel que soit le formulaire |
| Lab 16 — Database Backend | Confirmer qu'il n'y a pas de base de données et voir quels champs de base de données n'ont aucun effet ici |
| Lab 17 — Backup & Maintenance | Voir pourquoi la sauvegarde de base de données du socle n'a rien à faire ici et protéger à la place le bucket du dépôt |
| Lab 18 — Custom SQL Scripts | Constater que les scripts SQL personnalisés n'ont aucune base de données sur laquelle s'exécuter |
| Lab 19 — Access & Networking | Attribuer une IP réservée stable à l'équilibreur de charge L4 et comprendre pourquoi la Gateway ne peut pas transporter Kopia |
| Lab 20 — Identity-Aware Proxy | Comprendre pourquoi IAP ne peut pas se placer devant Kopia, ainsi que la règle de garde (guard) qui se déclenche en l'absence d'identifiants |
| Lab 21 — Cloud Armor & CDN | Voir pourquoi Cloud Armor et le CDN ne peuvent pas protéger Kopia, et ce qui le protège à la place |
| Lab 22 — VPC Service Controls & Audit Logging | Activer l'audit logging du projet ; parcourir un périmètre VPC Service Controls en mode simulation (dry-run) |
