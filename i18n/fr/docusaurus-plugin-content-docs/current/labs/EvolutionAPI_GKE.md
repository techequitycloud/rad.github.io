---
title: "Evolution API on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Evolution API on GKE Autopilot in your own Google Cloud project \u2014 guided setup, verification, operations, observability, and teardown."
---

<!-- translated-from: docs/labs/EvolutionAPI_GKE.md @ 3ab7d334 sha256:65c04c474895 -->

# EvolutionAPI on GKE Autopilot — Lab Guide {#evolutionapi-on-gke-autopilot--lab-guide}

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/EvolutionAPI_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (Tâches 1 et 2) environ 45 à 60 minutes, la plus grande partie consistant à attendre le premier déploiement et le certificat Gateway ; chaque lab de fonctionnalité prend 10 à 40 minutes ; l'ensemble des labs de bout en bout prend environ 8 à 9 heures.

Evolution API est une passerelle WhatsApp open source : un serveur Node.js qui expose une API REST pour créer des "instances" WhatsApp (chacune correspondant à une session téléphonique liée), envoyer et recevoir des messages, et transférer des événements vers des webhooks. Le module **Evolution API on GKE Autopilot** l'exécute sous forme de Deployment Kubernetes sur le port **8080** dans son propre espace de noms sur le cluster fourni par Services_GCP, adossé à Cloud SQL pour **PostgreSQL 15** (via un sidecar Cloud SQL Auth Proxy) et à un cache Redis. Il s'agit d'un wrapper léger : les éléments spécifiques à Evolution-API proviennent de la configuration partagée de l'application Evolution API —

- une image légère construite avec Cloud Build `FROM evoapicloud/evolution-api:<tag>` (par défaut `application_version = "v2.1.1"` ; `latest` est également mappé à `v2.1.1`), dont le point d'entrée (`entrypoint.sh`) assemble `DATABASE_CONNECTION_URI` et `CACHE_REDIS_URI` à partir des variables `DB_*` et `REDIS_*` de la plateforme et définit `SERVER_URL`, puis exécute les propres migrations Prisma de l'image et démarre le serveur ;
- une clé API globale générée, stockée dans Secret Manager, synchronisée dans l'espace de noms et injectée en tant que `AUTHENTICATION_API_KEY` (requise pour chaque appel d'administration et d'instance) ;
- un job `db-init` qui crée le rôle de base de données et la base de données, transmet le schéma `public` à l'utilisateur de l'application, et un bucket `storage`.

Tout le reste — l'espace de noms, la Gateway, la synchronisation des secrets, les jobs, les sauvegardes, la sécurité et la surveillance — provient du socle App_GKE.

Les valeurs par défaut exécutent **exactement un pod** (`min_instance_count = 1`, `max_instance_count = 1`) à 2 vCPU / 4 GiB. C'est un choix délibéré — une session WhatsApp est un socket persistant maintenu en mémoire dans le pod — ce qui signifie que chaque remplacement de pod (une mise à jour, une mise à niveau de nœud) déconnecte brièvement chaque session.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur la messagerie WhatsApp elle-même. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1–2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, incluant un appel API authentifié et la création d'une première instance. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables du formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes : configurer → apply → vérifier → explorer → annuler.
- **Partie 3 — Exploiter, observer, dépannner, nettoyer (Tâches 3–6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été conçu à partir de tests du code de socle partagé et de déploiements antérieurs de ce catalogue. Tous les pas n'ont pas été réexécutés sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Evolution API avec les valeurs par défaut, appeler son API avec la clé générée et identifier chaque ressource créée | 45–60 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et attribuer des labels d'imputation des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générés | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms des ressources, et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Comprendre pourquoi Evolution API s'exécute sur un seul pod, modifier sa taille et observer le remplacement du pod, et découvrir la protection VPA | 30 min | Non | Aucune |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets de Secret Manager dans le pod, et observer les valeurs ayant l'apparence d'identifiants être automatiquement déplacées vers un Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Isoler l'espace de noms Evolution API avec une NetworkPolicy et ajuster les délais d'arrêt et de déploiement, tout en maintenant le fonctionnement de la base de données et des chemins de la Gateway | 25 min | Non | Aucune |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en un StatefulSet avec un disque persistant par pod et **prouver** la persistance avec un cycle écriture-redémarrage-lecture | 35 min | Oui (un disque de 10 GiB par pod) | Aucune |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner la consommation de l'espace de noms avec un ResourceQuota dimensionné pour que les mises à jour progressives continuent de fonctionner | 15 min | Non | Aucune |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Maintenir l'application disponible lors des mises à niveau des nœuds avec un PodDisruptionBudget et répartir les réplicas sur plusieurs zones | 20 min | Oui (un deuxième pod) | Aucune |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes de démarrage, de vivacité et de disponibilité (readiness) (qui pilotent également le test de santé de la Gateway), et ajouter un test de disponibilité (uptime check) ainsi qu'une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucune |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service complémentaire joint par l'application via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucune |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Déplacer le montage NFS partagé, prouver que les fichiers survivent à un redémarrage, et comprendre pourquoi NFS fournit également Redis | 20 min | Non | Aucune |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur non root de l'application, et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucune |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Découvrir quelles variables Redis atteignent Evolution API, comment son point d'entrée les convertit en `CACHE_REDIS_URI`, et pourquoi Redis ne peut pas être désactivé ici | 15 min | Non | Aucune |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Voir quelles configurations de base de données sont dynamiques, ajouter une extension PostgreSQL et exécuter une rotation automatique des mots de passe de bout en bout | 40 min | Faible (job de rotation et trigger) | Aucune |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifier le CronJob d'export de base de données, exécuter une sauvegarde à la demande et voir quel fichier une restauration lit réellement | 25 min | Faible (bucket de sauvegarde) | Aucune (une restauration nécessite votre propre dump) |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS vers la base de données de l'application | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Placer l'application derrière l'équilibreur de charge Gateway API avec un certificat HTTPS `nip.io` sans configuration (ou votre propre domaine) et contrôler son IP statique | 40 min | Oui (équilibreur de charge global + IP) | Domaine personnel optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google en amont de l'application avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher une WAF Cloud Armor qui bloque les injections SQL et XSS ainsi que les abus de taux, et observer ce que fait et ne fait pas `enable_cdn` | 35 min | Oui (règle Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Evolution API sur GKE depuis la plateforme RAD, appeler son API avec la clé générée
  et localiser chaque ressource provisionnée.
- Expliquer comment le module connecte Evolution API à PostgreSQL, à Redis et à son URL publique,
  et pourquoi il s'exécute sous la forme d'un unique pod.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver
  que chaque modification a bien pris effet en consultant l'objet Kubernetes en direct, la ressource
  Google Cloud ou la vue propre du pod.
- Reconnaître les paramètres que ce module affiche mais n'utilise pas.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, le serveur NFS qui héberge
  également Redis, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous
  n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il
  existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas
  (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et
  `gcloud auth application-default login` terminés.
- Les droits IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet, afin de
  pouvoir lire le cluster, Secret Manager et Monitoring. `kubectl` nécessite au moins le rôle
  **Développeur Kubernetes Engine**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de
  dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Get
  verification code** (obtenir le code de vérification), d'exécuter les commandes indiquées en tant
  que Propriétaire du projet, puis de cliquer sur **Verify** (vérifier)) et d'attribuer le rôle
  **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD pour vous
  ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la
  première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant
  et la région). Toute autre saisie — y compris l'ensemble des paramètres des labs de fonctionnalités
  ci-dessous — est modifiée par la suite via **Update** (mettre à jour) sur la page du déploiement
  après avoir coché **Enable advanced mode** (activer le mode avancé), qui est ouvert à tous les
  comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un
  administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` sur votre station de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="evolutionapi"       # application_name (Group 3) — change if you chose another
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
export WL="deploy/$SERVICE"                # Evolution API runs as a Deployment by default
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Exécutez à nouveau le bloc de noms dérivés après la Tâche 1, une fois que l'espace de noms existe.
Quatre autres variables proviennent du déploiement en cours d'exécution et sont définies dans la Tâche
1 : `HOST` (le nom d'hôte HTTPS public), `URL`,
`DB_SECRET` et `API_KEY`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**
  (déploiements), cliquez sur **Update** (mettre à jour), cochez **Enable advanced mode** (activer le
  mode avancé) pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab,
  puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même
  déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne
  correspond à un champ de formulaire portant le même nom.
- **Sécurité des mises à jour.** Le tableau des paramètres de chaque lab comporte une colonne
  **Update-safe** (sécurité des mises à jour) issue des métadonnées propres au module. Un champ
  marqué comme sécurisé peut être modifié sur un déploiement en cours d'exécution. Un champ
  **ne disposant pas** de ce marquage affiche un avertissement avant toute modification, car celle-ci
  peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque
  le déploiement est configuré sur **Enforce Update Safe** (imposer la sécurité des mises à jour),
  les champs non marqués sont en lecture seule — il s'agit d'une protection de la plateforme pour un
  déploiement de production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez
  ce qui sera remplacé, puis continuez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC,
  service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont
  réttablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces
  parties dans un projet personnel.
- **La validation au moment du plan fait partie de l'apprentissage.** Si une combinaison est invalide,
  la mise à jour échoue au stade du **plan** avec une erreur nommant les variables, et rien n'est
  modifié. Plusieurs labs vous en présentent délibérément un exemple.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis effectuez un **Revert** (retour arrière)
  (ou conservez les modifications si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les
  labs rend difficile l'identification de la cause de chaque changement.
- **Vérifier en relisant la ressource déployée.** Chaque étape de vérification lit l'objet en direct
  — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'étiquette ou
  une opération d'écriture–redémarrage–lecture pour le stockage. Lorsque ce module a été testé groupe
  par groupe, plusieurs paramètres se sont appliqués avec succès (vert) sans rien modifier (ces cas
  sont signalés dans la section *Attention à* de chaque lab). Un apply réussi ne constitue pas une
  preuve en soi.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

La base (baseline) correspond aux valeurs par défaut du module. Le Groupe 1 (`project_id`,
`tenant_id`, `region`) est le seul groupe que vous devez configurer ; il est donc traité ici
plutôt que dans un lab dédié.

Ce que les valeurs par défaut vous procurent : un pod Evolution API (2 vCPU / 4 GiB) piloté par un
HorizontalPodAutoscaler fixé à un réplica ; un Deployment utilisant la stratégie **Recreate**
(car NFS est monté) ; un sidecar Cloud SQL Auth Proxy (`enable_cloudsql_volume = true`) ; le partage NFS à l'adresse
`/opt/evolutionapi/storage` ; Redis sur (`enable_redis = true`, hébergé par la machine virtuelle du serveur NFS) ; des
sondes de démarrage (startup) et de vivacité (liveness) HTTP sur `/` ; une Gateway dotée
d'une IP globale réservée, d'un certificat géré par Google et d'un nom d'hôte HTTPS `<ip-with-dashes>.nip.io`
(`enable_custom_domain = true`) ; la clé d'API et le mot de passe de la base de données stockés dans Secret
Manager, synchronisés dans l'espace de noms ; ainsi que les buckets `gcs-<service>-storage` (ajoutés par la
configuration d'Evolution API), `gcs-<service>-data` (la liste `storage_buckets` par défaut) et
`gcs-<service>-backups`. Aucun PodDisruptionBudget n'est créé tant que `max_instance_count = 1` (Lab 9).

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la
   plateforme RAD, ouvrez **EvolutionAPI (GKE)** dans la liste **Platform Modules**, et choisissez
   **Configuration Form** (formulaire de configuration) sous *How would you like to configure this
   deployment?* (comment souhaitez-vous configurer ce déploiement ?) (le formulaire s'ouvre sur
   l'assistant conversationnel **Conversational Assistant** si vous possédez des crédits achetés ou
   si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres
   valeurs par défaut et cliquez sur **Deploy Module** (déployer le module). Examinez le coût estimé
   dans la boîte de dialogue de confirmation du déploiement (**Deployment Confirmation**) et cliquez
   sur **Submit** (soumettre) (si la boîte de dialogue ajoute une étape de confirmation, telle que la
   vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm** (confirmer)).
   La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'inclus pas, puis compile l'image
   enveloppe (wrapper) avec Cloud Build (`FROM evoapicloud/evolution-api:v2.1.1`), crée les secrets, l'espace de noms, les
   Secrets Kubernetes synchronisés depuis Secret Manager et les buckets, exécute les jobs de base de
   données (le `db-create` du socle et le `db-init` de la configuration d'Evolution API), et crée le
   Deployment et la Gateway. Au démarrage, le point d'entrée construit les chaînes de connexion et
   laisse la main à Prisma, qui crée le schéma avant que le serveur n'écoute — c'est pourquoi la sonde
   de démarrage (startup probe) autorise jusqu'à environ huit minutes et demie. Un premier déploiement
   prend environ **25 à 40 minutes**.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources
   > personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées.
   > Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec
   > Kubernetes ; attendez-vous à deux phases d'apply dans les journaux.

3. Lorsque le déploiement indique un succès, réexécutez le bloc de noms dérivés de la section
   **Prerequisites** afin que `NS`, `SERVICE` et `PREFIX` soient renseignés, puis listez
   le contenu de l'espace de noms :

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à trouver un Deployment `$SERVICE` avec un pod (`2/2` — Evolution API plus
   `cloud-sql-proxy`), un HPA `1/1`, des jobs `db-create` et `db-init` terminés, un CronJob
   `$SERVICE-db-export` et une Gateway `${PREFIX}-gateway`.

4. Recherchez l'adresse publique, le secret de la base de données et la clé d'API :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   export API_SECRET="secret-${PREFIX}-${APP}-api-key"
   export API_KEY=$(gcloud secrets versions access latest --secret="$API_SECRET" --project="$PROJECT")
   echo "$URL  $DB_SECRET  $API_SECRET"
   ```

   Le secret de la clé d'API est nommé d'après le **préfixe du tenant** (`secret-<tenant><hash>-evolutionapi-api-key`), et non d'après
   le nom complet du service. La Gateway constitue le seul point d'entrée public : lorsqu'elle est
   activée, le service Evolution API est créé sous le nom `ClusterIP` bien que `service_type` ait
   pour valeur par défaut `LoadBalancer`.

Paramètres du Groupe 1 (affichés dans le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par ex. 'us-central1'). |
| `project_id` | *(obligatoire)* | **Non** | ID du projet GCP où les ressources sont déployées (par ex. 'my-project-123'). |
| `tenant_id` | `"demo"` | **Non** | Identifiant du tenant utilisé pour nommer les ressources. Partagé par tous les modules déployés sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par ex. prod, dev, t1) — la limite supérieure est imposée par la limite de 30 caractères des ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Santé (Health).** `/` est le chemin des sondes de démarrage, de vivacité et de disponibilité (readiness) ainsi que du bilan de santé de la Gateway (qui nécessite un `200` littéral), et il ne nécessite aucune clé :

   ```bash
   curl -s "${URL}/"; echo
   ```

   *L'enregistrement du 2026-09-11 indique un code 200 dont le corps commence par
   `{"status":200,"message":"Welcome to the Evolution API, it is working!","version":"2.1.1"}`.*

   > Un certificat géré par Google et une Gateway flambant neufs peuvent prendre **5 à 15 minutes** après
   > la fin du déploiement avant de répondre en HTTPS, et le certificat jusqu'une heure. En attendant,
   > accédez au pod via un transfert de port (port-forward) : `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`, puis
   > `curl -s http://localhost:8080/`. Juste après le remplacement d'un pod, la Gateway peut également renvoyer
   > `503` pendant une minute ou deux le temps que le nouveau backend s'enregistre — le test du 2026-09-11 a
   > montré exactement ce comportement, qui s'est résolu de lui-même lors d'une nouvelle tentative.

2. **Effectuer un appel authentifié.** Chaque point de terminaison d'administration et d'instance vérifie l'en-tête `apikey`
   par rapport à `AUTHENTICATION_API_KEY` :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/instance/fetchInstances"        # no key: rejected
   curl -s -H "apikey: $API_KEY" "${URL}/instance/fetchInstances"; echo             # []  on a fresh deploy
   ```

3. **Créer une première instance** (une session WhatsApp qui n'est pas encore appairée), puis prouver qu'elle réside
   dans la base de données en remplaçant le pod :

   ```bash
   curl -s -X POST "${URL}/instance/create" -H "apikey: $API_KEY" -H "Content-Type: application/json" \
     -d '{"instanceName":"lab","integration":"WHATSAPP-BAILEYS","qrcode":true}' | head -c 400; echo
   kubectl delete pod -n "$NS" -l app="$APP"
   kubectl rollout status "$WL" -n "$NS" --timeout=900s
   curl -s -H "apikey: $API_KEY" "${URL}/instance/fetchInstances" | head -c 400; echo
   ```

   *Observé le 2026-09-11 : la création a renvoyé **201**, et après la suppression du pod, le
   remplaçant a listé le même ID d'instance.* Appairer un téléphone consiste à scanner le code QR renvoyé
   avec WhatsApp — non pratiqué dans ce guide.

   **La clé d'API est le seul identifiant.** Il n'y a pas de compte utilisateur ni de page de connexion
   devant l'API : quiconque détient la clé peut créer des instances et envoyer des messages, et la Gateway est
   publique par défaut. Traitez la clé comme permanente — les intégrations qui l'utilisent cessent de fonctionner si elle change.

4. **Vérifier comment Evolution API a été câblé** (noms uniquement pour les secrets) :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
     'for v in DB_HOST GKE_SERVICE_URL REDIS_HOST NFS_SERVER_IP CACHE_REDIS_ENABLED; do echo "$v=$(printenv $v)"; done; printenv | cut -d= -f1 | grep -E "^(AUTHENTICATION_API_KEY|DB_PASSWORD)$"'
   kubectl logs -n "$NS" "$WL" -c "$APP" | grep -A5 "cloud-entrypoint"
   ```

   Attendu : `DB_HOST=127.0.0.1` (le proxy sidecar, de sorte que le point d'entrée utilise `sslmode=disable`),
   `REDIS_HOST` égal à `NFS_SERVER_IP`, les deux noms de secrets présents, et dans les logs
   `Postgres over TCP 127.0.0.1 (sslmode=disable)`, `Built CACHE_REDIS_URI from REDIS_HOST (…)`
   ainsi qu'une ligne `SERVER_URL:`. **Lisez `SERVER_URL` depuis les logs, et non depuis `kubectl exec`** : le
   point d'entrée l'exporte (ainsi que `DATABASE_CONNECTION_URI`, `CACHE_REDIS_URI`) uniquement dans le propre processus
   du serveur, de sorte qu'une session exec fraîche ne les voit pas. *Le 2026-09-11, les logs montraient
   `SERVER_URL` défini à partir de `GKE_SERVICE_URL` comme `http://<ip>.nip.io` ; le schéma et l'hôte que vous voyez sont
   ceux que le socle injecte dans `GKE_SERVICE_URL` lors de votre déploiement.* Evolution API place
   `SERVER_URL` dans les URLs du code QR et des rappels webhook (webhook callbacks).

5. **Voir ce que le socle a provisionné :**

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /opt/evolutionapi/storage     # the NFS share
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'ls -A /opt/evolutionapi/storage | wc -l'
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud secrets list --project="$PROJECT" --filter="name~evolutionapi" --format="value(name)"
   ```

   Attendez-vous à ce que le partage soit monté depuis le serveur NFS et — comme le 2026-09-11 — **aucun fichier dessus** :
   Evolution API conserve les instances, les sessions et les messages dans PostgreSQL. Le partage reste nécessaire,
   car le serveur NFS exécute également le service Redis requis par ce module (Lab 13).

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms, un Deployment et un compartiment (bucket) **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte/tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs auxquels accorder l'accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Oui | Libellés sous forme de paires clé-valeur appliqués à toutes les ressources. (par ex. &#123; environment = "dev", team = "support" }) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que les canaux de notification, deux règles d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour en place** sur l'espace de noms, le Deployment, les objets de compte de service (service account) et les compartiments. Rien n'est remplacé. Environ 5 minutes.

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

Attendu : les deux libellés présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `App_GKE Application - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une seconde adresse et confirmez qu'un second canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/" >/dev/null; done`) pour voir bouger les panneaux de requêtes et de CPU.

#### Points de vigilance {#watch-out-for}

- Les libellés doivent comporter des clés et des valeurs en minuscules (règles des libellés GCP). Un libellé invalide fait échouer l'apply sur la première ressource GCP qui le rejette.
- `support_users` sert uniquement aux alertes. L'accès à l'application est contrôlé par IAP (Lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

Le retour arrière (revert) supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance active).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, et identifier quel champ d'identité ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et une description et trouver où ils apparaissent · comprendre pourquoi `application_name` est fixe · voir ce que fait `application_version` sur un build personnalisé.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** Le `support_users` du Lab 2 permet l'existence du tableau de bord, qui est l'endroit où le nom d'affichage s'affiche.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `application_name` | `"evolutionapi"` | **Non** | Identifiant interne de l'application. Doit être en minuscules. (par ex. 'evolutionapi') |
| `application_display_name` | `"Evolution API"` | Oui | Nom lisible par l'homme pour l'application. (par ex. 'Evolution API') |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'application. (par ex. 'Evolution API WhatsApp gateway on GKE Autopilot') |
| `application_version` | `"v2.1.1"` | Oui | Tag de l'image Evolution API. Incrémentez-le pour déclencher un nouveau build d'image. (par ex. 'v2.1.1', 'latest'). |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Lab GKE App"                       # shows up in the dashboard title
application_description  = "Evolution API lab deployment"      # documentation only
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Seul le tableau de bord est mis à jour en place ; aucune modification de la charge de travail. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab GKE App"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

#### Pour aller plus loin {#explore-further-1}

- **Montée de version (Version bump) :** définissez `application_version` sur un tag `evoapicloud/evolution-api` plus récent (vérifiez d'abord que le tag existe sur Docker Hub ; sinon, le build échouera). Surveillez **Cloud Build → History** pour observer un nouveau build, puis confirmez le nouveau tag : `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. Les pods utilisent `imagePullPolicy: Always` pour les images personnalisées, de sorte qu'une image reconstruite sous un tag réutilisé est tout de même récupérée.

#### Points de vigilance {#watch-out-for-1}

- Une montée de version reconstruit l'image — elle teste Cloud Build autant que le module. Si le build échoue, la charge de travail conserve l'image précédente.
- Le socle utilise la stratégie **Recreate** (NFS est monté), ce qui fait qu'un déploiement de version entraîne une brève interruption pendant que l'ancien pod s'arrête avant que le nouveau ne démarre, et chaque session WhatsApp se reconnecte.
- Les migrations Prisma s'exécutent uniquement vers l'avant, au démarrage du conteneur. Exportez la base de données avant une montée de version (Lab 17).

#### Rétablir {#revert-1}

```hcl
application_display_name = "Evolution API"
application_description  = "Evolution API - WhatsApp Business API gateway on GKE Autopilot"
application_version      = "v2.1.1"     # only if you bumped it; triggers another build
```

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** comprendre pourquoi Evolution API s'exécute sur un seul réplica (pod), le dimensionner et apprendre quels paramètres d'exécution ne s'appliquent qu'à la création de la charge de travail.

**Vous allez :** lire le HPA épinglé à un réplica · augmenter le délai d'attente de l'équilibreur de charge · modifier la taille du pod et voir son remplacement · constater que le plan refuse un VPA avec un minimum supérieur à 1.
**Durée :** 30 min · **Coût :** nul (le pod devient plus petit ici et Autopilot facture ses requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Indique si la charge de travail Kubernetes est déployée. Définissez sur false pour provisionner uniquement l'infrastructure. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active le scaling automatique vertical des pods (Vertical Pod Autoscaler) pour l'ajustement automatique des requêtes de CPU et de mémoire. |
| `container_image_source` | `"custom"` | Oui | Détermine l'origine de l'image de conteneur. 'prebuilt' ou 'custom'. |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods. (ex. : 1) |
| `max_instance_count` | `1` | Oui | Nombre maximal de réplicas de pods. Fixé à 1 : les sessions de socket WhatsApp sont conservées par pod et ne sont pas partagées entre les réplicas, de sorte que l'augmentation du nombre de réplicas fragmente les connexions actives. (ex. : 1) |
| `container_image` | `""` | Oui | URI de l'image déployée sur GKE. Laissez vide pour utiliser l'image compilée ou par défaut. |
| `container_port` | `8080` | Oui | Port TCP sur lequel Evolution API écoute à l'intérieur du conteneur. Vaut 8080 par défaut (SERVER_PORT). |
| `container_resources` | voir `variables.tf` | Oui | Limites et requêtes de CPU/mémoire pour le conteneur EvolutionAPI. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pour la réponse d'un pod backend. (ex. : 300) |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP pour le backend du Service Kubernetes. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image du conteneur depuis son registre source vers Artifact Registry. Toujours vrai pour EvolutionAPI (image Docker Hub). |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un sidecar Cloud SQL Auth Proxy pour les connexions PostgreSQL. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin d'accès au socket Unix du Cloud SQL Auth Proxy. (ex. : '/cloudsql') |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués à la ressource Service Kubernetes. |

#### Étape 1 — Configurer {#step-1--configure-2}

**Pourquoi un seul pod.** Chaque instance WhatsApp est un socket que le serveur maintient ouvert dans sa propre mémoire.
Le module conserve `min_instance_count = max_instance_count = 1` (le wrapper GKE transmet les deux au
socle, ils sont donc actifs), et la variante Cloud Run fige la même valeur. Le fait que deux pods Evolution API
partageant une base de données et un Redis séparent ou dupliquent les sessions n'a **pas été testé** — c'est pourquoi
ce lab laisse le nombre de réplicas inchangé.

```hcl
timeout_seconds    = 600        # LB backend timeout (the Gateway is on by default)
container_resources = {
  cpu_limit    = "1000m"        # the pod is replaced with this size (see Verify)
  memory_limit = "2Gi"
  cpu_request  = "500m"
  mem_request  = "1Gi"          # mem_request — a misspelt key is silently dropped
}
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. La politique du backend est mise à jour sur place et le pod est remplacé par la nouvelle taille : l'ancien pod s'arrête avant que le nouveau ne démarre, prévoyez donc une courte interruption. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 1  MAXPODS 1  REPLICAS 1
kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.timeoutSec}{"\n"}'   # 600

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Attendu : le HPA affiche toujours `1/1`. Les colonnes de ressources affichent les tailles que vous avez définies (`1` CPU / limites `2Gi`, requêtes `500m` / `1Gi` ; Autopilot peut arrondir une taille à une valeur autorisée) : le pod est remplacé par la nouvelle taille. *Lu à partir du code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.*

#### Pour aller plus loin {#explore-further-2}

- **Prouver la protection du plan :** définissez `enable_vertical_pod_autoscaling = true` alors que `min_instance_count = 2`. La mise à jour échoue au stade du plan avec l'erreur *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : cela s'applique, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` affiche **No resources found**.
- **Image précompilée :** `container_image_source = "prebuilt"` avec un paramètre `container_image` vide fait échouer le plan — essayez-le pour voir le message. Ne basculez pas ce module vers une image précompilée : le point d'entrée de l'image du wrapper est ce qui construit `DATABASE_CONNECTION_URI` et `CACHE_REDIS_URI`, et le nom de l'image de secours de la configuration (`atendai/evolution-api`) se trouve dans un espace de noms dont son propre Dockerfile indique qu'il n'est plus accessible en téléchargement anonyme.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` ne sont valables qu'à **la création** sur un déploiement en cours d'exécution : apply réussi, aucun diff, aucun changement.
- Sur Autopilot, vous payez pour les **requêtes**. Si vous ne définissez pas de requêtes, elles sont égales aux limites.
- 2 vCPU / 4 Gio constituent le dimensionnement du module pour un nombre inconnu de sessions ; un redimensionnement remplace le pod, ce qui déconnecte chaque session.

#### Rétablir {#revert-2}

```hcl
min_instance_count = 1
max_instance_count = 1
timeout_seconds    = 300
container_resources = { cpu_limit = "2000m", memory_limit = "4Gi" }
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** transmettre des configurations et des secrets au pod en toute sécurité — les valeurs en clair sous forme de variables d'environnement, les secrets de Secret Manager via la synchronisation Secret Manager de GKE, et les valeurs en clair ressemblant à des identifiants extraites automatiquement de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement en clair · voir une valeur nommée comme un jeton devenir un `secretKeyRef` · lire le calendrier de rotation.
**Durée :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques injectées dans le conteneur EvolutionAPI. (ex. : &#123; NGINX_SERVER_NAME = "_" }) |
| `secret_environment_variables` | `{}` | Oui | Références Secret Manager injectées en tant que variables d'environnement. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Oui | Calendrier de rotation des secrets. (ex. : '2592000s' pour 30 jours) |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création ou la mise à jour d'un secret. (ex. : 30) |

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant fait échouer le déploiement). Épinglez le réplica à votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Ensuite dans **Update** :

```hcl
environment_variables = {
  LAB_GROUP     = "5"                       # plain config, visible in the pod spec
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/"     # sentinel replaced with the service URL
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

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / <GKE_SERVICE_URL>/ / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   <GKE_SERVICE_URL>/
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Un pod qui est `2/2 Running` constitue en soi une preuve ici : un élément `secretKeyRef` impossible à résoudre empêche un pod de démarrer.

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation entre Secret Manager et Kubernetes s'effectue environ toutes les **120 s**, de sorte qu'en 1 à 2 minutes environ, `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom comportant un double tiret bas (`LAB__KEY`) et observez le rejet de la synchronisation.
- Evolution API est configurée presqu'entièrement par des variables d'environnement, c'est donc dans ce groupe que ses propres paramètres prennent place — par exemple `LOG_LEVEL = "ERROR,WARN,INFO"`. Vos valeurs sont fusionnées **par-dessus** celles intégrées du module. Ne définissez pas `DATABASE_CONNECTION_URI`, `CACHE_REDIS_URI` ou `AUTHENTICATION_API_KEY` ici : le point d'entrée et la plateforme les fournissent.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait tourner (rotation) rien du tout — il planifie uniquement des notifications.
- Les valeurs ayant subi une rotation atteignent le Secret Kubernetes en ~2 minutes mais n'atteignent le **pod** qu'au redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

### Lab 6 — Backend GKE et cluster (Groupe 6) {#lab-6--gke-backend--cluster-group-6}

> **Objectif :** isoler l'espace de noms (namespace) d'Evolution API à l'aide d'une NetworkPolicy et ajuster les délais d'arrêt et de déploiement, tout en maintenant le fonctionnement de la base de données et du chemin de la Gateway.

**Vous allez :** activer la segmentation réseau ; prouver qu'Evolution API accède toujours à Cloud SQL et que le chemin de la Gateway fonctionne toujours ; ajuster la période de grâce (grace period) et le délai d'expiration du déploiement (rollout timeout).
**Durée :** 25 min · **Coût :** aucun · **Prérequis / configuration externe :** Multi-Cluster Services nécessite une flotte enregistrée ; le service mesh nécessite Cloud Service Mesh — tous deux facultatifs et non requis pour ce lab.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Yes | Active Multi-Cluster Services (MCS) pour l'application. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **No** | Active l'injection du service mesh Istio pour l'espace de noms de l'application. |
| `service_type` | `"LoadBalancer"` | **No** | Type de Service Kubernetes. |
| `workload_type` | `null` | **No** | Type de charge de travail Kubernetes. (par ex. 'Deployment' ou 'StatefulSet') |
| `termination_grace_period_seconds` | `60` | Yes | Secondes pendant lesquelles Kubernetes attend après l'envoi de SIGTERM avant de terminer le conteneur de force. (par ex. 60) |
| `enable_network_segmentation` | `false` | **No** | Crée des ressources Kubernetes NetworkPolicy pour restreindre le trafic entre les pods. |
| `gke_cluster_name` | `""` | **No** | Nom du cluster GKE. Laissez vide pour une découverte automatique. |
| `namespace_name` | `""` | **No** | Espace de noms Kubernetes pour l'application. Laissez vide pour une génération automatique. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site avec ses disques. Pour le déplacer, effectuez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `session_affinity` | `"ClientIP"` | Yes | Mode d'affinité de session (session affinity) pour le Service Kubernetes. |
| `deployment_timeout` | `1800` | Yes | Nombre maximal de secondes pendant lesquelles Terraform attend que le déploiement Kubernetes se termine. (par ex. 1800) |
| `deployment_strategy` | `null` | **No** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de démarrer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 90      # module default is 60
deployment_timeout               = 2400    # first boots and big images take time
session_affinity                 = "ClientIP"        # module default
service_type                     = "LoadBalancer"    # module default; ClusterIP while the Gateway is on
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Crée une NetworkPolicy ; le modèle de pod change (période de grâce), donc Evolution API redémarre et ses sessions se reconnectent. 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code Socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# The Gateway path still works, and an API call that reads the database succeeds
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"                                   # 200
curl -s -o /dev/null -w "%{http_code}\n" -H "apikey: $API_KEY" "${URL}/instance/fetchInstances"   # 200
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 90
```

La règle autorise le trafic à l'intérieur de l'espace de noms, depuis les plages de l'équilibreur de charge et des sondes de santé de Google, le DNS, l'IP privée de l'instance Cloud SQL, le serveur NFS et Redis. Un pod qui a démarré prouve le chemin de la base de données : Prisma effectue ses migrations et se connecte avant que le serveur n'écoute.

**Ce que cela implique pour WhatsApp et les webhooks** (lu à partir du code de la règle ; non mesuré sur ce module) : le trafic TCP sortant **443** est autorisé vers n'importe quelle adresse, de sorte que la connexion propre de WhatsApp et les webhooks HTTPS continuent de fonctionner. Une cible de webhook sur n'importe quel autre port — `http://…:80`, `:8080`, `:5678` — est **bloquée** avec la segmentation.

#### Pour aller plus loin {#explore-further-4}

- Démarrez un pod jetable dans un autre espace de noms et essayez d'atteindre Evolution API directement — cela doit expirer (timeout) :
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/`.
- Lisez les règles de trafic sortant (egress) et notez que la règle Cloud SQL cible la vraie IP privée de l'instance.

#### Points de vigilance {#watch-out-for-4}

- `gke_cluster_name` et `namespace_name` ne sont pas sécurisés pour la mise à jour (update-safe) : les modifier relocalise l'application (et recrée la Gateway ainsi que son IP réservée). Si vous devez les fixer, fixez-les aux valeurs dérivées que vous voyez aujourd'hui (`$CLUSTER`, `$NS`).
- `deployment_strategy = "RollingUpdate"` exécute brièvement deux pods Evolution API sur la même base de données et le même Redis lors d'une mise à jour, chacun essayant de conserver les mêmes sessions WhatsApp (non testé). Le paramètre déduit `Recreate` évite cela ; ne le surchargez que si vous acceptez ce chevauchement. La description de la variable indique qu'elle est "Non référencée" — c'est faux : le wrapper la transmet. Vérifiez le résultat avec `kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}'`.
- Activer `configure_service_mesh` ou `enable_multi_cluster_service` sans la fonctionnalité de plateforme correspondante en arrière-plan entraîne l'échec de l'apply ou n'a aucun effet utile.

#### Rétablir {#revert-4}

`enable_network_segmentation = false`, `termination_grace_period_seconds = 60`, `deployment_timeout = 1800`.

---


---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** attribuer à chaque réplica son propre disque de blocs persistant en basculant la charge de travail vers un StatefulSet, et prouver que les données survivent au remplacement d'un pod.

**Vous allez :** convertir le Deployment en StatefulSet avec un PVC HDD de 10 Gio · ajouter un Service sans tête (headless) · écrire un fichier marqueur, supprimer le pod, et relire le marqueur depuis le pod de remplacement.
**Durée :** 35 min · **Coût :** un disque persistant standard de 10 Gio par réplica (conservé jusqu'à sa suppression) · **Prérequis / configuration externe :** aucun.

Evolution API n'a pas besoin de disque par pod — son état est dans PostgreSQL — ce lab enseigne donc le mécanisme plutôt qu'il ne corrige un problème.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **No** | Active les modèles de PVC dans la spécification du StatefulSet. Par défaut, utilise la logique intégrée du module si la valeur est null. |
| `stateful_pvc_size` | `"10Gi"` | Yes | Taille de stockage pour chaque PVC du StatefulSet. (par ex. '20Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **No** | Chemin à l'intérieur du pod où le PVC par pod est monté. (par ex. '/var/lib/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | StorageClass pour les PVC du StatefulSet. (par ex. 'standard-rwo') |
| `stateful_headless_service` | `null` | **No** | Crée un Service Kubernetes sans tête (headless) pour des entrées DNS stables. Par défaut, utilise la logique intégrée du module si la valeur est null. |
| `stateful_pod_management_policy` | `null` | Yes | Contrôle l'ordre de création des pods dans le StatefulSet. Par défaut à 'OrderedReady' si null. |
| `stateful_update_strategy` | `null` | Yes | Stratégie de mise à jour pour le StatefulSet. Par défaut, utilise la logique intégrée du module si la valeur est null. |
| `stateful_fs_group` | `0` | Yes | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Définir à 0 pour laisser non défini. |

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
workload_type                  = "StatefulSet"   # explicit, though stateful_pvc_enabled implies it
stateful_pvc_enabled           = true
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/srv/appdata"  # NOT the NFS path — one path, one volume
stateful_pvc_storage_class     = "rad-hdd-rwo"      # HDD: keeps SSD_TOTAL_GB quota free
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
stateful_fs_group              = 1000            # any non-zero GID makes the PVC group-writable
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Le formulaire prévient : `workload_type` et `stateful_pvc_enabled` ne sont pas sécurisés pour la mise à jour. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une courte interruption. ~10 minutes. Ensuite :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `App_GKE`*, qui appelle le même code Socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 1000
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/appdata /opt/evolutionapi/storage   # a block device + the NFS share

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"   # still serving (allow a minute for the Gateway)
```

#### Pour aller plus loin {#explore-further-5}

- Essayez `stateful_pvc_mount_path = "/opt/evolutionapi/storage"` (le chemin NFS) : le plan échoue — *"Un conteneur ne peut pas monter deux volumes sur le même chemin."*
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue de même que les compagnons de taille/chemin s'ils sont absents.
- Avec `min_instance_count = 2`, un second pod `$SERVICE-1` ne démarrerait qu'après que `-0` soit Ready (`OrderedReady`) et obtiendrait son **propre** PVC — le stockage par pod n'est pas un stockage partagé. Non recommandé pour Evolution API (Lab 4).

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` s'applique uniquement lors de la création sur un StatefulSet : le modifier ultérieurement apparaît en vert dans le plan mais ne change rien.
- Modifier `stateful_pvc_storage_class` par la suite n'affecte que les nouveaux PVC ; les disques existants conservent leur classe sans différence dans le plan.
- La classe par défaut utilise des SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ; passer l'échelle à zéro **conserve** les PVC.
- Une mise à jour de StatefulSet échoue parfois avec l'erreur *"Missing Resource Identity After Update"* (un bug du provider). Le changement a généralement bien eu lieu : relancez **Update** à l'identique ; l'opération se termine.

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

> **Objective :** Plafonner le nombre total de CPU, de mémoire et d'objets que l'espace de noms peut utiliser, avec un dimensionnement suffisant pour permettre les déploiements normaux.

**Vous allez :** créer un ResourceQuota doté d'une marge de sécurité · consulter l'utilisation en direct par rapport à ce quota · constater le rejet par le plan d'une valeur de mémoire exprimée en entier brut.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_resource_quota` | `false` | **No** | Creates a Kubernetes ResourceQuota in the application namespace. |
| `quota_cpu_requests` | `""` | Yes | Total CPU requests allowed across all pods in the namespace. |
| `quota_cpu_limits` | `""` | Yes | Total CPU limits allowed across all pods in the namespace. |
| `quota_memory_requests` | `""` | Yes | Total memory requests allowed across all pods (must use binary suffix e.g. '4Gi'). |
| `quota_memory_limits` | `""` | Yes | Total memory limits allowed across all pods (must use binary suffix e.g. '8Gi'). |

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_resource_quota = true
quota_cpu_requests    = "6"       # the app alone requests 2 vCPU; add the sidecar,
quota_cpu_limits      = "8"       # init Jobs and the backup CronJob, with headroom
quota_memory_requests = "12Gi"    # binary suffix: "12Gi", never "12"
quota_memory_limits   = "16Gi"
```

`quota_max_pods`, `quota_max_services` et `quota_max_pvcs` sont des champs masqués du groupe 0 sur ce
module et le wrapper ne les transmet pas ; par conséquent, le quota ne plafonne que le CPU et la mémoire.

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.cpu, limits.memory
```

Attendu : `Used` indique le ou les pods en cours d'exécution (l'application et le sidecar proxy) bien en deçà de `Hard`.

#### Pour aller plus loin {#explore-further-6}

- Définissez `quota_memory_requests = "8"` : le plan échoue lors de la validation des variables avant toute modification.
- Serrez le quota juste au-dessus de l'utilisation actuelle (par exemple `quota_cpu_requests` égal à la valeur utilisée) et déclenchez un job (par exemple `kubectl create job lab-q --from=cronjob/"$SERVICE"-db-export -n "$NS"`) : il est refusé (`kubectl get events -n "$NS" | grep -i quota` indique `exceeded quota`). Ce module utilise la stratégie Recreate, de sorte que les déploiements n'ont pas de pod de surcapacité (surge), mais les jobs et le CronJob de sauvegarde ont toujours besoin d'une marge.

#### Points de vigilance {#watch-out-for-6}

- Le quota comptabilise **chaque** pod de l'espace de noms, y compris les jobs d'initialisation, le CronJob de sauvegarde et les services supplémentaires (Lab 11). Dimensionnez pour le pic, et non pour l'état stable.
- Un quota qui correspond exactement à l'ensemble en cours d'exécution bloque les mises à jour progressives (deadlock).

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objective :** Maintenir le service de l'application pendant les perturbations volontaires telles que les mises à niveau de nœuds Autopilot, et répartir les réplicas sur plusieurs domaines de défaillance.

**Vous allez :** exécuter deux réplicas avec un PDB autorisant exactement une éviction · ajouter des contraintes de répartition topologique (topology spread constraints) et les visualiser sur la spécification du pod · découvrir quelles valeurs de PDB bloquent les drainages indéfiniment.
**Temps :** 20 min · **Coût :** un second pod pendant son exécution · **Prérequis / configuration externe :** aucun. Effectuez ce lab avant de jumeler un téléphone, ou acceptez que les sessions puissent se comporter de manière erratique pendant l'exécution de deux pods (Lab 4).

Au niveau de référence (`max_instance_count = 1`), le module ne crée **aucun** PodDisruptionBudget ; par conséquent, une mise à niveau de nœud Autopilot évince l'unique pod et chaque session se reconnecte. Un PDB nécessite au moins deux réplicas pour autoriser toute éviction, raison pour laquelle ce lab augmente brièvement ce nombre.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Yes | Creates a Kubernetes PodDisruptionBudget to limit simultaneous pod unavailability. |
| `pdb_min_available` | `"1"` | Yes | Minimum pods available during voluntary disruptions. (e.g., '1', '50%') |
| `enable_topology_spread` | `false` | Yes | Adds TopologySpreadConstraints to distribute pods evenly across zones. |
| `topology_spread_strict` | `false` | Yes | When true, uses 'DoNotSchedule' whenUnsatisfiable. |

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

**Update**. Le PDB est mis à jour, le modèle de pod intègre les contraintes de répartition (un déploiement) et le HPA effectue un passage à 2 réplicas. ~5–10 minutes. Sur un StatefulSet (si vous avez conservé le Lab 7), vous risquez de voir l'erreur « Missing Resource Identity » du fournisseur — relancez **Update**.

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

- Définissez `pdb_min_available = "50%"` avec `min_instance_count = 1` : `ALLOWED DISRUPTIONS` vaut `0` — 50 % d'un réplica arrondi à l'entier supérieur donne un, de sorte qu'un seul pod ne peut jamais être évincé volontairement.
- Définissez `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant chaque réplica bloquerait définitivement les drainages de nœuds.
- `topology_spread_strict = true` avec deux réplicas est généralement planifié sans problème sur Autopilot ; avec plus de réplicas que de zones, surveillez les événements `FailedScheduling`.

#### Points de vigilance {#watch-out-for-7}

- Un PDB dont le minimum est égal au nombre de réplicas bloque chaque drainage et chaque mise à niveau GKE. Conservez une marge.
- `pdb_min_available = "1"` sur un seul pod autorise zéro perturbation ; c'est pourquoi le module ignore le PDB lorsque `max_instance_count` est égal à 1.

#### Rétablir {#revert-7}

```hcl
min_instance_count     = 1
max_instance_count     = 1
pdb_min_available      = "1"
enable_topology_spread = false
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objective :** Ajuster les sondes qui déterminent quand un pod est démarré, vivant et prêt (ready), et ajouter une surveillance synthétique et basée sur des métriques.

**Vous allez :** définir les minutages des sondes et les observer sur le pod en direct · créer un test de disponibilité (uptime check) par rapport à l'hôte `nip.io` par défaut · ajouter une règle d'alerte personnalisée.
**Temps :** 25 min · **Coût :** faible (exécutions de tests de disponibilité) · **Prérequis / configuration externe :** l'élément `support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Liveness probe configuration. |
| `startup_probe_config` | see `variables.tf` | Yes | Startup probe configuration. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime check configuration. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |
| `startup_probe` | see `variables.tf` | Yes | Kubernetes startup probe configuration for EvolutionAPI. |
| `liveness_probe` | see `variables.tf` | Yes | Kubernetes liveness probe configuration for EvolutionAPI. |

#### Étape 1 — Configurer {#step-1--configure-8}

**Quels champs de sonde sont actifs.** Sur ce module, `startup_probe` et `liveness_probe` sont transmis à
la configuration d'Evolution API, et le socle construit les sondes de démarrage, de vivacité **et**
de disponibilité (readiness) du pod — ainsi que l'élément `HealthCheckPolicy` de la Gateway — à partir de ceux-ci. `startup_probe_config` et
`health_check_config` sont également transmis, mais le socle les ignore au profit des valeurs
de la configuration. Les deux sondes actives utilisent par défaut HTTP `/` sur le port 8080, ce qui ne nécessite aucune clé d'API et
répond dès que le serveur est à l'écoute (une fois que Prisma s'est connecté et a effectué les migrations).

```hcl
startup_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/"
  initial_delay_seconds = 30
  timeout_seconds       = 10
  period_seconds        = 15
  failure_threshold     = 40      # up to ~10 min for a first-boot migration
}
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/"          # must return a literal 200 (it is also the Gateway check)
  initial_delay_seconds = 60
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

**Update**. Le modèle de pod change (un déploiement), un test de disponibilité et une règle d'alerte sont créés. ~5–8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: path /, initialDelaySeconds 60, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
# startup:            path /, initialDelaySeconds 30, timeoutSeconds 10, periodSeconds 15, failureThreshold 40
kubectl get healthcheckpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.config}{"\n"}'   # requestPath /

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** (Tests de disponibilité) indique que le test réussit depuis plusieurs régions.

#### Pour aller plus loin {#explore-further-8}

- Pointez une sonde vers un chemin qui nécessite la clé (par exemple `/instance/fetchInstances`) : elle est rejetée, le kubelet redémarre le conteneur et la Gateway marque le backend comme non sain. Les sondes ne transportent aucun en-tête `apikey`, c'est pourquoi `/` est le bon chemin ici.
- Provoquez intentionnellement une défaillance de la sonde de vivacité (`path = "/nope"`) : l'application renvoie 404, le kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds` et `kubectl get pods` montre l'augmentation des redémarrages. Rétablissez la situation rapidement.

#### Points de vigilance {#watch-out-for-8}

- Un test de disponibilité n'est créé que lorsque l'point de terminaison (endpoint) dispose d'un hôte public stable : un service LoadBalancer avec `reserve_static_ip = true` (testé comme `<ip>.nip.io` via HTTP), un domaine personnalisé ou la Gateway avec `enable_custom_domain = true`. Sur une IP éphémère ou un service ClusterIP, le test est ignoré silencieusement.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- Un chemin de sonde qui renvoie 3xx ou 204 maintient le kubelet satisfait mais fait échouer le contrôle d'intégrité de la Gateway (qui nécessite un code 200 littéral) ; `/` renvoie 200 ici.
- Ne réduisez pas trop le budget de démarrage : lors d'un premier démarrage, Prisma crée l'ensemble du schéma avant l'ouverture du port.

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
uptime_check_config  = { enabled = false, path = "/" }
alert_policies       = []
```

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs de configuration ponctuels dans un ordre contrôlé, un CronJob planifié et un service auxiliaire que l'application joint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'init (avec un remplacement équivalent du `db-init` par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un auxiliaire `nginx` et l'appeler depuis le conteneur de l'application.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Kubernetes à exécuter avant le démarrage de l'application. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND le job (wait_for_completion), et sa valeur par défaut ici est false. Un job dépendant est donc créé dès que l'objet Job de son prédécesseur existe, plutôt qu'après la réussite de ce job — les deux pods s'exécutent alors en même temps. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas : les jobs d'init s'y achèvent avant la création du Service. |
| `cron_jobs` | `[]` | Oui | Tâches de cluster planifiées. |
| `additional_services` | `[]` | **Non** | Services GKE sidecar ou d'assistance déployés aux côtés d'EvolutionAPI. La suppression d'une entrée dotée d'un persistent_volume supprime ce disque ainsi que ses données. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
initialization_jobs = [
  {                                   # optional: replaces the built-in db-init with an equal job
    name             = "db-init"
    image            = "postgres:15-alpine"
    script_path      = "../EvolutionAPI_Common/scripts/db-init.sh"   # relative to the foundation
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

**Update**. De nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, ainsi qu'un déploiement progressif (rollout) de l'application (qui intègre `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `App_GKE`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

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
  "require('http').get(process.env.NGINX_URL, r => { console.log(r.statusCode); process.exit(0) })"
# 200
```

#### Pour aller plus loin {#explore-further-9}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son `args` pour que le Job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` force Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → chaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en indiquant le nom des jobs mal placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Les jobs répertoriés dans `initialization_jobs` s'exécutent **en parallèle** du `db-init` intégré. Un job portant le même nom **remplace** le job intégré et doit donc effectuer le même travail.
- `db-init.sh` publie l'arrêt du proxy uniquement à la toute fin, sans piège de sortie (exit trap) : en cas d'échec en cours de route, son Job continue de tourner jusqu'à l'échéance (deadline) du job de la fondation. Lisez ses journaux (logs) plutôt que d'attendre.
- Les jobs ne sont recréés que si leur définition ou le script monté change ; un apply sans modification laisse les jobs terminés tranquilles.
- Les pods auxiliaires sont pris en compte dans le ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []          # empty = the Evolution API configuration's own db-init
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** Activer Binary Authorization pour cette application, observer son fonctionnement exact, et comprendre la configuration du pipeline Cloud Build déclenché par GitHub ainsi que du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre du cluster et la règle du projet · constater que la règle par défaut ne bloque rien · parcourir les paramètres de CI/CD et de Cloud Deploy.
**Durée :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un jeton d'accès personnel GitHub (`repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur Cloud Build pour le déploiement automatique depuis GitHub. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub. |
| `github_token` | `""` | Oui | Jeton d'accès personnel (Personal Access Token) GitHub pour l'authentification Cloud Build. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée des déclencheurs — branches, fichiers, etc. |
| `enable_cloud_deploy` | `false` | **Non** | Fasse basculer la CI/CD vers un pipeline Cloud Deploy géré. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Étapes du pipeline de promotion Cloud Deploy. Supprimer une étape de la liste supprime la base de données et les buckets associés à cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la règle par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les examine et que la règle du projet exige des attestations. Ces deux éléments sont définis dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true
```

Le mode d'évaluation de la règle reste sur la valeur par défaut de la fondation, `ALWAYS_ALLOW` (toutes les images s'exécutent) : `binauthz_evaluation_mode` est un champ masqué du Groupe 0 sur ce module, et le wrapper ne le transmet pas.

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update** (l'avertissement du formulaire indique : non update-safe). Attendez-vous à ce que l'attestateur, la note et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La règle du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `App_GKE`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la règle par défaut, `ALWAYS_ALLOW`, toutes les images s'exécutent. Les images ne sont refusées que si la règle du projet exige des attestations **et** que le cluster vérifie les images. Ces deux éléments sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et s'appliquent ensuite à chaque pod du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un jeton, vous configureriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez un commit, et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) ainsi qu'un espace de noms par étape ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-10}

- Une règle plus stricte (`REQUIRE_ATTESTATION`) est définie dans `Services_GCP`, et non ici. Elle s'applique à l'ensemble du projet et refuse toute image qui n'a pas été signée par chaque attestateur de la règle, y compris lors des retours arrière (rollbacks).

#### Points de vigilance {#watch-out-for-10}

- La règle Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte l'ensemble des charges de travail de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD est refusé au moment du plan — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms dédiés par étape.

#### Rétablir {#revert-10}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Monter le partage NFS mutualisé où l'application écrit, prouver que les fichiers survivre au remplacement d'un pod, et comprendre que la VM NFS fournit également Redis.

**Vous allez :** déplacer le point de montage vers un nouveau chemin et un nouveau nom de volume · écrire, redémarrer, lire · comparer `NFS_SERVER_IP` avec `REDIS_HOST`.
**Durée :** 20 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

**Evolution API n'écrit rien sur le partage.** La description de `enable_nfs` le qualifie de stockage de pièces jointes, mais l'enregistrement du 11-09-2026 montre `/opt/evolutionapi/storage` monté et **vide**, avec `REDIS_HOST` égal à `NFS_SERVER_IP` : le partage est conservé car le serveur NFS fournit Redis. Déplacer le point de montage est donc sans danger pour l'application, et ce lab enseigne le mécanisme.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_nfs` | `true` | **Non** | Provisionne un dossier réseau partagé (NFS) pour le stockage des pièces jointes d'EvolutionAPI. |
| `nfs_mount_path` | `"/opt/evolutionapi/storage"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. (par ex. '/opt/evolutionapi/storage') |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (par ex. 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs                  = true
nfs_mount_path              = "/srv/shared"        # Evolution API does not use the share for files
nfs_volume_name             = "lab-nfs-vol"
```

`job_active_deadline_seconds` est un champ masqué du Groupe 0 sur ce module et n'est pas transmis, de sorte que les jobs conservent l'échéance par défaut du socle.

#### Étape 2 — Appliquer {#step-2--apply-11}

**Update**. Le modèle de pod change et le pod est recréé (stratégie Recreate). Environ 5 minutes.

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

# NFS also carries Redis
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # equal
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

#### Pour aller plus loin {#explore-further-11}

- Définissez `enable_nfs = false` alors que `enable_redis = true` et aucun `redis_host` : le plan échoue (*"either redis_host must be set or enable_nfs must be true"*), car l'hôte Redis par défaut **est** le serveur NFS. Des valeurs `NFS_SERVER_IP` et `REDIS_HOST` égales signifient que le NFS est critique pour le fonctionnement (load-bearing) bien que le partage soit vide.
- Avec `enable_nfs = false` et `redis_host` pointant vers un autre Redis, la stratégie inférée devient `RollingUpdate` — vérifiez `.spec.strategy.type` et consultez le Lab 6 pour comprendre pourquoi deux pods Evolution API superposés sont indésirables.

#### Points de vigilance {#watch-out-for-11}

- Montez le partage là où l'application **écrit réellement**. Un montage au mauvais chemin donne un partage sain et vide tandis que les données restent sur le disque éphemère du pod — seule une séquence écriture-redémarrage-lecture le prouve.
- Les stockages basés sur des verrous (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; utilisez un disque par pod (Lab 7) pour ceux-ci.

#### Rétablir {#revert-11}

```hcl
nfs_mount_path              = "/opt/evolutionapi/storage"
nfs_volume_name             = "nfs-data-volume"
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** Provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur applicatif non-root et le chiffrer avec une clé gérée par le client.

**Vous allez :** créer un bucket `assets` avec le versionage activé · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage de bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Contrôle si le module provisionne des buckets GCS. |
| `storage_buckets` | voir `variables.tf` | **Non** | Configurations des buckets Cloud Storage. |
| `gcs_volumes` | `[]` | **Non** | Volumes GCS Fuse montés via CSI dans le conteneur. |
| `manage_storage_kms_iam` | `false` | **Non** | Si vrai, active le chiffrement CMEK sur les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si vrai, active le chiffrement CMEK sur le dépôt Artifact Registry. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. (par ex. 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images sans tag d'Artifact Registry. REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé en mode intégré (inline). Dans un déploiement basé sur un socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet ici — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images peuvent être supprimées d'Artifact Registry. (par ex. 30) REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé en mode intégré (inline). Dans un déploiement basé sur un socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet ici — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |

#### Étape 1 — Configurer {#step-1--configure-12}

Lisez d'abord sous quel utilisateur s'exécute Evolution API (non enregistré pour ce module) :

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- id
```

S'il affiche `uid=0`, omettez les options `uid`/`gid`. Ensuite :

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
  # writable by the app's user — replace <uid>/<gid> with what `id` printed
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=<uid>", "gid=<gid>", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Update** (attention : `storage_buckets` et `manage_storage_kms_iam` ne sont pas update-safe). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le conteneur secondaire (sidecar) Fuse. Environ 8 minutes.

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

L'écriture doit atteindre le **bucket**, et pas seulement réussir dans le conteneur — la dernière commande le prouve.

#### Pour aller plus loin {#explore-further-12}

- Si l'application s'exécute en tant qu'utilisateur non-root, supprimez les options `uid`/`gid`/mode et réessayez d'écrire. Sur un déploiement (Deployment), le montage appartiendra alors à root et le processus obtiendra généralement `Permission denied` — le pilote GKE Fuse ne définit pas par défaut un propriétaire accessible en écriture pour les utilisateurs non-root. (Sur un StatefulSet avec `stateful_fs_group` défini, le fsGroup le rend inscriptible pour le groupe à la place — c'est ainsi que cela a fonctionné lors des tests.)
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) et la configuration `gcs-$SERVICE-storage` sont créés indépendamment de `storage_buckets`.
- Evolution API ne lit pas `/srv/gcs` ; le montage vous appartient. Ses propres options de stockage média (stockage d'objets compatible S3) sont des paramètres distincts que ce module ne configure pas — non testé.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` n'est **pas** update-safe et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **avec son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé gère sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage de la PVC (vérification au moment du plan).

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = [{ name_suffix = "data" }]   # module default; DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés (keyrings) et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** voir quelles variables Redis atteignent Evolution API, comment son point d'entrée les transforme en `CACHE_REDIS_URI`, et pourquoi Redis ne peut pas être désactivé ici.

**Vous allez :** lire les variables Redis injectées · fixer explicitement `redis_host` et observer le wrapper injecter lui-même `CACHE_REDIS_URI` · voir ce que `redis_auth` changerait.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_redis` | `true` | Oui | Active Redis pour le backend de cache d'Evolution API (CACHE_REDIS_URI). Obligatoire — Evolution API utilise Redis pour la mise en cache des instances et des messages. |
| `redis_host` | `""` | Oui | Nom d'hôte ou IP du serveur Redis. Laissez vide pour utiliser l'IP du serveur NFS. |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis (par ex. '6379'). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si non requis. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; dès qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que variable d'environnement en clair et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc la construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-13}

**Evolution API et Redis.** Redis est **obligatoire** sur ce module : la configuration active
`CACHE_REDIS_ENABLED` avec le préfixe `evolution` et désactive le cache local, et une
vérification au moment du plan échoue sur `enable_redis = false` (*"Evolution API requires Redis (CACHE_REDIS_URI) for its cache
backend"*). Evolution API lit une variable, `CACHE_REDIS_URI`, qui parvient au serveur de
l'une des deux manières suivantes :

- **`redis_host` vide (par défaut) :** le socle injecte `REDIS_HOST` = l'adresse du serveur NFS
  et `REDIS_PORT`, et le point d'entrée construit `CACHE_REDIS_URI = redis://<host>:<port>/6` au démarrage
  (avec `REDIS_AUTH` intégré lorsqu'il est défini).
- **`redis_host` défini et `redis_auth` vide :** le wrapper lui-même injecte
  `CACHE_REDIS_URI = redis://<redis_host>:<redis_port>/6` en tant que variable en clair, et le point d'entrée
  ne la modifie pas. Si `redis_auth` est défini, le wrapper s'arrête (pour que le mot de passe ne soit jamais en clair)
  et le point d'entrée construit l'URI à partir du secret `REDIS_AUTH`.

La base de données 6 est codée en dur aux deux endroits.

Lisez d'abord la référence (commande de l'étape 3) et notez `REDIS_HOST`. Fixez-la ensuite explicitement :

```hcl
enable_redis = true
redis_host   = "<the REDIS_HOST value you read>"   # the same server, now named explicitly
redis_port   = "6379"
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Le pod redémarre avec une variable supplémentaire (les sessions se reconnectent). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
kubectl logs -n "$NS" "$WL" -c "$APP" | grep -E "CACHE_REDIS_URI"
```

| Paramètres | Injecté dans la spécification du pod |
|---|---|
| de référence (`redis_host = ""`) | `REDIS_HOST` = IP de la VM NFS, `REDIS_PORT` = 6379, `REDIS_URL` ; pas de `CACHE_REDIS_URI` (le point d'entrée la construit et consigne `Built CACHE_REDIS_URI from REDIS_HOST (…)`) |
| `redis_host` défini, sans authentification | idem, plus `CACHE_REDIS_URI` = `redis://<host>:6379/6` en clair ; la ligne de journal `Built …` disparaît |
| `redis_auth` défini | `REDIS_HOST`, `REDIS_PORT`, `REDIS_AUTH` sous forme de référence secrète — **pas de `REDIS_URL` ni de `CACHE_REDIS_URI`** |

Le tableau est lu à partir du code ; seule la ligne de référence a été observée (11-09-2026).

#### Pour aller plus loin {#explore-further-13}

- Soumettez `enable_redis = false` : le plan échoue avec le message propre au module.
- Pointez `redis_host` vers l'IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`) pour un Redis managé ; sans mot de passe, le wrapper injecte l'URI pour vous.

#### Points de vigilance {#watch-out-for-13}

- Evolution API ne lit pas `REDIS_URL` ; son point d'entrée construit `CACHE_REDIS_URI` à partir de `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH`, de sorte que définir `redis_auth` ne l'isole pas.
- `redis_port` et `redis_auth` décrivent le serveur mais ne le modifient pas. Un port erroné, un mot de passe non attendu par le serveur partagé ou un hôte inexistant se déployant tous au vert ne brisent le cache qu'à l'intérieur de l'application. *Code uniquement sur ce module.*
- Un paramètre `redis_host` fixe ne suit plus le serveur NFS si Services_GCP venait à le déplacer ; la valeur par défaut vide, en revanche, le fait. Avec la segmentation réseau (Lab 6) activée, la NetworkPolicy autorise le trafic sortant vers l'hôte Redis configuré.

#### Rétablir {#revert-13}

```hcl
redis_host = ""
redis_port = "6379"
redis_auth = ""
```

Le paramètre `CACHE_REDIS_URI` du wrapper est supprimé et le point d'entrée le reconstruit à partir de `REDIS_HOST`.

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** voir quels paramètres de base de données sont actifs sur ce module, ajouter une extension PostgreSQL et faire pivoter le mot de passe de la base de données sans perturber Evolution API.

**Vous allez :** lire la façon dont le point d'entrée se connecte · installer `pg_trgm` · activer la rotation automatique et exécuter une rotation de bout en bout.
**Temps :** 40 min · **Coût :** faible (un job Cloud Run et un déclencheur Eventarc pour la rotation) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL. Evolution API nécessite PostgreSQL (par ex. 'POSTGRES_15'). |
| `application_database_name` | `"evolution"` | Oui | Nom de la base de données PostgreSQL pour Evolution API (par ex. 'evolution'). REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles dérivent le nom réel de la base de données du NOM DE SERVICE seul (database_name_full, les tirets étant remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservée par compatibilité et INERTE : la modifier ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"evolution"` | Oui | Utilisateur PostgreSQL pour Evolution API (par ex. 'evolution'). REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles dérivent l'utilisateur réel du NOM DE SERVICE seul (database_user_full, les tirets étant remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservé par compatibilité et INERT : le modifier ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Plage valide : 16-64 (par ex. 32). AVERTISSEMENT : modifier ce paramètre sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours l'ancienne, et l'ancienne version est détruite, il n'y a donc aucun retour arrière possible. Chaque connexion à la base de données échoue alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même chemin que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_postgres_extensions` | `false` | Oui | Active l'installation des extensions PostgreSQL après le provisionnement. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer. |
| `enable_mysql_plugins` | `false` | Oui | Active les plugins MySQL. Non utilisé par EvolutionAPI (PostgreSQL uniquement). |
| `mysql_plugins` | `[]` | Oui | Plugins MySQL. Non utilisé par EvolutionAPI. |
| `enable_auto_password_rotation` | `false` | Oui | Active la rotation automatique du mot de passe de l'utilisateur de la base de données. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après la rotation du mot de passe avant de redémarrer les pods GKE (par ex. 90). |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le mot de passe de la base de données. |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'utilisateur de la base de données. |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le port de la base de données. |

**Ce que chaque paramètre fait réellement dans ce module.**

- `application_database_name` et `application_database_user` (valeur par défaut `evolution`) ne nomment
  rien : la base de données et l'utilisateur tirent leur nom du service, et le socle injecte ces
  noms sous forme de `DB_NAME` et `DB_USER`. Les deux variables atteignent la configuration d'Evolution API et s'arrêtent là.
- Le point d'entrée construit `DATABASE_CONNECTION_URI` à partir des noms canoniques `DB_*`. Sur GKE,
  `DB_HOST` correspond à `127.0.0.1` (le sidecar proxy), l'URI est donc en TCP pur avec `sslmode=disable` ; le
  mot de passe est encodé en pourcentage.
- Les champs `db_*_env_var_name` suivent ce format et sont transmis, ils ajoutent donc réellement des variables d'alias — mais Evolution API ne les lit pas. Ils sont destinés à d'autres logiciels présents dans le pod.
- `database_type` n'accepte que PostgreSQL 13–15 ou `NONE` (une vérification au moment du plan), et Evolution API ne démarrera pas sans base de données.
- Evolution API n'a besoin d'**aucune** extension PostgreSQL ; `pg_trgm` ci-dessous ne sert qu'à illustrer le job.

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_postgres_extensions     = true
postgres_extensions            = ["pg_trgm"]
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

#### Étape 2 — Appliquer {#step-2--apply-14}

Crée le job d'extensions `<service>-db-extensions`, le job de rotation `<service>-pw-rotator` et
le déclencheur Eventarc `<service>-pw-rot-trigger`. 8 à 15 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The extensions Job (the Evolution API image has no psql client, so read the Job's log)
kubectl logs -n "$NS" job/"$SERVICE"-db-extensions --all-containers | tail -10
# The real database identity
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "DB_HOST=$DB_HOST DB_NAME=$DB_NAME DB_USER=$DB_USER"'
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

# Restart Evolution API so it reads the new password, then call an endpoint that reads the database
kubectl rollout restart deploy/"$SERVICE" -n "$NS" && kubectl rollout status deploy/"$SERVICE" -n "$NS" --timeout=900s
curl -s -o /dev/null -w "%{http_code}\n" -H "apikey: $API_KEY" "${URL}/instance/fetchInstances"   # 200
```

Le point d'entrée reconstruit `DATABASE_CONNECTION_URI` à partir de `DB_PASSWORD` à chaque démarrage, de sorte qu'après le
redémarrage, Evolution API se connecte avec le mot de passe mis à jour. Un pod qui ne parvient pas à s'authentifier ne
devient jamais Ready du tout — Prisma se connecte avant que le serveur n'écoute — un déploiement bloqué après une
rotation pointe donc vers le mot de passe.

#### Pour aller plus loin {#explore-further-14}

- Observez le journal de redémarrage avec `kubectl logs -n "$NS" deploy/"$SERVICE" -c "$APP" | grep cloud-entrypoint` :
  `Postgres over TCP 127.0.0.1 (sslmode=disable)` à chaque démarrage.
- Essayez `postgres_extensions = ["not_a_real_ext"]` et lisez le journal du job d'extensions pour voir un échec
  signalé clairement.
- Définissez `application_database_name = "labdb"` et appliquez : `printenv DB_NAME` dans le pod est inchangé
  et aucune base de données `labdb` n'apparaît.

#### Points de vigilance {#watch-out-for-14}

- **Redémarrage après une rotation.** Le pod en cours d'exécution conserve le mot de passe avec lequel il a démarré ; une fois l'ancien
  mot de passe désactivé, de nouvelles connexions à la base de données depuis ce pod peuvent échouer jusqu'à son redémarrage.
- **Ne modifiez pas `database_password_length` sur un déploiement en cours d'exécution.** Cela écrit un nouveau mot de passe dans
  Secret Manager tandis que la base de données conserve l'ancien, et l'ancienne version du secret est détruite —
  les connexions à la base de données échouent jusqu'à ce que le job de configuration de la base de données soit relancé. La rotation (ci-dessus) est la méthode
  recommandée pour changer le mot de passe.
- `application_database_name` / `application_database_user` ne changent rien ; la base de données et l'utilisateur
  portent toujours le nom du service (`printenv DB_NAME` affiche le nom réel).
- `database_type = "NONE"` nécessiterait également `enable_cloudsql_volume = false` (une règle au moment du plan),
  et Evolution API ne peut pas s'exécuter sans PostgreSQL. Un type MySQL fait échouer le plan.

#### Rétablir {#revert-14}

`enable_postgres_extensions = false`, `postgres_extensions = []` (les extensions installées restent dans
la base de données — sans conséquence), `enable_auto_password_rotation = false` (le job et le déclencheur sont supprimés ;
le mot de passe actuel reste valide) et `application_database_name = "evolution"` si vous l'avez modifié.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** planifier l'exportation de la base de données, effectuer une sauvegarde à la demande et restaurer un fichier de sauvegarde dans la base de données.

**Vous allez :** modifier le planning et la durée de rétention du CronJob de sauvegarde · lancer un export immédiat et retrouver le fichier dans le bucket de sauvegarde · comprendre quel fichier une restauration lit et pourquoi `backup_uri` ne fait rien.
**Temps :** 25 min · **Coût :** faible (stockage du bucket de sauvegarde) · **Prérequis / configuration externe :** aucun pour le planning et l'export. Une restauration nécessite un dump personnel dans `gs://gcs-<SERVICE>-backups/` ; la configuration d'Evolution API ne fournit aucun exemple `backup.sql`, rien n'y est donc pré-provisionné.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Planning cron pour les sauvegardes automatisées de la base de données. (ex. '0 2 * * *') |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde. (ex. 7) |
| `enable_backup_import` | `false` | **Non** | Déclenche un job d'importation unique de la base de données pendant le déploiement. |
| `backup_source` | `"gcs"` | Oui | Laisser à `gcs` : sur GKE, l'import lit uniquement le bucket de sauvegardes. `gdrive` est refusé lors du plan. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde. |
| `backup_uri` | `""` | **Non** | Inutilisé. L'import lit `backup_file`, un nom de fichier présent dans le bucket de sauvegardes. |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

**Restauration (lu depuis le code, non exécuté sur ce module).** Une sauvegarde ne s'applique que dans une base de données **vide** ; sur un site contenant déjà des données, l'import s'arrête et ne modifie rien. Effectuez donc un second déploiement avec un autre `application_name` et `deploy_application = false`, puis copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom du fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis définissez `enable_backup_import = false`.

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

L'export contient les tables d'Evolution API — les instances, l'état de leur session WhatsApp, les contacts, les chats et les messages stockés (le module active tous les commutateurs `DATABASE_SAVE_*`). Rien de ce dont l'application a besoin ne réside sur le partage NFS.

#### Pour aller plus loin {#explore-further-15}

- Téléchargez l'export que vous venez de créer (`gcloud storage cp gs://gcs-$SERVICE-backups/<file> .`) et examinez son contenu : c'est le dump que vous restaureriez avec `backup_file = "<file>"`.
- Essayez `enable_backup_import = true` avec `backup_file = ""` : le plan échoue.

#### Points de vigilance {#watch-out-for-15}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"* (contient déjà des tables, la sauvegarde n'a donc pas été restaurée) et la mise à jour échoue. Configurez `enable_backup_import = false` et relancez la mise à jour.
- Le fait qu'une session appairée se reconnecte après une restauration n'a pas été testé.
- `backup_file` est un nom de fichier, pas une URI `gs://`.
- Supprimez votre Job manuel ensuite : `kubectl delete job lab-export-now -n "$NS"`.

#### Rétablir {#revert-15}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---


---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** exécuter vos propres scripts SQL, dans un ordre garanti, sur la base de données de l'application pendant le déploiement.

**Vous allez :** préparer deux scripts dont l'ordre d'exécution importe · les exécuter en tant qu'utilisateur de l'application · lire les logs du Job prouvant le bon ordre.
**Temps :** 20 min · **Coût :** négligeable · **Prérequis / configuration externe :** un bucket GCS que vous créez (Étape 1). Le module accorde au compte de service de la charge de travail un accès en lecture à celui-ci.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Rôle |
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

**Mise à jour** (avertissement sur `enable_custom_sql_scripts`). Une attribution IAM sur le bucket et le Job de scripts sont créés. ~5 minutes.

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

- Ajoutez `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) et modifiez un script pour que le Job soit recréé ; le compteur augmente à chaque exécution car `02` n'est pas idempotent — concevez de vrais scripts pour qu'ils puissent être exécutés plusieurs fois sans risque.
- `custom_sql_scripts_use_root = true` et un script `CREATE EXTENSION IF NOT EXISTS pg_trgm;` illustrent les cas où root est nécessaire.

#### Points de vigilance {#watch-out-for-16}

- Les scripts s'exécutent dans l'ordre alphabétique des **noms de fichiers** ; préfixez-les par `01-`, `02-`, etc.
- Les scripts doivent exister avant la mise à jour ; un préfixe manquant fera en sorte que le Job ne trouve rien.
- N'écrivez pas dans les tables propres d'Evolution API : Prisma gère ce schéma. Une table séparée telle que `lab_order_check` est ignorée par l'application.

#### Rétablir {#revert-16}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le bucket préparé (la tâche 6 le liste également) : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** exposer l'application en HTTPS via le balanceur de charge global Gateway API — avec un certificat `nip.io` zéro configuration ou votre propre domaine — et contrôler son IP statique.

**Vous allez :** consulter la Gateway déjà créée par la configuration de base · observer la sonde de santé (health check) de la Gateway refléter `liveness_probe` · ajouter éventuellement votre propre domaine · comprendre l'effet d'un renommage de l'IP statique.
**Temps :** 40 min (l'émission du certificat représente la majeure partie du temps) · **Coût :** un Application Load Balancer externe global et une IP statique globale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Tags réseau appliqués aux nœuds et aux pods GKE. Non affiché dans le formulaire : ce paramètre n'a aucun effet, le cluster détermine lui-même les tags de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Provisionne un Ingress Kubernetes pour le routage de domaine personnalisé. |
| `application_domains` | `[]` | **Non** | Noms de domaine personnalisés pour l'Ingress. |
| `reserve_static_ip` | `true` | Oui | Provisionne une IP externe statique globale pour le balanceur de charge. |
| `static_ip_name` | `""` | **Non** | Nom de l'adresse IP statique. Laisser vide pour une génération automatique. |

#### Étape 1 — Configurer {#step-1--configure-17}

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

Ce sont les valeurs par défaut d'Evolution API, il n'y a donc rien à appliquer sur un déploiement de base. Pour utiliser votre propre domaine, configurez `application_domains = ["whatsapp.example.com"]` et, après l'apply, créez un enregistrement `A` pointant vers l'IP de la Gateway. L'élément `GKE_SERVICE_URL` injecté suit le domaine, et le point d'entrée le copie dans `SERVER_URL` au prochain démarrage du pod (lu depuis le code ; non testé) — de sorte que les URLs des codes QR et des rappels de webhooks suivent également.

#### Étape 2 — Appliquer {#step-2--apply-17}

**Mise à jour** (avertissement : `enable_custom_domain` n'est pas update-safe). Attendez-vous à la création d'une IP globale `$SERVICE-gateway-ip`, d'une Gateway `$PREFIX-gateway`, d'un HTTPRoute `$PREFIX-route`, d'un `HealthCheckPolicy`, d'un `GCPBackendPolicy` et d'objets Certificate Manager `$SERVICE-cert-nipio` / `$SERVICE-cert-map`. L'adresse `$SERVICE-lb-ip` régionale est **libérée** (la Gateway gère désormais l'adresse stable). ~10 minutes, puis jusqu'à une heure pour le certificat.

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
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s "https://$HOST/"; echo                 # {"status":200,"message":"Welcome to the Evolution API, ...
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'
kubectl logs -n "$NS" "$WL" -c "$APP" | grep "SERVER_URL:"         # what QR codes and webhooks will use
```

Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et le certificat prend généralement entre 10 et 60 minutes. Ne diagnostiquez pas le module pendant cette fenêtre.

#### Pour aller plus loin {#explore-further-17}

- **Confirmer l'absence d'une seconde porte d'entrée.** `kubectl get svc "$SERVICE" -n "$NS"` affiche désormais `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` prend la valeur `ClusterIP`, de sorte que rien n'atteint les pods en contournant IAP ou Cloud Armor. L'ancienne IP de niveau 4 (L4) est libérée lorsque vous activez la Gateway, et une nouvelle est attribuée si vous la désactivez à nouveau. `NodePort` n'est pas converti et ses ports de nœud ne se trouvent pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- Avec la Gateway active, ajoutez `uptime_check_config = { enabled = true, path = "/" }` (Lab 10) : le test sonde désormais `https://<a-b-c-d>.nip.io`.
- **Renommage de l'IP statique (non update-safe) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat. Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Définissez `network_tags = ["lab-tag", "nfsserver"]` et confirmez que rien ne change (`kubectl get nodes -o wide` ne montre aucun nouveau tag, NFS est toujours monté).

#### Points de vigilance {#watch-out-for-17}

- Activer ou désactiver la Gateway modifie l'adresse publique : activée, l'IP du LB régional est libérée ; désactivée, une nouvelle IP régionale est réservée. Mettez à jour vos enregistrements DNS et vos favoris en conséquence.
- Utilisez la forme avec **tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points résout également les noms mais ne possède pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-17}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

C'est la valeur par défaut du module, la Gateway reste donc en place. Définir `enable_custom_domain = false` à la place supprimerait la Gateway, le certificat et l'IP globale, et exposerait Evolution API sur une adresse de niveau 4 régionale en HTTP non sécurisé, et `SERVER_URL` changerait au prochain démarrage du pod. Supprimez tout enregistrement DNS que vous auriez créé.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant qu'quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la Gateway · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée réussir.
**À lire avant de commencer :** Evolution API est une API appelée par des programmes — votre intégration, n8n, un CRM — qui envoient un en-tête `apikey`, et non par une connexion de navigateur. L'IAP placée en amont rejette tout appelant de ce type qui ne présente pas de jeton d'identité Google, et les webhooks du côté de WhatsApp ne sont affectés que parce qu'ils sont sortants. Utilisez l'IAP pour un déploiement réservé aux administrateurs, ou passez-s'en.

**Durée :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (uniquement via la console — la création programmatique est déconseillée) ; la Gateway active (l'élément `enable_custom_domain = true` du lab 19, ou `enable_cloud_armor = true` du lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les contrôles au moment du plan (plan-time) se déclenchent sans elle.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Modifiable | Description |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Active l'Identity-Aware Proxy pour l'authentification par identité Google. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs autorisés à accéder via l'IAP (par ex., ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés à accéder via l'IAP. |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth 2.0 pour le service backend de l'IAP. Requis lorsque enable_iap est défini à true. |
| `iap_oauth_client_secret` | `""` | Oui | Secret client OAuth 2.0 pour l'IAP. Requis lorsque enable_iap est défini à true. |
| `iap_support_email` | `""` | Oui | E-mail de support affiché sur l'écran de consentement OAuth pour l'IAP. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → OAuth consent screen** (APIs et services → Écran de consentement OAuth) : configurez-le (type *Internal* (Interne) si votre projet se trouve dans une organisation, sinon *External* (Externe)), avec votre e-mail de support.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID** (APIs et services → Identifiants → Créer des identifiants → ID client OAuth), type **Web application** (Application Web). Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en y substituant le nouvel ID client).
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

Essayez d'abord **sans** l'ID client et le secret : le plan échoue avec l'erreur *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* (Lorsque enable_iap est défini à true, iap_oauth_client_id et iap_oauth_client_secret doivent tous deux être fournis. Sans identifiants, l'IAP est désactivée silencieusement et l'application est exposée sans authentification) — ainsi que le contrôle associé pour vérifier qu'une identité est autorisée. Renseignez-les ensuite et effectuez un **Update**. Comptez ~5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

*Vérifié sur `App_GKE`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous voyez la page d'accueil JSON d'Evolution API. Un utilisateur ne figurant pas sur la liste voit s'afficher une page d'accès refusé par l'IAP. Un appel d'API contenant uniquement l'en-tête `apikey` est désormais redirigé vers la page de connexion également.

#### Pour aller plus loin {#explore-further-18}

- Un programme peut toujours appeler l'API à travers l'IAP en envoyant un jeton d'identité OIDC signé par Google pour le client IAP en tant qu'élément `Authorization: Bearer …` aux côtés de l'en-tête `apikey` — non testé sur ce module.
- Essayez `enable_cdn = true` avec l'IAP activée : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."* (Cloud CDN et l'IAP ne peuvent pas être activés en même temps).

#### Points de vigilance {#watch-out-for-18}

- L'IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est activée, un service `LoadBalancer` est créé en tant qu'élément `ClusterIP`, il n'y a donc pas de seconde adresse (voir la section *Explore further* du lab 19) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière l'IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il donne donc également accès aux autres applications protégées par l'IAP dans le même projet aux mêmes personnes.
- Une liste blanche vide est refusée au moment du plan plutôt que de bloquer l'accès à tout le monde.

#### Rétablir {#revert-18}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` vers `https://$HOST/` renvoie à nouveau le code 200. Supprimez le client OAuth dans la console si vous n'en avez plus besoin.

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor en amont de l'application pour bloquer les attaques courantes et limiter le taux de requêtes des clients, et observer précisément le rôle de `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor (ce qui active la Gateway avec un certificat `nip.io` même sans le lab 19) · trouver la règle associée au service backend de la Gateway · observer les sondes d'attaques SQLi/XSS passer d'un code de réponse 200 à 403 · activer Cloud CDN hors bande.
**Durée :** 35 min (propagation des règles ~5-10 min) · **Coût :** une politique Cloud Armor (frais mensuels + par règle) et l'équilibreur de charge mondial · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Modifiable | Description |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Attache une règle de sécurité Cloud Armor au backend GKE Ingress. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR IP autorisées pour l'accès administratif. |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Cloud Armor est activé, le module crée et attache toujours sa propre ressource `<SERVICE>-waf-policy` ; lorsqu'il est désactivé, aucune règle n'est attachée. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur le backend GKE Ingress. |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF; see Watch out for
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Update** (attention : `enable_cloud_armor` n'est pas modifiable). La Gateway est déjà active dans la configuration de base, la règle est donc attachée à son backend. ~10 minutes.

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

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"; done | sort | uniq -c`) — dès que la règle basée sur le débit se déclenche, les réponses passent au code `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant qu'élément `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors un code 200, car la priorité 100 vous autorise avant les règles du WAF.

#### Points de vigilance {#watch-out-for-19}

- Les règles mettent **5 à 10 minutes** à se propager ; un code 200 immédiat sur une sonde d'attaque ne signifie pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de règle — seule la règle propre au module est systématiquement attachée.
- Cloud Armor ne protège que la Gateway. Une adresse IP L4 externe restante sur le service (voir *Explore further* du lab 19) n'est pas protégée.
- Un paramètre CDN que vous ajoutez hors bande est géré par le contrôleur de passerelle (Gateway controller) de GKE, qui peut le réinitialiser lors de la réconciliation du backend — vérifiez à nouveau l'élément `enableCDN` après des mises à jour ultérieures. Evolution API répond avec du JSON par clé, l'apport d'un CDN y est donc limité.
- Les règles du WAF inspectent également les corps de requêtes, de sorte qu'un texte de message ressemblant à une injection peut être bloqué avec un code 403. Non mesuré sur ce module — testez avec votre propre trafic. Une intégration intensive peut également déclencher la règle basée sur le débit.

#### Rétablir {#revert-19}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La règle est détachée et supprimée. La Gateway reste en place, car `enable_custom_domain = true` est la valeur par défaut du module.

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module déploie — ou plus exactement refuse de déployer — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Temps :** 15 min · **Coût :** volume Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, l'auteur du déploiement a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien en externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Applique les périmètres VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si défini sur true, les violations VPC-SC sont journalisées mais pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la règle Access Context Manager de VPC-SC. |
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

**Update** (avertissement sur `enable_audit_logging`). Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-20}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

curl -s "$URL/" >/dev/null             # generate a secret read on the next pod start, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-20}

- Dans **IAM & Admin → Audit Logs**, consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violation avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-20}

- Les configurations d'audit sont **globales au projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux du mode simulation (dry-run) peut interrompre simultanément les tirages d'images, le proxy Cloud SQL et les lectures Secret Manager.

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

2. **Mettre à l'échelle** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, de sorte que la mise à l'échelle est une modification de configuration, pas un `kubectl scale` manuel (une modification manuelle est remplacée par le HPA ou le prochain apply). Le HPA ne réduit jamais la mise à l'échelle en dessous de 1 réplica, donc `min_instance_count = 0` ne met pas l'application en veille ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; une nouvelle image est construite et le pod est remplacé (Recreate pendant que NFS est monté, attendez-vous donc à une courte interruption et à la reconnexion de chaque session WhatsApp). Exportez d'abord la base de données (Lab 17) : les migrations Prisma ne s'exécutent que vers l'avant.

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

6. **Relancer un job de configuration de base de données** (par exemple après un changement de mot de passe manuel) en le recréant à partir de sa définition :

   ```bash
   kubectl get job "$SERVICE-db-create" -n "$NS" -o json \
     | python3 -c "import json,sys; j=json.load(sys.stdin); m=j['metadata']; [m.pop(k,None) for k in ('uid','resourceVersion','creationTimestamp','managedFields','ownerReferences')]; m['name']+='-rerun'; s=j['spec']; s.pop('selector',None); s['template']['metadata'].get('labels',{}).pop('controller-uid',None); s['template']['metadata'].get('labels',{}).pop('batch.kubernetes.io/controller-uid',None); j.pop('status',None); print(json.dumps(j))" \
     | kubectl apply -f -
   kubectl logs -n "$NS" job/"$SERVICE"-db-create-rerun --all-containers | tail -5
   kubectl delete job "$SERVICE-db-create-rerun" -n "$NS"
   ```

7. **Inspecter la base de données** — l'instance partagée utilise une adresse IP privée, vérifiez-la donc depuis la vue de l'application elle-même plutôt qu'en vous connectant depuis votre poste de travail :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" -H "apikey: $API_KEY" "${URL}/instance/fetchInstances"   # 200 = database reachable
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Evolution API (LOG_LEVEL=ERROR, so mostly errors)
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="evolutionapi"` pour l'application seule, ou `severity>=ERROR` pour les échecs.

2. **Surveillance** — avec `support_users` configuré (Lab 2), ouvrez **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, et examinez **Alerting → Policies** (utilisation du processeur et de la mémoire, plus votre alerte du Lab 10) et **Tests de disponibilité** (Lab 10). La page **Kubernetes Engine → Workloads** affiche le processeur, la mémoire et le nombre de redémarrages par pod.

3. **Vue de l'équilibreur de charge** — une fois la passerelle (Gateway) active (Labs 19 à 21), **Network services → Load balancing** affiche le taux de requête, la latence et l'état des serveurs principaux (backend), et les décisions Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance observés lorsque ce module a été testé groupe par groupe sur un projet en direct.

- **L'apply a réussi mais il n'y pas de charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son état en empruntant l'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Les versions précédentes considéraient cela comme « aucun cluster » et ignoraient chaque ressource Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan (fail the plan)** avec la mention *"Cluster '…' was discovered … but its status could not be read"* et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'attribution de l'emprunt d'identité ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` correspond à une **interruption par sonde**, et non à une insuffisance de mémoire (qui signale `OOMKilled`). Vérifiez que le chemin de la sonde renvoie un 200 littéral au niveau du pod (Tâche 2, étape 3).
- **Le pod ne devient jamais Ready ou `/instance/fetchInstances` renvoie 500 :** le serveur n'écoute pas tant que Prisma ne s'est pas connecté, un problème de base de données se manifeste donc par l'échec d'une sonde de démarrage. Lisez `kubectl logs … -c "$APP" | grep -E "cloud-entrypoint|Prisma|WARNING"`, vérifiez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Avec la segmentation réseau activée (Lab 6), vérifiez la règle Cloud SQL de la NetworkPolicy. Après une rotation de mot de passe, redémarrez les pods (Lab 16).
- **Le job d'initialisation (init job) a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` renvoie `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendance de plus de quatre niveaux fait échouer le plan plutôt que de ne pas s'exécuter silencieusement.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (Lab 8 ; augmentez le quota ou utilisez des suffixes de mémoire binaires), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez) ou `FailedScaleUp` (quota de processeur du projet — réduisez la taille d'autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'adresse IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La passerelle (Gateway) renvoie 503 / 404 / pas de TLS :** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du pod — la vérification de santé de la passerelle nécessite un `200` littéral, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'est pas informatif ; fiez-vous à la réponse HTTP transitant par l'équilibreur de charge (LB).
- **Un paramètre a été appliqué ("applied") mais rien n'a changé :** consultez la section *Watch out for* du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (uniquement à la création), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (sans effet sur un socle) et les clés d'objet mal orthographiées (supprimées silencieusement).
- **La mise à jour du StatefulSet échoue avec "Missing Resource Identity After Update" :** un bug du fournisseur. Relancez **Update** sans modification ; lors des tests, la deuxième exécution est allée au bout dans les deux cas.
- **Échec de la construction ou de la mise en miroir de l'image :** consultez **Cloud Build → History** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / de permission provenant de l'application :** le pod s'exécute en tant que compte de service Kubernetes lié par Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce compte de service `secretAccessor` (le module s'en charge pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (RAD oublie ainsi le déploiement). Cela supprime tout ce que le module a créé : la charge de travail Kubernetes
et l'espace de noms, la base de données et l'utilisateur, les secrets Secret Manager, les buckets GCS,
les jobs Kubernetes, la passerelle et les IP statiques, la stratégie Cloud Armor ainsi que les objets de surveillance. Les ressources appartenant à **Services_GCP**
(le VPC, le cluster GKE, le Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne sont
pas supprimées ici.

**Ce que les labs de fonctionnalités laissent derrière eux — à supprimer vous-même :**

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées ou inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 18 | Votre bucket SQL étagé (staged) | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les chez votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lors de la suppression de la passerelle |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; stratégie de projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son équilibreur de charge ; si la suppression échoue sur une adresse encore utilisée, patientez et réessayez.

---

### Notes spécifiques à Evolution API pour les tâches 3 à 6 {#evolution-api-specific-notes-for-tasks-36}

- **Coût.** Un pod à 2 vCPU / 4 GiB s'exécute en continu, par conception (Lab 4) ; Autopilot facture ses
  requêtes. Il n'existe aucun moyen pris en charge de le mettre en veille sans perdre chaque session WhatsApp.
- **Chaque remplacement de pod déconnecte les sessions.** Les mises à jour, les mises niveau de nœuds et `rollout restart`
  arrêtent tous le pod unique en premier (Recreate, pas de PDB à un réplica). Planifiez les modifications pendant une période creuse.
- **`401` à chaque appel.** L'en-tête `apikey` ne correspond pas au secret de la clé API. La clé est
  générée une seule fois et conservée ; elle ne change que si le secret est recréé (par exemple après une suppression
  et un redéploiement), ce qui rompt également toutes les intégrations utilisant l'ancienne clé.
- **La passerelle `503` juste après un remplacement de pod** correspond à l'équilibreur de charge qui réenregistre le nouveau
  backend ; cela s'est résolu de soi-même lors d'une nouvelle tentative lors de la session du 2026-09-11. Vérifiez le pod directement via un
  transfert de port (port-forward) avant de suspecter l'application.
- **`SERVER_URL` semble non défini dans `kubectl exec`.** Il est exporté uniquement dans le processus du serveur par
  le point d'entrée (entrypoint) ; lisez-le dans le journal de démarrage (tâche 2).
- **Les webhooks n'arrivent jamais** lorsque la segmentation réseau est activée (Lab 6) : seul le port sortant 443 est
  autorisé vers des adresses arbitraires.
- **Suppression (tear-down).** La suppression du déploiement supprime la base de données d'Evolution API — chaque instance,
  session, contact et message stocké — ainsi que le secret de la clé API. Exportez d'abord la base de données si vous
  avez besoin de l'un de ces éléments (Lab 17). Les téléphones appariés affichent l'appareil lié comme déconnecté par la suite.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL vers la documentation du module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Répertorie les autres modules de la plateforme qui doivent être déployés avant celui-ci. |
| `requires_services` | voir `variables.tf` | **Non** | Mappage explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit ce mappage (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent les noms de variables booléennes de Services_GCP en mode 1:1. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Spécifie les services du module. |
| `credit_cost` | voir `300` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. |
| `require_credit_purchases` | voir `false` | **Non** | Applique une vérification du solde de crédits avant le déploiement. |
| `enable_purge` | voir `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | voir `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | voir `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. Lorsque la valeur est vraie (true), le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | voir `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. |
| `technical_support_users` | voir `[]` | **Non** | Liste des utilisateurs responsables de fournir un support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `container_build_config` | voir `variables.tf` | Oui | Dockerfile/Context pour les builds personnalisés. Non référencé — contrôlé par le module Common. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé pour créer les ressources. |
| `impersonation_service_account` | voir `""` | Oui | Compte de service à emprunter (impersonate) lors de l'appel des API GCP depuis des scripts shell. |
| `network_name` | voir `""` | Oui | Nom du réseau VPC. Laissez vide pour une découverte automatique. Non référencé dans ce module. |
| `gke_cluster_selection_mode` | voir `"primary"` | Oui | Stratégie de choix du cluster cible. Non référencé dans ce module. |
| `quota_max_pods` | voir `""` | Oui | Nombre maximal de pods autorisés dans l'espace de noms. Non référencé dans ce module. |
| `quota_max_services` | voir `""` | Oui | Nombre maximal de Services Kubernetes dans l'espace de noms. Non référencé dans ce module. |
| `quota_max_pvcs` | voir `""` | Oui | Nombre maximal de PVC dans l'espace de noms. Non référencé dans ce module. |
| `sql_instance_name` | voir `""` | **Non** | Nom d'une instance Cloud SQL existante. Laissez vide pour une découverte automatique. Non référencé dans ce module. |
| `sql_instance_base_name` | voir `"app-sql"` | Oui | Nom de base pour l'instance Cloud SQL intégrée (inline). Non référencé dans ce module. |
| `prereq_gke_subnet_cidr` | voir `"10.201.0.0/24"` | **Non** | CIDR pour le sous-réseau GKE intégré (inline). Non référencé dans ce module. |
| `binauthz_evaluation_mode` | voir `"ALWAYS_ALLOW"` | Oui | Mode d'application pour Binary Authorization. Non référencé dans ce module. |
| `backup_file` | voir `"backup.sql"` | Oui | Nom du fichier à importer, dans le bucket de sauvegardes. Lu uniquement lorsque `enable_backup_import = true`. |
| `explicit_secret_values` | voir `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les Secrets Kubernetes. Non référencé dans ce module. |
| `scripts_dir` | voir `""` | Oui | Chemin d'accès au répertoire des scripts. Dérivé de module.evolutionapi_app.path et transmis au module socle (foundation). |
| `ingress_settings` | voir `"all"` | Oui | Paramètres d'entrée (ingress). Non référencé — l'ingress GKE est géré par enable_custom_domain. |
| `vpc_egress_setting` | voir `"PRIVATE_RANGES_ONLY"` | Oui | Paramètre de sortie (egress) VPC. Non référencé dans les modules GKE. |
| `display_name` | voir `"Evolution API"` | Oui | Nom d'affichage explicite. Non référencé dans ce module GKE. |
| `description` | voir `variables.tf` | Oui | Description de l'application. Non référencé dans ce module GKE. |
| `cloud_sql_proxy_version` | voir `"2-alpine"` | Oui | Tag de l'image du proxy sidecar (mise en miroir dans Artifact Registry). |
| `gateway_backend_stage` | voir `"dev"` | Oui | Étape Cloud Deploy dont le Service est ciblé par le HTTPRoute de la passerelle. Une seule étape est desservie par la passerelle à la fois. La valeur par défaut 'dev' est l'étape que Terraform provisionne toujours lors du premier apply. Ignoré lorsque enable_cloud_deploy est faux (false). (par ex., 'dev', 'staging', 'prod') |
| `job_execution_wait_timeout` | voir `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job de configuration de la base de données (db-create) se termine avant d'avorter, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de se suspendre jusqu'au délai d'attente externe du build. Définissez cette valeur au moins sur le temps d'exécution propre au job plus une marge. |
| `prereq_subnet_cidr_override` | voir `""` | **Non** | Remplacement de sous-réseau VPC intégré (inline). Intégré (inline) uniquement. |
| `prereq_gke_pod_cidr_override` | voir `""` | **Non** | Remplacement de plage de pods du cluster intégré (inline). Intégré (inline) uniquement. |
| `prereq_gke_service_cidr_override` | voir `""` | **Non** | Remplacement de plage de services du cluster intégré (inline). Intégré (inline) uniquement ; les trois remplacements doivent être définis ensemble (vérification au moment du plan). |
| `service_port` | `80` | Oui | Port exposé sur le Service Kubernetes (le port auquel les clients se connectent). Par défaut à 80 pour les applications HTTP standard. Définissez-le pour correspondre au port natif de l'application lorsque les clients doivent se connecter sur ce port spécifique. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le Service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reflète la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc le définir n'a aucun effet ici. Par défaut à une liste vide, ce qui génère exactement le même Service que ce module générait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré (inline). Intégré (inline) uniquement. |
| `job_active_deadline_seconds` | voir `3600` | Oui | Budget de temps réel (wall-clock budget) pour un Job Kubernetes, mesuré à partir de la CRÉATION DU JOB et non du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, le premier job après une période d'inactivité attend donc qu'un nœud soit approvisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le Socle (Foundation) ; main.tf ne le transmet pas, donc la valeur par défaut propre à App_GKE s'applique — le même modèle inerte que job_execution_wait_timeout. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Acheminez les alertes de surveillance vers les personnes concernées et apposez des labels d'attribution des coûts sur chaque ressource, puis consultez le tableau de bord et les alertes qui s'affichent |
| Lab 3 — Identité de l'application | Renommez ce que les opérateurs voient (tableau de bord, descriptions) sans toucher aux noms des ressources, et comprenez quels champs d'identité sont immuables |
| Lab 4 — Runtime et passage à l'échelle | Découvrez pourquoi Evolution API exécute exactement un réplica (pod), modifiez sa taille et observez le remplacement du réplica, et rencontrez la protection du VPA |
| Lab 5 — Variables d'environnement et secrets | Injectez de la configuration simple et des secrets de Secret Manager dans le réplica, et observez la conversion automatique des valeurs ayant l'apparence d'identifiants en un Secret Kubernetes |
| Lab 6 — Backend GKE et cluster | Isolez l'espace de noms d'Evolution API à l'aide d'une NetworkPolicy et ajustez les délais d'arrêt et de déploiement progressif, tout en maintenant le fonctionnement de la base de données et des chemins du Gateway |
| Lab 7 — StatefulSet / PVC | Convertissez la charge de travail en un StatefulSet doté d'un disque persistant par réplica et **prouvez** la persistance grâce à un cycle écriture–redémarrage–lecture |
| Lab 8 — Quota de ressources | Plafonnez la consommation de l'espace de noms avec un ResourceQuota dimensionné de manière à ce que les mises à jour progressives continuent de fonctionner |
| Lab 9 — Fiabilité | Maintenez l'application disponible pendant les mises à niveau de nœuds à l'aide d'un PodDisruptionBudget et répartissez les répliques entre les zones |
| Lab 10 — Observabilité | Ajustez les sondes de démarrage, de vivacité et de disponibilité (readiness) (qui pilotent également la vérification de santé du Gateway), et ajoutez un test de disponibilité et une alerte personnalisée |
| Lab 11 — Automatisation des charges de travail | Exécutez des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application joint via une URL injectée |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la règle ; parcourez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — Stockage NFS | Déplacez le montage NFS partagé, prouvez que les fichiers survivent à un redémarrage, et comprenez pourquoi NFS est également ce qui fournit Redis |
| Lab 14 — Cloud Storage | Provisionnez un bucket, montez-le dans le réplica avec GCS Fuse, écrivez dedans en tant qu'utilisateur applicatif non root, et chiffrez-le avec une clé CMEK |
| Lab 15 — Cache Redis | Découvrez quelles variables Redis atteignent Evolution API, comment son point d'entrée les transforme en `CACHE_REDIS_URI`, et pourquoi Redis ne peut pas être désactivé ici |
| Lab 16 — Backend de base de données | Découvrez quels paramètres de base de données sont actifs, ajoutez une extension PostgreSQL et exécutez une rotation automatique de mot de passe de bout en bout |
| Lab 17 — Sauvegarde et maintenance | Planifiez le CronJob d'export de la base de données, exécutez une sauvegarde à la demande, et découvrez quel fichier une restauration lit réellement |
| Lab 18 — Scripts SQL personnalisés | Exécutez vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données de l'application |
| Lab 19 — Accès et mise en réseau | Placez l'application derrière l'équilibreur de charge Gateway API avec un certificat HTTPS `nip.io` sans configuration (ou votre propre domaine) et contrôlez son adresse IP statique |
| Lab 20 — Identity-Aware Proxy | Exigez une connexion Google devant l'application avec IAP |
| Lab 21 — Cloud Armor et CDN | Attachez un WAF Cloud Armor qui bloque les injections SQL et les attaques XSS et limite le taux de requêtes, et découvrez ce que fait et ne fait pas `enable_cdn` |
| Lab 22 — VPC Service Controls et journalisation d'audit | Activez la journalisation d'audit du projet ; parcourez un périmètre VPC Service Controls en mode simulation (dry-run) |
