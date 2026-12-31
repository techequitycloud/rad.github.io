---
title: "Qdrant on Cloud Run — Guide de lab"
description: "Lab pratique : déployer Qdrant sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---
<!-- translated-from: docs/labs/Qdrant_CloudRun.md @ ce7fdd13 sha256:240c62a475a7 -->

# Qdrant on Cloud Run — Guide de lab {#qdrant-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Qdrant_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 30 à 45 minutes, dont une grande partie d'attente pour le build de l'image et le premier déploiement ; chaque lab de fonctionnalité 20 à 45 minutes ; l'ensemble du lab de bout en bout environ 6 heures.

Qdrant est une base de données vectorielle open-source et un moteur de recherche par similarité : les applications stockent des embeddings avec des charges utiles JSON dans des *collections* nommées et les interrogent par similarité vectorielle via une API REST, ce qui en fait un backend courant pour la génération augmentée par récupération (RAG) et la recherche sémantique. Il propose également un petit tableau de bord web sur `/dashboard`. Le module **Qdrant on Cloud Run** crée une image wrapper légère avec Cloud Build (`FROM qdrant/qdrant:<application_version>`, par défaut `latest`, ce qui correspond à la version épinglée `v1.21.0` ; aucun autre changement) et l'exécute en tant que service Cloud Run écoutant sur le port **6333**, avec exactement une instance maintenue active (`min_instance_count = 1`, `max_instance_count = 1`). gRPC (6334) n'est délibérément pas activé, car Cloud Run n'expose qu'un seul port. Qdrant conserve chaque collection sous **`/qdrant/storage`**, que le module monte à partir d'un bucket Cloud Storage, `gcs-<service>-storage`, avec GCS Fuse. Il n'y a **pas de base de données Cloud SQL** (`database_type = "NONE"`), pas de proxy, pas de job d'initialisation, pas de Redis et, par défaut, aucun secret. Les éléments spécifiques à Qdrant (le Dockerfile wrapper, le port, `QDRANT__STORAGE__STORAGE_PATH` et `QDRANT__SERVICE__HTTP_PORT`, les sondes `/readyz` et `/livez`, le montage de bucket `storage` et la clé API optionnelle) proviennent de la configuration d'application Qdrant partagée (`Qdrant_Common`) ; tout le reste — mise en réseau, jobs, sécurité et surveillance — provient du socle App_CloudRun.

**Qdrant s'oppose à ce mode de stockage.** À chaque démarrage, Qdrant vérifie le système de fichiers sous son chemin de stockage et journalise, au niveau ERROR, *"Filesystem check failed for storage path /qdrant/storage. Details: FUSE filesystems may cause data corruption due to caching issues"* — puis démarre quand même. Il qualifie le NFS de la même manière (*"NFS may cause data corruption due to inconsistent file locking"*). Cloud Run ne disposant d'aucun périphérique de bloc, **sur Cloud Run, il n'existe pas de stockage persistant approuvé par l'éditeur pour Qdrant** : le module maintient délibérément GCS FUSE comme valeur par défaut, les données ont survécu à un redémarrage lors d'un test précédent, et la solution durable pour les données que vous ne pouvez pas reconstruire est la variante GKE (`Qdrant_GKE`), qui utilise un disque de bloc. Considérez les collections sur cette variante comme reconstructibles à partir de leurs documents source et conservez des instantanés (lab 7).

**Le service est interne par défaut** (`ingress_settings = "internal"`) : seuls les appelants situés à l'intérieur du VPC du projet peuvent l'atteindre, et une requête provenant de votre station de travail renvoie l'erreur 404 de Google. Qdrant ne dispose d'aucun système d'authentification sauf si `enable_api_key = true`, ce qui fait que ce guide vérifie l'intégrité en lisant la disponibilité (readiness) de la révision (sa sonde de démarrage appelle `/readyz`) et, lorsqu'un lab doit appeler l'API, depuis une petite VM située à l'intérieur du VPC (tâche 2, optionnelle).

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités de recherche de Qdrant. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (Tâches 1 à 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier. Tout le monde réalise cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables du formulaire de déploiement, numéroté par groupe (lab 4 = groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son temps, son coût et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière. Deux groupes (SQL personnalisé, base de données) n'ont aucune action à réaliser car il n'y a pas de base de données ; leurs labs en expliquent la raison. Le groupe de sauvegarde copie le bucket de Qdrant au lieu d'une base de données.
- **Partie 3 — Exploitation, observabilité, dépannage, suppression (Tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été conçu à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *Vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous saurez faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Qdrant avec les valeurs par défaut, confirmer que sa révision est Ready et identifier chaque ressource créée | 30 à 45 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter Qdrant sous son propre compte de service au lieu de celui partagé par le tenant | 20 à 25 min | Non | Cloisonnement uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Définir le nom d'affichage et la description, activer la clé API de Qdrant et modifier `application_version` pour tracer la nouvelle image et la nouvelle révision | 20 à 30 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le CPU et la mémoire, et comprendre pourquoi Qdrant reste sur une seule instance et une seule révision | 25 à 35 min | Oui (instance toujours active) | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Comprendre pourquoi Qdrant est strictement interne, observer le module refuser l'entrée publique sans clé API et choisir le mode de sortie (egress) | 15 à 30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et issues de Secret Manager, observer une variable nommée d'après un identifiant de secret être automatiquement déplacée vers Secret Manager, et étiqueter/annoter le service | 20 à 30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Voir ce que la sauvegarde planifiée copie lorsqu'il n'y a pas de base de données, comprendre l'impact du paramètre de rétention et protéger les collections avec des instantanés Qdrant | 15 min | Faible | Un bucket personnel |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40 min ou plus (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Voir le plan refuser les scripts SQL personnalisés sur un module sans base de données, et identifier ce que sélectionnent les champs du serveur NFS dans ce groupe | 5 min | Non | Aucune |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS mondial et un WAF devant Qdrant — avec la clé API activée, ce que requiert le module | 30 à 45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS sous votre contrôle |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter des buckets et un montage GCS Fuse en plus de `/qdrant/storage`, prouver que les collections survivent à un redémarrage et observer ce que modifie `enable_nfs` | 25 à 35 min | Faible | Options CMEK : un anneau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Comprendre la configuration "sans base de données" de Qdrant et voir le plan refuser la rotation et le proxy Cloud SQL | 10 min | Non | Aucune |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter vos propres jobs d'initialisation chaînés et un job planifié qui rapporte la taille du bucket de stockage de Qdrant | 25 min | Faible | Aucune |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Ajuster les sondes `/readyz` et `/livez` de Qdrant, comprendre pourquoi le test de disponibilité (uptime check) nécessite un point de terminaison public, et ajouter une politique d'alerte personnalisée | 20 min | Faible | Aucune |
| [Lab 23](#lab-23--vpc-service-controls--audit-logging-group-23) | 23 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20 à 30 min | Oui (volume de logs) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Qdrant depuis la plateforme RAD, confirmer qu'il est sain sans l'exposer, et localiser chaque
  ressource qu'il provisionne.
- Expliquer où résident les données de Qdrant (le bucket `storage` sur `/qdrant/storage`), pourquoi Qdrant émet
  un avertissement à ce sujet, et quels paramètres peuvent les déplacer silencieusement.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en
  reconsultant le service déployé, le job, le bucket, le secret ou la politique.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Artifact Registry et les comptes de service partagés
  dont ce module dépend). Vous n'avez pas besoin de déployer ceci vous-même
  au préalable — la plateforme détecte automatiquement si le service existe déjà dans le
  projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée** et un quota de processeur Cloud Run régional suffisant pour
  une instance 1 vCPU toujours active.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tous les autres paramètres — y compris l'ensemble des labs de fonctionnalités — se modifient ensuite via **Mettre à jour** (Update) sur la page du déploiement après avoir coché **Activer le mode avancé** (Enable advanced mode), accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La Tâche 1 ajoute `SERVICE` et `SERVICE_URL` ; la Tâche 2 ajoute optionnellement `ZONE` et un assistant `vpccurl`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour en mode avancé.** Sur la page **Déploiements** (Deployments), ouvrez votre déploiement, cliquez sur **Mettre à jour** (Update), cochez **Activer le mode avancé** (Enable advanced mode) pour afficher tous les groupes, modifiez les entrées indiquées par le lab et validez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des logs en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms des variables.
- **Sécurité des mises à jour.** Les champs marqués comme sûrs pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. Modifier un champ **non marqué** déclenche un avertissement indiquant que la modification peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'*Étape 2 — Apply* du lab avant de confirmer. Lorsque l'option **Appliquer les mises à jour en toute sécurité** (Enforce Update Safe) du déploiement est activée, les champs non marqués sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet lors du plan est attendu et instructif.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade de la *planification* (plan) avec une erreur nommant la variable et rien n'est modifié — c'est le garde-fou qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis effectuez un **Retour arrière** (Revert) avant de démarrer le lab suivant — à moins qu'un lab n'indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace celle du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que les valeurs par défaut du formulaire. Les jobs et volumes intégrés du module sont conservés, sauf si vous attribuez le même nom à une nouvelle entrée.
- **Vérifier en relisant l'objet déployé.** Un apply réussi indique seulement que Terraform a terminé. Chaque étape de *vérification* (Verify) lit le service, le job, le bucket, le secret ou la politique en direct, ou teste l'endpoint. Les tests de groupe sur ce module ont révélé que plusieurs paramètres s'appliquaient proprement sans aucun effet ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais dans le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[Annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Catalogue de solutions → Modules RAD** (Solutions → Solution Catalog → RAD modules) dans la navigation supérieure de la plateforme RAD, ouvrez **Qdrant (Cloud Run)** dans la liste des **Modules de plateforme** (Platform Modules), et choisissez **Formulaire de configuration** (Configuration Form) sous *Comment souhaitez-vous configurer ce déploiement ?* (le formulaire s'ouvre sur l'**Assistant conversationnel** [Conversational Assistant] si vous disposez de crédits achetés ou si vous êtes partenaire ou administrateur). Configurez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Déployer le module** (Deploy Module). Examinez le coût estimé dans la boîte de dialogue **Confirmation du déploiement** (Deployment Confirmation) et cliquez sur **Soumettre** (Submit) (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirmer** [Confirm]). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme compile l'image conteneur avec Cloud Build (`FROM qdrant/qdrant:v1.21.0` avec le
   paramètre par défaut `application_version`), crée le bucket de stockage et démarre le service. Il n'y a pas
   de base de données, pas de job d'initialisation et pas de secret. Les premiers déploiements prennent environ **15 à 30 minutes**,
   la majeure partie de ce temps étant consacrée à la construction de l'image.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent
   de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~qdrant" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"
   ```

La ligne de base avec les valeurs par défaut : 1 vCPU / 1 Go (à partir de `cpu_limit` / `memory_limit`), processeur basé sur les requêtes
(le `cpu_always_allocated = false` du socle, que ce module n'expose pas), exactement une
instance (`min = max = 1`), gen2, trafic entrant `internal`, trafic sortant `PRIVATE_RANGES_ONLY`, pas de base de données
(`database_type = "NONE"`), pas de NFS, Redis désactivé de force, clé API désactivée, et deux buckets :
`gcs-$SERVICE-storage` (ajouté par la configuration Qdrant et monté sur `/qdrant/storage`) et
`gcs-$SERVICE-backups` (toujours créé par le socle ; le job de sauvegarde des fichiers copie le
bucket de stockage vers celui-ci, Lab 7).

Paramètres du groupe 1 (affichés dans le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | ID du projet Google Cloud dans lequel toutes les ressources du module sont déployées (par ex., 'my-project-123'). |
| `tenant_id` | `"demo"` | **Non** | Identifiant de tenant utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter entre 1 et 7 caractères alphanumériques minuscules, sans tiret (par ex., prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service de GCP. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par ex., 'us-central1'). Utilisée comme solution de repli lorsque la découverte réseau ne peut pas déterminer la région. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que la révision est prête (Ready). Sa sonde de démarrage est une requête HTTP `GET /readyz` sur le port 6333, par conséquent une
   révision prête signifie que Qdrant lui-même a répondu :

   ```bash
   ready() {
     gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
       --format="value(status.latestCreatedRevisionName,status.latestReadyRevisionName,status.conditions[0].type,status.conditions[0].status)"
   }
   ready     # expect the same revision name twice, then: Ready  True
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
     | grep -E "ingress:|path: /readyz|path: /livez|containerPort"
   ```

   Attendez-vous à `run.googleapis.com/ingress: internal`, la sonde de démarrage sur `/readyz`, la sonde de vivacité sur
   `/livez` et `containerPort: 6333`. *C'est ainsi que la ligne de base a été vérifiée : prête derrière un trafic entrant
   interne.*

2. Observez le trafic entrant interne vous refuser l'accès — c'est le comportement attendu :

   ```bash
   curl -s "$SERVICE_URL/readyz" | grep -o "<title>[^<]*</title>"
   ```

   La requête n'atteint jamais Qdrant ; le frontal de Google répond par une page 404. Ne « corrigez » **pas**
   ce comportement en configurant `ingress_settings = "all"` — cela publierait une base de données vectorielle non authentifiée, et
   le module le refuse au moment de la planification (plan) à moins que la clé API ne soit activée (Lab 5).

3. Vérifiez les paramètres transmis à Qdrant par le câblage de démarrage :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; s=json.load(sys.stdin)['spec']['template']['spec']; c=s['containers'][0]; \
   print({x['name']: x.get('value', '<secret>') for x in c['env'] if x['name'].startswith('QDRANT')}); \
   print([(m['name'], m['mountPath']) for m in c.get('volumeMounts', [])]); \
   print([(v['name'], v.get('csi', {}).get('volumeAttributes', {}).get('bucketName')) for v in s.get('volumes', [])])"
   ```

   Attendu : `QDRANT__STORAGE__STORAGE_PATH = /qdrant/storage`, `QDRANT__SERVICE__HTTP_PORT = 6333`
   (pas de `QDRANT__SERVICE__API_KEY` — la clé est désactivée), et un volume monté sur `/qdrant/storage`
   dont le bucket est `gcs-$SERVICE-storage`. Le socle injecte également des espaces réservés `DB_*` et
   `CLOUDRUN_SERVICE_URL` dans chaque service ; Qdrant ne les lit pas.

4. **Lisez le verdict de Qdrant sur son stockage** — la seule vérification de ce guide que vous pouvez exécuter sans
   accéder à l'API :

   ```bash
   gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$SERVICE\" AND textPayload:\"Filesystem check\"" \
     --project="$PROJECT" --limit=5 --freshness=1d --format="value(timestamp,textPayload)"
   ```

   Attendez-vous à voir l'avertissement FUSE une fois par démarrage d'instance. Ce n'est pas un échec de déploiement ; c'est Qdrant
   qui indique que ses données se trouvent sur un stockage qu'il ne connaît pas. *Observé sur Qdrant le 10/09/2026.*

5. Voyez où Qdrant écrit. Le bucket *est* le répertoire `/qdrant/storage` :

   ```bash
   gcloud storage ls -r "gs://gcs-$SERVICE-storage/" | head -20
   ```

   Après le premier démarrage, vous devriez voir la structure de stockage de Qdrant, et dès qu'une collection existe, un
   répertoire correspondant sous `collections/`.

6. **Facultatif — appeler l'API depuis l'intérieur du VPC.** Chaque étape ultérieure nécessitant l'API utilise cet
   assistant. Il requiert l'accès privé Google (Private Google Access) sur le sous-réseau (afin qu'une VM sans adresse externe puisse
   atteindre `run.app`) et une règle de pare-feu qui autorise la plage de transfert TCP d'IAP
   (`35.235.240.0/20`, port 22). *Ne fait pas partie des tests précédents ; les commandes découlent de
   la configuration réseau du module et n'ont pas été exécutées sur Qdrant.*

   ```bash
   gcloud compute networks subnets list --project="$PROJECT" --filter="region:$REGION" \
     --format="table(name,network.basename(),ipCidrRange,privateIpGoogleAccess)"
   export ZONE="$REGION-b"; SUBNET="<subnet-name-from-the-list>"
   gcloud compute instances create qdrant-lab-client --project="$PROJECT" --zone="$ZONE" \
     --subnet="$SUBNET" --no-address --machine-type=e2-micro \
     --image-family=debian-12 --image-project=debian-cloud
   vpccurl() { gcloud compute ssh qdrant-lab-client --project="$PROJECT" --zone="$ZONE" \
     --tunnel-through-iap --command="curl -s $*"; }
   vpccurl "$SERVICE_URL/readyz"
   vpccurl "$SERVICE_URL/"            # Qdrant's title and version as JSON
   ```

   Supprimez la VM lorsque vous en avez terminé avec les labs (Tâche 6).

Il n'y a rien à configurer pour la connexion : Qdrant ne gère pas de comptes, seulement la clé API optionnelle (Lab 3).
Les clients — votre application, ou les bibliothèques clientes Python et JavaScript de Qdrant — se connectent à
`$SERVICE_URL` via HTTPS depuis l'intérieur du VPC.

Ce que la ligne de base a provisionné, en un coup d'œil :

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"   # $SERVICE-files-export (the backup job, Lab 7)
gcloud secrets list --project="$PROJECT" --filter="name~qdrant-api-key" --format="value(name.basename())"                     # none
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"                               # storage, backups
```

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter Qdrant avec son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des labels · faire passer l'identité d'exécution à un compte de service dédié · découvrir comment fonctionne la barrière optionnelle IAM-deny (refus IAM) et pourquoi elle nécessite un accès au niveau de l'organisation.
**Temps :** 20 à 25 min · **Coût :** nul · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) ; le propriétaire (Owner) d'un seul projet ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Adresses e-mail des utilisateurs disposant d'un accès IAM et recevant les notifications d'alerte de surveillance. (ex. : ['admin@example.com']) |
| `resource_labels` | `{}` | Yes | Labels sous forme de paires clé-valeur appliqués à toutes les ressources. (ex. : &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **No** | Exécute cette application sous son PROPRE compte de service (cet ID de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé du tenant cloudrun-sa-&lt;tenant>. Le compte dédié ne reçoit que les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux propres secrets, buckets et jobs de cette application, afin qu'il ne puisse pas lire les secrets des autres applications et vice-versa. À utiliser pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Le changement de compte sur un déploiement en cours d'exécution peut perturber une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **No** | Isole cette application au sein d'un projet partagé : ses secrets, buckets, services et jobs sont étiquetés, et une politique de refus IAM (IAM deny) permet uniquement à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé du tenant perd son accès à l'échelle du projet sur ces ressources. Nécessite dedicated_service_account_id. Le déployeur a besoin des rôles roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Adresses e-mail des personnes autorisées à accéder aux ressources protégées de cette application lorsque fence_enabled est activé : la personne qui effectue le déploiement et les administrateurs de secours (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                       # alerts + project access
resource_labels              = { environment = "lab", team = "search" } # lowercase keys/values
dedicated_service_account_id = "qdrant-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles liaisons IAM et à la création du compte dédié (lors de la première utilisation), à des canaux de notification et des politiques d'alerte, à des modifications de labels sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: qdrant-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~qdrant-lab-sa@" --format="value(bindings.role)"

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Qdrant still starts under the new identity: the new revision is Ready, so it could mount /qdrant/storage
ready
```

Le nouveau compte doit être capable de lire et d'écrire dans le bucket de stockage ; l'obtention d'une révision Ready est le premier signe que c'est le cas, et l'apparition d'une nouvelle collection sous `gs://gcs-$SERVICE-storage/collections/` (machine virtuelle de la tâche 2) le prouve.

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé du tenant : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dessert toutes les applications du tenant ; le compte dédié est limité à cette application.
- **Barrière (guide de lecture seule si vous ne disposez pas des rôles d'organisation).** Avec `fence_enabled = true`, le plan sonde d'abord les permissions de l'identité qui effectue le déploiement ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message indiquant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principals à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup redirige le service et tous les jobs ; effectuez cette opération au cours d'une période creuse. Vider ce champ replace Qdrant sur le compte partagé.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (il est lié au cycle de vie de l'application) ; ce n'est pas le cas du compte partagé du tenant.
- `support_users` correspond à de véritables attributions IAM sur le projet, et non pas de simples destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

Le retour en arrière (revert) du compte crée une nouvelle révision s'exécutant sous le compte partagé ; le compte dédié est supprimé lors du apply.

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et la description de Qdrant, activer sa clé API et suivre un changement de version jusqu'à l'obtention d'une nouvelle image et d'une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · activer `enable_api_key` et consulter le secret ainsi créé · modifier `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Temps :** 20 à 30 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** choisissez un tag de version Qdrant dans la liste des tags de l'image `qdrant/qdrant`.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"qdrant"` | **No** | Identifiant interne du service Qdrant. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. Doit commencer par une lettre et comporter entre 1 et 20 caractères alphanumériques minuscules ou tirets. (ex. : 'qdrant', 'qdrant-prod') |
| `application_display_name` | `"Qdrant Vector Database"` | Yes | Nom lisible par l'homme affiché dans l'interface utilisateur de la plateforme et la console Cloud Run. (ex. : 'Qdrant Vector Database') |
| `description` | voir `variables.tf` | Yes | Brève description de l'objectif du déploiement. (ex. : 'Qdrant Vector Database for AI applications') |
| `application_version` | `"latest"` | Yes | Tag de version de l'image Docker Qdrant. Utilisez 'latest' pour la version la plus récente ou épinglez une version spécifique. (ex. : 'latest', 'v1.9.0') |
| `enable_api_key` | `false` | **No** | Génère une clé API aléatoire et la stocke dans Secret Manager. Lorsque cette option est activée, Qdrant démarre avec QDRANT__SERVICE__API_KEY, de sorte que tous les appels REST et gRPC requièrent la clé. Recommandé pour tout déploiement accessible en dehors du VPC du service. |

**Ce qui s'applique ici.** `application_display_name` et `description` atteignent le service via la configuration Qdrant, qui les transmet au socle. `application_version` est le tag de l'image amont à partir de laquelle le wrapper est buildé `FROM` ; la valeur par défaut `latest` désigne la version épinglée `v1.21.0`, de sorte qu'un nouveau build ne modifie pas la version. **`enable_api_key`** (non sécurisé pour la mise à jour) est le champ spécifique au module : il génère une clé aléatoire de 32 caractères dans Secret Manager en tant que `secret-<service-prefix>-qdrant-api-key` et l'injecte dans le service sous la forme `QDRANT__SERVICE__API_KEY`, qui est une référence Secret Manager. Qdrant exige alors la clé dans un en-tête `api-key` pour chaque appel REST. Sans cela, le module refuse tout paramètre rendant Qdrant accessible depuis Internet (Lab 5).

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Qdrant (lab)"                          # free text, safe to change any time
description              = "Vector store for the lab's RAG pipeline" # passed to the foundation
enable_api_key           = true                                    # not update-safe
application_version      = "<a-newer-qdrant-release-tag>"          # newer than v1.21.0 — forces a new build + revision
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour** (Update) avec le mode avancé. Le secret de la clé et sa version sont créés, le changement de version déclenche Cloud Build (~3 à 5 min) et crée une nouvelle révision ; les champs de nom mettent à jour le service en place. Le bucket de stockage n'est pas touché.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module. La clé API relève du *code uniquement*.

```bash
# Image tag follows application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # …/qdrant:<your tag> (or its digest)

# The key secret and the variable it adds
gcloud secrets list --project="$PROJECT" --filter="name~qdrant-api-key" --format="value(name.basename())"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 QDRANT__SERVICE__API_KEY   # a secretKeyRef

# The build that produced it, and the new revision
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
ready
```

Si vous avez créé la machine virtuelle de la tâche 2, vérifiez que la clé est bien appliquée (*non mesuré sur Qdrant*) :

```bash
QKEY=$(gcloud secrets versions access latest --project="$PROJECT" \
  --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~qdrant-api-key" --format="value(name.basename())" --limit=1)")
vpccurl -o /dev/null -w "%{http_code}" "$SERVICE_URL/collections"                  # expect 401
vpccurl -H "'api-key: $QKEY'" "$SERVICE_URL/collections"                           # expect the collection list
```

Le fait que la révision reste à l'état Ready montre que les chemins des sondes répondent toujours sans la clé. La nouvelle révision utilise le bucket existant, de sorte que les collections écrites par la version précédente sont toujours présentes.

#### Pour aller plus loin {#explore-further-1}

- Lisez le **digest** de l'image à partir de la révision pour savoir exactement ce qui s'exécute (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Réappliquez (re-apply) avec la *même* version : aucun nouveau build ni aucune nouvelle révision n'est créé.

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ou `tenant_id`) après le premier déploiement.** Tous deux sont intégrés dans le nom de chaque ressource, y compris le bucket de stockage ; un changement crée un tout nouveau service doté d'un bucket **vide** et détruit l'ancien bucket avec ses collections.
- Ne passez pas à une version de Qdrant **plus ancienne** que celle qui a écrit le stockage : Qdrant met à niveau son format sur disque de manière unidirectionnelle et ne peut pas effectuer de retour arrière. Créez d'abord un snapshot (Lab 7).
- Désactiver `enable_api_key` supprime le secret ; le réactiver génère une **nouvelle** clé qui doit être transmise à tous les clients.

#### Rétablir {#revert-1}

Restaurez `application_display_name = "Qdrant Vector Database"` et la valeur par défaut `description`. Conservez `enable_api_key = true` si vous comptez suivre les Labs 5 ou 10. Conservez la version plus récente `application_version` : revenir à `latest` (`v1.21.0`) équivaudrait à rétrograder vers une version plus ancienne, ce que le format de stockage de Qdrant ne prend pas en charge.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner Qdrant, comprendre pourquoi il s'exécute avec exactement une seule instance, et déployer en toute sécurité avec un fractionnement du trafic.

**Vous allez :** augmenter le CPU/la mémoire · voir pourquoi le trafic n'est pas fractionné ici · voir quels champs du runtime sont modifiables à chaud et lesquels ne doivent pas changer.
**Temps :** 25–35 min · **Coût :** oui — la valeur par défaut maintient déjà une instance active (`min_instance_count = 1`) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Modifiable à chaud | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support (secrets, stockage, IAM) sans déployer Qdrant. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur. (ex. : '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. Qdrant charge les index vectoriels en mémoire ; dimensionnez cette valeur en fonction de vos collections. (ex. : '1Gi', '4Gi') |
| `min_instance_count` | `1` | Oui | Nombre minimal d'instances de conteneur Cloud Run à maintenir en vie. Définissez sur 1 ou plus pour éviter les démarrages à froid (cold starts) lors du chargement des index Qdrant. (ex. : 1) |
| `cpu_always_allocated` | `false` | Oui | Conserver le CPU entre les requêtes (facturation basée sur l'instance). Nécessaire pour les tâches effectuées par l'application sans requête : planificateurs, workers de files d'attente, jobs planifiés. Valeur par défaut `false` : CPU uniquement lors du traitement d'une requête, ce qui coûte moins cher. |
| `max_instance_count` | `1` | Oui | Nombre maximal d'instances de conteneur Cloud Run. Pour une instance unique de Qdrant, maintenez à 1 pour la cohérence des données. (ex. : 1) |
| `container_port` | `6333` | Oui | Port TCP sur lequel le conteneur Qdrant écoute. Cloud Run achemine le trafic HTTP entrant vers ce port. Par défaut : 6333 (API REST Qdrant). (ex. : 6333) |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé) pour les montages NFS et GCS Fuse. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pour une requête unique avant de renvoyer un délai d'attente (timeout) 504. Plage valide : 0–3600. (ex. : 300) |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource du service Cloud Run. (ex. &#123; "run.googleapis.com/ingress" = "internal" }) |
| `service_labels` | `{}` | Oui | Libellés personnalisés appliqués spécifiquement à la ressource du service Cloud Run. (ex. &#123; category = "production", tier = "database" }) |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image du conteneur Qdrant dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux (rate limits) de Docker Hub. |
| `traffic_split` | `[]` | Oui | Définit la répartition du trafic entre les révisions Cloud Run pour les déploiements canaris (canary) ou bleu-vert. La somme de toutes les entrées doit être exactement égale à 100. Laissez vide pour envoyer tout le trafic vers la dernière révision. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour HTTP/1.1 standard, ou 'h2c' pour HTTP/2 en clair (requis pour gRPC Qdrant). (ex. : 'http1' ou 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin de montage du socket Cloud SQL Auth Proxy. Non applicable — Qdrant n'utilise pas de base de données Cloud SQL. |

**Ce qui s'applique ici.** `cpu_limit` et `memory_limit` sont les champs de taille actifs : la configuration de Qdrant construit les ressources du conteneur à partir de ceux-ci (le Groupe 0 masqué `container_resources` n'est pas transmis par ce wrapper). Qdrant conserve ses index en mémoire, c'est pourquoi `memory_limit` est la valeur à dimensionner en fonction de vos collections ; gen2 impose également un plancher de 512Mi. `container_port` doit rester `6333`, le port sur lequel Qdrant est configuré pour écouter (`QDRANT__SERVICE__HTTP_PORT`). `min_instance_count = 1` maintient une instance chaude afin que les requêtes n'aient pas à attendre le chargement des collections depuis le bucket lors d'un démarrage à froid. `cpu_always_allocated` ne figure pas sur le formulaire de ce module ; la valeur par défaut du socle (fondée sur les requêtes) s'applique. `cloudsql_volume_mount_path` concerne une base de données que Qdrant ne possède pas. `enable_image_mirroring` n'a rien à mettre en miroir : l'image est toujours construite à partir du Dockerfile de la configuration de Qdrant.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit           = "2000m"   # 2 vCPU: faster indexing and queries
memory_limit        = "4Gi"     # Qdrant keeps its indexes in memory
min_instance_count  = 1
max_instance_count  = 1         # one writer on the storage bucket
timeout_seconds     = 600       # large batch upserts
service_labels      = { tier = "vector-db" }
service_annotations = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Une mise à jour sur place (in-place) du service et **une nouvelle révision**. Environ 3 à 5 minutes. Un petit conteneur supplémentaire, `rad-one-owner`, permet à un seul conteneur à la fois d'utiliser les données, de sorte que le nouveau Qdrant démarre une fois que l'ancien s'est arrêté et que le service ne répond pas pendant un court instant (environ 30 à 90 secondes).

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code du socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|timeoutSeconds|tier:|lab/owner"
ready
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 4Gi`, `minScale: '1'`, `maxScale: '1'`,
`timeoutSeconds: 600`, votre libellé et votre annotation, ainsi qu'une révision prête (Ready).

#### Pour aller plus loin {#explore-further-2}

- **Ne pas fractionner le trafic.** `traffic_split` est présent sur le formulaire, mais un seul conteneur à la fois peut utiliser le bucket de stockage, de sorte que deux révisions en cours de service ne fonctionnent pas sur ce module. Pour tester sa vérification au moment du plan (plan-time check) sans rien modifier, soumettez des entrées dont la somme n'est pas égale à 100 : le plan échoue.
- Essayez `min_instance_count = 2` avec `max_instance_count = 1` : le plan échoue lors de la vérification propre au module (*min must not exceed max*).

#### Points de vigilance {#watch-out-for-2}

- **Conserver `max_instance_count = 1`.** Ce module ne configure pas le mode distribué de Qdrant, et GCS FUSE ne gère pas le verrouillage partagé. Le verrou `rad-one-owner` limite le service à un seul conteneur même avec une valeur supérieure, donc l'augmenter n'apporte rien.
- `container_port` doit rester 6333 ; le modifier empêchera indéfiniment la nouvelle révision de devenir prête (Ready).
- `memory_limit` doit contenir l'index de chaque collection chargée ; un redémarrage pour insuffisance de mémoire (out-of-memory) annule les requêtes en cours et recharge tout depuis le bucket.

#### Rétablir {#revert-2}

```hcl
cpu_limit           = "1000m"
memory_limit        = "1Gi"
min_instance_count  = 1
max_instance_count  = 1
timeout_seconds     = 300
traffic_split       = []
service_labels      = {}
service_annotations = {}
```

La réversion crée une révision supplémentaire.

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** comprendre pourquoi Qdrant est livré avec un accès strictement interne, voir le module refuser de le publier sans clé API, et choisir la manière dont son trafic sortant quitte le VPC.

**Vous allez :** lire l'ingress et son code 404 spécifique · soumettre un ingress public sans clé et lire le refus · modifier le mode d'egress · lire (ou appliquer) l'IAP.
**Temps :** 15 min ; +15 min pour l'IAP · **Coût :** aucun · **Prérequis / configuration externe :** l'IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (API et services → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Modifiable à chaud | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"internal"` | Oui | Détermine quelles sources de trafic sont autorisées à atteindre le service Cloud Run. Utilisez 'internal' pour un accès réservé au cluster (recommandé pour les charges de travail de type base de données), 'all' pour un accès public via Internet, ou 'internal-and-cloud-load-balancing' lorsqu'il est placé derrière un équilibreur de charge (Load Balancer). |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Détermine quel trafic sortant est acheminé par le VPC. Utilisez 'PRIVATE_RANGES_ONLY' pour le trafic RFC 1918, ou 'ALL_TRAFFIC' pour un routage complet via le VPC. |
| `enable_iap` | `false` | **Non** | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés à accéder via IAP. (ex. : ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés à accéder via IAP. (ex. : ['group:engineering@example.com']) |

**Ce qui s'applique ici.** La valeur par défaut est déjà la plus restrictive : `ingress_settings =
"internal"`. Le module Qdrant ajoute sa propre vérification au moment du plan en plus de celle du socle (`Qdrant_CloudRun/validation.tf`) : sans `enable_api_key = true` (Lab 3), il refuse tout paramètre qui publie Qdrant — tout `ingress_settings` autre que `internal`, ainsi que Cloud Armor ou CDN, qui placent le service derrière un équilibreur de charge public (Lab 10). *(Code uniquement.)*

#### Étape 1 — Configurer {#step-1--configure-3}

Tout d'abord, soumettez la combinaison non sécurisée et lisez le refus :

```hcl
ingress_settings = "all"
enable_api_key   = false       # Group 3
```

Appliquez ensuite la modification réelle :

```hcl
ingress_settings   = "internal"
vpc_egress_setting = "ALL_TRAFFIC"     # every outbound call goes through the VPC and Cloud NAT
```

#### Étape 2 — Appliquer {#step-2--apply-3}

La première soumission échoue lors de la phase de plan avec le message *"The Qdrant REST API and dashboard would be reachable from the internet without authentication: …"*, qui nomme les paramètres responsables, et rien ne change. La seconde est une mise à jour sur place avec une nouvelle révision, prenant environ 2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module. La vérification de l'ingress Qdrant est une règle *de code uniquement*.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -E "run.googleapis.com/ingress:|vpc-access-egress|network-interfaces"
curl -s "$SERVICE_URL/readyz" | grep -o "<title>[^<]*</title>"     # the ingress 404, from your workstation
ready
```

Attendu : ingress `internal`, egress `all-traffic`, l'interface réseau VPC, une page 404 provenant du frontal, et une révision prête (Ready). Depuis la machine virtuelle de la Tâche 2, `vpccurl "$SERVICE_URL/readyz"` répond toujours.

#### Pour aller plus loin {#explore-further-3}

- **Public avec une clé.** Avec `enable_api_key = true` (Lab 3), `ingress_settings = "all"` est accepté. Depuis votre station de travail, `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/collections"` doit alors renvoyer `401` et, avec `-H "api-key: $QKEY"`, `200`. *Code uniquement.*
- **IAP** (nécessite l'écran de consentement). L'IAP protège l'URL `run.app`, que l'ingress interne ferme déjà à Internet, de sorte qu'il n'apporte un complément qu'en association avec l'ingress public — et sur ce module, l'ingress public nécessite également la clé :

  ```hcl
  ingress_settings      = "all"
  enable_api_key        = true
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/readyz"` renvoie **403**, et `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique l'agent de service IAP comme déclencheur (invoker) sans `allUsers`. Les clients programmatiques ont alors besoin à la fois d'un jeton d'identité IAP et de la clé Qdrant.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = ingress interne ; la page `Error 404 (Not Found)!!1` de Google = permission de déclenchement manquante ; une erreur JSON de Qdrant = chemin d'API incorrect.
- Une application appelant Qdrant depuis **Cloud Run** n'est considérée comme interne que si son propre egress achemine le trafic `run.app` par le VPC (`ALL_TRAFFIC`). Si `PRIVATE_RANGES_ONLY` est activé sur l'appelant, ses requêtes sortent par le chemin public et obtiennent la même erreur 404 que votre station de travail.
- `ingress_settings` est marqué comme modifiable à chaud, de sorte que le formulaire vous permet d'ouvrir le service sur un déploiement en cours d'exécution sans avertissement de suppression (destroy) — la vérification du plan est la seule protection.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le paramètre `enable_cdn` du Lab 10.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "internal"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

La désactivation de l'IAP rétablit la liaison de déclenchement par défaut (invoker binding).

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre correctement la configuration et les identifiants au conteneur, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret Secret Manager existant · voir une variable en clair dont le nom évoque un identifiant être convertie en secret · ajouter une annotation de service personnalisée et des libellés de service.
**Durée :** 20 à 30 min · **Coût :** nul · **Prérequis / configuration externe :** créer un secret (étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Variables d'environnement en texte clair injectées dans la révision Cloud Run (par exemple, &#123; QDRANT__LOG_LEVEL = "INFO" }). |
| `secret_environment_variables` | `{}` | Yes | Références de secrets Secret Manager injectées en tant que variables d'environnement. Association entre le nom de la variable d'environnement et le nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Yes | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, etc.) dans Secret Manager et l'injecte sous forme de secret portant le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Yes | Secondes à attendre après la création d'un secret avant de continuer. Permet d'attendre la fin de la réplication globale de Secret Manager. Plage valide : 0 à 300 (par exemple, 30). |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de rotation pour les secrets gérés par Secret Manager (par exemple, '2592000s' pour 30 jours). |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que le service va référencer (un réplica géré par l'utilisateur dans votre région, ce qui satisfait les stratégies d'organisation restreignant l'emplacement) :

```bash
printf 'lab-demo-value' | gcloud secrets create lab-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Définissez ensuite :

```hcl
environment_variables = {
  LOG_LEVEL    = "info"                 # plain configuration
  LAB_PASSWORD = "not-a-real-secret"    # credential-named: will be moved into Secret Manager
}
secret_environment_variables = { API_KEY = "lab-api-key" }               # existing secret by NAME
service_annotations          = { "lab.example.com/owner" = "platform-team" }  # NOT run.googleapis.com/*
service_labels               = { tier = "frontend" }
secret_propagation_delay     = 45
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Update**. Crée un nouveau secret pour `LAB_PASSWORD`, des attributions IAM sur les deux secrets et une nouvelle révision (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `App_CloudRun`*, qui fait appel au même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Plain vs secret-backed variables on the live revision
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A4 -E "LOG_LEVEL|LAB_PASSWORD|API_KEY"
# expect LOG_LEVEL with a plain value; LAB_PASSWORD and API_KEY with valueFrom.secretKeyRef

# The secret the module created for LAB_PASSWORD
gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}-env-lab-password" --format="value(name.basename())"

# The service account was granted access to your secret
gcloud secrets get-iam-policy lab-api-key --project="$PROJECT" --format="table(bindings.role,bindings.members)"

# Annotation and labels
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(metadata.annotations,metadata.labels)" | grep -E "lab.example.com|tier"
```

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence de secret y figure — et pourtant le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`.

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'erreur : les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` en `"604800s"` (7 jours) et vérifiez le secret `LAB_PASSWORD` créé par le module à l'aide de `gcloud secrets describe <that-secret> --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply (ce sont des annotations système).
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'est pris en compte par les instances en cours d'exécution qu'au démarrage d'une nouvelle instance.
- `secret_rotation_period` ne planifie qu'une notification. Qdrant ne disposant pas de base de données, `enable_auto_password_rotation` est refusé (Lab 12) et aucune rotation n'est effectuée.
- Qdrant lit les paramètres nommés `QDRANT__SECTION__KEY` ; définissez-les ici comme des valeurs en clair (par exemple `QDRANT__LOG_LEVEL = "DEBUG"`). Ne **surchargez pas** `QDRANT__STORAGE__STORAGE_PATH` ou `QDRANT__SERVICE__HTTP_PORT`, que le module configure pour correspondre au point de montage et aux sondes. *Code uniquement.*

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, puis appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---


### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** découvrir ce que les copies de sauvegarde planifiées du socle sauvegardent sur un module sans base de données, et ce qui protège les collections de Qdrant.

**Vous allez :** trouver le job de sauvegarde de fichiers et sa planification · voir ce que `backup_retention_days` fait ici · comprendre le rôle d'une importation ici · effectuer vous-même un snapshot de Qdrant et copier le bucket de stockage.
**Durée :** 15 min · **Coût :** faible (copie de bucket) · **Prérequis / configuration externe :** un bucket qui vous appartient pour y effectuer la copie (ou en créer un, comme indiqué) ; la machine virtuelle de la tâche 2 pour l'API de snapshot.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Expression Cron pour les sauvegardes automatisées en UTC. Laissez vide pour désactiver (par exemple, '0 2 * * *'). |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket de sauvegarde GCS (par exemple, 7). |
| `enable_backup_import` | `false` | **No** | Déclenche un job unique d'importation de sauvegarde lors du déploiement. Configurez backup_source, backup_file et backup_format avant d'activer. |
| `backup_source` | `"gcs"` | **No** | Système source pour l'importation de sauvegarde. Utilisez 'gcs' pour Cloud Storage ou 'gdrive' pour Google Drive (par exemple, 'gcs'). |
| `backup_format` | `"tar"` | Yes | Format du fichier de sauvegarde (par exemple, 'tar'). |
| `backup_file` | `"backup.sql"` | **No** | Nom du fichier de sauvegarde à restaurer, situé dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, et non un URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'importation. Utilisé uniquement lorsque enable_backup_import est à true (par exemple, 'backup.sql', '2024-01-15-dump.sql.gz'). |

**Ce qui s'applique ici.** Avec `database_type = "NONE"`, le socle ne trouve aucune instance Cloud SQL et ne crée donc aucun job `db-export`. Comme ce site possède son propre bucket, il crée à la place le job `$SERVICE-files-export`, et le planificateur `$SERVICE-backup-schedule` le démarre à `backup_schedule`. Le job copie les fichiers de `gcs-$SERVICE-storage` dans `files/storage/` du bucket de sauvegardes `gcs-$SERVICE-backups`, tels qu'ils sont pendant l'exécution de Qdrant ; un site sans dossier sur le disque partagé n'obtient aucune archive `backups/backup-<time>.tar.gz`, seulement cette copie. `backup_retention_days` n'a rien à supprimer sur ce site : le job de sauvegarde supprime les archives plus anciennes que ce nombre de jours, et un site ne possédant que des buckets n'en a aucune ; la copie en cours d'exécution dans `files/` n'est jamais purgée. `enable_backup_import
= true` est réservé à un nouveau site ; la fin de l'étape 3 décrit son action ici. Les autres champs d'importation (`backup_source`, `backup_file`, `backup_format`) ne sont lus que lors d'une importation.

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_retention_days = 21          # how long the backup job keeps archives (this site has none)
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Seul le paramètre de rétention du job de sauvegarde est modifié ; le service n'est pas touché. Environ 1 minute.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-files-export"   # one job
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" | grep "$SERVICE"                       # $SERVICE-backup-schedule
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle            # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

Ne soumettez pas `enable_backup_import = true` sur ce site en cours d'exécution : la mise à jour crée le job `$SERVICE-files-import` et l'exécute. Un site sans dossier sur le disque partagé ne possède aucune archive, de sorte que `backup_file` peut rester en l'état : le job recopie chaque bucket depuis `files/<bucket>/` du bucket de sauvegardes du site, et ce uniquement lorsqu'aucun des buckets du site ne contient de fichier. Sur ce site en cours d'exécution, dont le bucket contient des fichiers, l'opération s'arrête avec le message *"ERROR: bucket … already holds files. Files that are there are never replaced. Nothing has been changed."* (ou, tant qu'aucun backup n'a encore eu lieu, avec *"… holds no copy of a bucket of this site, so there is nothing to restore."*) et la mise à jour échoue. Pour restaurer, déployez un nouveau site avec `deploy_application = false`, copiez le dossier `files/` du bucket de sauvegardes de l'ancien site dans le nouveau (`gcloud storage rsync -r gs://OLD-BACKUPS/files gs://NEW-BACKUPS/files`), puis effectuez la mise à jour avec `deploy_application = true` et `enable_backup_import = true` ; consultez la section *A site that has only buckets* dans le [guide App_CloudRun](../modules/App_CloudRun.md). *Lu à partir du code du socle (`App_CloudRun/files_backup.tf` et ses deux scripts) ; non exécuté sur Qdrant. La configuration "sans base de données" est validée sur `App_CloudRun`.*

**Protection des collections de Qdrant.** La copie nocturne est effectuée alors que Qdrant est susceptible d'écrire, ce qui peut capturer des segments et le journal d'écriture anticipée (WAL) à des moments différents. Deux méthodes s'offrent à vous, toutes deux basées uniquement sur le *code* pour ce module :

- **Snapshots de Qdrant** (cohérents, par collection). Depuis la machine virtuelle de la tâche 2 (ajoutez `-H "'api-key: $QKEY'"` si la clé est présente) :

  ```bash
  vpccurl -X POST "$SERVICE_URL/collections/lab/snapshots"    # returns the snapshot name
  vpccurl "$SERVICE_URL/collections/lab/snapshots"            # lists it
  ```

  Qdrant écrit les snapshots dans son répertoire de snapshots, qui par défaut (`/qdrant/snapshots`) ne se trouve **pas** sur le bucket — il réside dans le système de fichiers en mémoire de l'instance et disparaît avec elle. Téléchargez le snapshot (`GET /collections/lab/snapshots/<name>`) pour le conserver.
- **Une copie de bucket.** Tout ce que stocke Qdrant se trouve dans `gs://gcs-$SERVICE-storage` :

  ```bash
  gcloud storage buckets create "gs://<your-backup-bucket>" --project="$PROJECT" --location="$REGION"   # once
  gcloud storage cp -r "gs://gcs-$SERVICE-storage/*" "gs://<your-backup-bucket>/qdrant-$(date +%F)/"
  ```

  Effectuez la copie lorsqu'aucune écriture n'est en cours sur Qdrant ; une copie réalisée pendant une opération d'écriture (upsert) peut capturer des segments et le journal d'écriture anticipée à des moments différents.

#### Points de vigilance {#watch-out-for-5}

- C'est le bucket de stockage — et non le bucket de sauvegardes — qui contient vos collections, et il est supprimé lors du déploiement (`force_destroy`). Conservez votre copie dans un bucket qui n'appartient pas au module.
- Compte tenu de l'avertissement FUSE propre à Qdrant, conservez les données sources à partir desquelles vos collections ont été construites ; une réindexation est la méthode de restauration la plus fiable sur cette variante.

#### Rétablir {#revert-5}

```hcl
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer l'autorisation binaire pour le service, voir ce qu'elle fait et ne fait pas, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer l'autorisation binaire et relire le paramètre depuis le service et ses dépendances · observer une protection au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build sur un push · *(externe)* promouvoir une release de dev → staging → prod.
**Temps :** 20 min (autorisation binaire) / 40+ min (CI/CD) · **Coût :** nul (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour la CI/CD uniquement — un dépôt GitHub que vous contrôlez et soit un Personal Access Token (scopes `repo`, `admin:repo_hook`), soit un ID d'installation de l'application GitHub Cloud Build. L'autorisation binaire ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Modifiable sans recréer (Update-safe) | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur (trigger) Cloud Build pour des déploiements automatisés. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub à connecter à Cloud Build. (par ex. 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Oui | Personal Access Token (PAT) GitHub pour l'authentification Cloud Build. Requis lorsque enable_cicd_trigger est true. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. Alternative à github_token. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée pour le déclencheur Cloud Build. |
| `enable_cloud_deploy` | `false` | **Non** | Bascule le pipeline CI/CD vers un pipeline Google Cloud Deploy géré. Requiert enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique d'autorisation binaire du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) laisse s'exécuter chaque image. Les images ne sont refusées que lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Autorisation binaire (sans configuration externe) :

```hcl
enable_binary_authorization = true
```

(Le champ masqué `binauthz_evaluation_mode` n'est pas transmis par ce wrapper, le mode d'évaluation par défaut du socle s'applique donc ; relisez-le à l'étape 3.)

CI/CD (externe — uniquement si vous disposez d'un dépôt et d'identifiants) :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"        # or github_app_installation_id = "<installation-id>"
cicd_trigger_config   = { branch_pattern = "^main$", ignored_files = ["**.md"] }
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. `enable_binary_authorization` n'est pas modifiable sans recréer : le service est mis à jour avec une référence de politique d'autorisation binaire et l'image est signée (~5 min). La CI/CD ajoute la connexion, le lien vers le dépôt et le déclencheur (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_CloudRun`*, qui fait appel au même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Binary Authorization is set on the service (and on any additional_services sibling)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i "binary-authorization"
# expect run.googleapis.com/binary-authorization: default

# The project policy and its evaluation mode
gcloud container binauthz policy export --project="$PROJECT"
gcloud container binauthz attestors list --project="$PROJECT"
```

Si vous avez configuré la CI/CD :

```bash
gcloud builds triggers list --project="$PROJECT" --region="$REGION" --format="table(name,disabled)"
# push a commit to the matching branch, then:
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=5 --format="table(id,status,createTime)"
```

Attendez-vous à un déclencheur dont le nom contient votre tenant et le nom de votre application, ainsi qu'à un nouveau build (et une nouvelle révision) pour chaque push sur la branche.

#### Pour aller plus loin {#explore-further-5}

- **Protections (Guard rails).** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : tous deux échouent lors du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur fonctionnel, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services des étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion dans `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; cela est défini dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière compris.
- Cloud Deploy constitue un **second chemin d'exécution** : chaque étape possède son propre service, sa propre base de données et ses propres jobs. Un déploiement préconstruit Cloud Deploy met en miroir son image comme le chemin direct.
- Le token GitHub n'est nécessaire que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

**`additional_cloudrun_sa_roles` sur Qdrant.** Rôles de projet supplémentaires pour le compte de service
d'exécution, accordés en plus de l'ensemble standard (`App_CloudRun/prerequisites.tf` et
`dedicated_sa.tf`). Le serveur de Qdrant n'appelle pas lui-même les API Google — les embeddings sont calculés par
le client avant d'être envoyés — de sorte que l'exemple Vertex AI du formulaire ne s'applique que si vous exécutez
quelque chose dans le conteneur qui le nécessite. Les attributions accordées au compte **partagé** `cloudrun-sa-…` (pas de
compte dédié, Lab 2) s'appliquent à toutes les applications du tenant, et la destruction (destroy) ne les révoque pas.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** constater que les scripts SQL personnalisés nécessitent une base de données et que le module les refuse
> plutôt que de ne rien faire en silence.

**Vous allez :** soumettre la fonctionnalité et lire le refus au moment du plan · découvrir ce que sélectionnent les champs
du serveur NFS de ce groupe.
**Temps :** 5 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Modifiable sans recréer (Update-safe) | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés à partir d'un bucket GCS. Ne s'applique pas à Qdrant (pas de base de données SQL). |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL. Ne s'applique pas à Qdrant. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin pour les scripts SQL dans GCS. Ne s'applique pas à Qdrant. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL en tant qu'utilisateur root. Ne s'applique pas à Qdrant. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une auto-découverte. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (par ex. 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

Les scripts SQL personnalisés s'exécutent sur la base de données Cloud SQL de l'application. Qdrant n'en a pas — il s'agit d'un
magasin vectoriel doté d'une API REST, et non d'une base de données SQL.

`nfs_instance_name` et `nfs_instance_base_name` se trouvent dans ce groupe sur le formulaire mais appartiennent au partage NFS du
Lab 11 : le premier cible une VM NFS existante au lieu d'auto-découvrir celle de
Services_GCP, le second nomme une VM intégrée (inline) dans un projet sans Services_GCP. Tous deux sont lus
uniquement lorsque `enable_nfs = true` ; avec la valeur par défaut `false`, ils ne modifient rien.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<any-bucket>"
custom_sql_scripts_path   = "sql"
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Le plan échoue : *"enable_custom_sql_scripts = true requires database_type to be set to
a valid database engine (not "NONE")."* Rien n'est modifié. `custom_sql_scripts_use_root` est lu
uniquement par ce job.

#### Étape 3 — Vérifier {#step-3--verify-7}

La dernière opération du déploiement indique l'échec du plan, et `ready` rapporte toujours la révision
actuelle. *La protection provient de la validation du socle ; l'absence de base de données est démontrée sur `App_CloudRun`.*

#### Rétablir {#revert-7}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Qdrant derrière un équilibreur de charge HTTPS mondial doté d'un pare-feu d'application Web
> sur un nom d'hôte nip.io ou personnalisé — et comprendre que cela rend l'API accessible depuis
> Internet.

**Vous allez :** activer la clé d'API en premier · activer Cloud Armor (qui crée l'équilibreur de charge et
modifie l'entrée) · accéder à Qdrant sur un nom d'hôte automatique `nip.io` · prouver que les sondes d'injection XSS et SQL sont bloquées et que les appels non authentifiés sont refusés.
**Durée :** 30–45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de transfert globale, une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Active une règle de sécurité WAF Cloud Armor placée derrière un équilibreur de charge HTTPS mondial. |
| `admin_ip_ranges` | `[]` | Yes | Liste des plages d'adresses IP CIDR autorisées pour l'accès administratif. (ex. : ['203.0.113.0/24']) |
| `application_domains` | `[]` | Yes | Liste des noms de domaine personnalisés pour l'équilibreur de charge Cloud Armor. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. (ex. : ['qdrant.example.com']) |
| `enable_cdn` | `false` | Yes | Active Cloud CDN sur l'équilibreur de charge HTTPS mondial. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. |
| `max_images_to_retain` | `7` | Yes | Nombre maximal d'images de conteneur récentes à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Yes | Supprime automatiquement les images de conteneur sans tag d'Artifact Registry. (ex. : true)  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas (vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de 30 jours de Services_GCP). |
| `image_retention_days` | `30` | Yes | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. Définissez sur 0 pour désactiver. (ex. : 30)  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas (vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de 30 jours de Services_GCP). |

**À lire en premier.** L'équilibreur de charge est public, le module refuse donc `enable_cloud_armor` et
`enable_cdn` au moment du plan à moins que `enable_api_key = true` ne soit activé (Lab 5). Cloud Armor filtre les schémas d'attaque et le débit, pas l'identité : c'est la clé qui protège vos collections.
*(Code uniquement : `Qdrant_CloudRun/validation.tf`.)*

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_api_key      = true                  # Group 3 — required: without it the plan is refused
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = false                 # an API has nothing useful to cache
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Prévoyez environ 15 à 17 nouvelles ressources (règle de sécurité, NEG, service backend, mappage d'URL, IP globale, certificat, proxy HTTPS, règles de transfert), le secret de la clé s'il était désactivé, ainsi qu'un changement d'entrée sur le service. L'apply prend 5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre 15 à 60 minutes de plus.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code du socle (Foundation) ; cette étape n'a pas été relancée sur ce module.

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Qdrant through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/readyz"                                     # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/collections"                                # 401 without the key
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/readyz?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/readyz?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL stays closed (ingress is internal + load balancer)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/readyz"                                         # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, les règles incluent votre plage administrative, les règles préconfigurées d'injection SQL, XSS, LFI/RCE et un blocage basé sur le débit, les deux URL de sonde renvoient **403** et `/collections` est refusé sans la clé. Le `401` est *uniquement du code* ; s'il renvoie `200`, la clé n'est pas active — supprimez l'équilibreur de charge (Revert) avant toute autre chose.

#### Pour aller plus loin {#explore-further-6}

- **Domaine personnalisé :** créez un enregistrement `A` pour `qdrant.<your-domain>` pointant vers `LB_IP`, puis
  définissez `application_domains = ["qdrant.<your-domain>"]`. Surveillez le certificat à l'aide de
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.
- Les champs d'Artifact Registry de ce groupe (`max_images_to_retain`, `delete_untagged_images`,
  `image_retention_days`) ne peuvent pas nettoyer le registre partagé géré par Services_GCP.

#### Points de vigilance {#watch-out-for-7}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200 d'ici là.
- Les règles WAF n'inspectent que partiellement les corps de requêtes. Les ajouts massifs de vecteurs (upserts) constituent des corps JSON que les règles préconfigurées peuvent mal interpréter ; si des écritures légitimes obtiennent une erreur 403, lisez les journaux de la règle avant d'assouplir celle-ci.
- Le test de disponibilité (Lab 14) devient possible une fois l'équilibreur de charge créé ; il cible le nom d'hôte de l'équilibreur de charge.

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

La réversion supprime l'équilibreur de charge, la règle, le certificat et l'adresse IP, et remet l'entrée à `internal`. Gardez `enable_api_key` activé ou désactivez-le selon vos préférences. Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** ajouter des buckets et des montages GCS Fuse à côté du montage `/qdrant/storage` de Qdrant,
> prouver que les collections de Qdrant survivent à un redémarrage, et voir ce que fait `enable_nfs` ici.

**Vous allez :** activer le versionnage pour le bucket de stockage · ajouter un deuxième bucket et un montage · effectuer une opération d'écriture, de redémarrage et de lecture sur `/qdrant/storage` · lire ce que modifie `enable_nfs` et pourquoi il démarre vide.
**Durée :** 25–35 min · **Coût :** faible · **Prérequis / configuration externe :** la VM de la Tâche 2 pour les appels d'API (facultatif — la liste des buckets montre déjà les fichiers) ; les deux options CMEK créent un trousseau de clés KMS et des clés.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | `[]` | **No** | Buckets GCS supplémentaires à provisionner. Le bucket de stockage Qdrant est créé automatiquement. |
| `enable_nfs` | `false` | **No** | Provisionne un dossier réseau partagé (NFS) monté dans le service Cloud Run. Nécessite l'environnement d'exécution gen2. |
| `nfs_mount_path` | `"/qdrant/storage"` | **No** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. (ex. : '/mnt/nfs') |
| `gcs_volumes` | `[]` | **No** | Buckets GCS à monter en tant que volumes du système de fichiers via GCS Fuse. Le bucket de stockage Qdrant est ajouté automatiquement. |
| `manage_storage_kms_iam` | `false` | **No** | Si défini sur true, crée un trousseau de clés KMS CMEK et une clé de chiffrement de stockage. |
| `enable_artifact_registry_cmek` | `false` | **No** | Si défini sur true, active le chiffrement CMEK des images de conteneur dans Artifact Registry. |

**Ce qui s'applique ici.** La configuration de Qdrant ajoute automatiquement le bucket `storage` et son
montage `/qdrant/storage` pour vous. `storage_buckets` est fusionné avec ce bucket par `name_suffix`, ce qui vous permet d'ajouter des buckets ou de remplacer les paramètres de `storage`. `gcs_volumes` est fusionné par `name` de la même manière : une entrée portant un autre nom est montée à côté de `/qdrant/storage`, et seule une entrée nommée `storage` remplacerait le montage propre du module.

**`enable_nfs` déplace l'emplacement des données de Qdrant, pas les données elles-mêmes.** Avec `enable_nfs = true`, le wrapper
arrête de monter le bucket `storage` sur `/qdrant/storage` et monte à la place le disque partagé de la plateforme (`nfs_mount_path`, par défaut `/qdrant/storage` ; le plan refuse tout autre chemin). Le disque partagé démarre **vide** : les collections existantes restent dans le bucket et Qdrant ne les voit pas. Qdrant
consigne alors le message *"NFS may cause data corruption due to inconsistent file locking"*, tout comme pour GCS FUSE. Prenez donc cette décision avant de charger des données.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "storage", versioning_enabled = true },  # override the module's storage bucket
  { name_suffix = "imports" },                             # a new bucket for the extra mount
]
gcs_volumes = [
  # A new read-only mount; bucket_name empty = the storage_buckets entry with the same name
  { name = "imports", bucket_name = "", mount_path = "/mnt/imports", readonly = true },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-imports`, active le versionnage pour `storage`, et déploie une nouvelle révision avec le volume supplémentaire. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code du socle (Foundation) ; cette étape n'a pas été relancée sur ce module. Le fait que les données de Qdrant survivent à un redémarrage a été constaté le 10/09/2026 (1 collection, 3 points et des scores de recherche identiques après un redémarrage) ; les commandes ci-dessous n'ont pas y été exécutées.

```bash
gcloud storage buckets list --project="$PROJECT" --format="table(name,versioning_enabled)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|readOnly"
# expect gcs-$SERVICE-storage at /qdrant/storage and gcs-$SERVICE-imports at /mnt/imports (read-only)
```

**Écriture, redémarrage et lecture.** Depuis la VM de la Tâche 2, créez une collection et trois points (API propre de Qdrant, ne fait pas partie du module), forcez une nouvelle révision et lisez-les à nouveau :

```bash
gcloud compute ssh qdrant-lab-client --project="$PROJECT" --zone="$ZONE" --tunnel-through-iap --command="
  curl -s -X PUT $SERVICE_URL/collections/lab -H 'Content-Type: application/json' -d '{\"vectors\":{\"size\":4,\"distance\":\"Cosine\"}}';
  curl -s -X PUT '$SERVICE_URL/collections/lab/points?wait=true' -H 'Content-Type: application/json' \
    -d '{\"points\":[{\"id\":1,\"vector\":[0.1,0.2,0.3,0.4]},{\"id\":2,\"vector\":[0.4,0.3,0.2,0.1]},{\"id\":3,\"vector\":[0.2,0.2,0.2,0.2]}]}'"
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
ready
vpccurl "$SERVICE_URL/collections/lab"           # points_count 3
gcloud storage ls -r "gs://gcs-$SERVICE-storage/collections/" | head -20
```

(Ajoutez `-H 'api-key: …'` si la clé est activée. La prochaine **mise à jour (Update)** supprime à nouveau `LAB_RESTART` ; c'est sans conséquence.)

#### Pour aller plus loin {#explore-further-7}

- Soumettez `enable_nfs = true` avec `nfs_mount_path = "/mnt/nfs"` : le plan échoue, car les collections de Qdrant atterriraient sur le disque temporaire de l'instance.
- `manage_storage_kms_iam = true` chiffre les buckets à l'aide d'une clé gérée par le client ; vérifiez avec
  `gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-8}

- **Ne basculez pas `enable_nfs` sur un déploiement qui contient des collections** (consultez la section *Ce qui s'applique ici*) : Qdrant démarre vide. Le rétablir remonte le bucket, mais supprime du service le dossier situé sur le disque partagé.
- Ne nommez pas une entrée de `gcs_volumes` `storage` : cela remplacerait le montage propre du module.
- `storage_buckets` n'est **pas** compatible avec les mises à jour (not update-safe) et `force_destroy` a pour valeur par défaut `true` : supprimer une entrée autre que `storage` supprime ce bucket ainsi que son contenu.

#### Rétablir {#revert-9}

```hcl
storage_buckets = []
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-imports`, rétablit `storage` aux paramètres du module (versionnage désactivé ; les versions non actuelles existantes restent jusqu'à leur suppression) et remet le montage à sa valeur par défaut.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** comprendre la configuration « sans base de données » de Qdrant et les sécurités qui garantissent sa cohérence.

**Vous allez :** confirmer l'absence de base de données ou de proxy Cloud SQL · voir le plan refuser une rotation · apprendre quels champs de ce groupe n'ont aucun effet sur Qdrant.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"NONE"` | **Non** | Moteur de base de données Cloud SQL. Non référencé — Qdrant n'a pas de base de données SQL ; database_type est fixé à NONE par Qdrant_Common. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Non référencé — Qdrant n'a pas de base de données SQL. Transmis au module socle pour des raisons de compatibilité (par ex., 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS d'exécution rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc aucun retour arrière possible. Chaque connexion à la base de données échoue alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même cheminement que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie la rotation automatisée des mots de passe de base de données. Non applicable — Qdrant n'a pas de base de données SQL. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après une rotation du mot de passe de la base de données avant de redémarrer Cloud Run. Non applicable — Qdrant n'a pas de base de données SQL (par ex., 90). |

**Ce qui s'applique ici.** `database_type = "NONE"` est la valeur par défaut de Qdrant et doit le rester : Qdrant stocke tout sous `/qdrant/storage`. Avec cette configuration, le module socle ne crée aucune base de données, aucun utilisateur, aucun secret de mot de passe et aucun job de base de données. `database_password_length` et `rotation_propagation_delay_sec` ne modifient donc rien. Le module socle écrit tout de même `DB_NAME`, `DB_USER`, `DB_PORT`, `DB_HOST` et `DB_IP` dans l'environnement de chaque service (les espaces réservés se trouvent ici), et les alias `db_*_env_var_name` (Groupe 0) les copieraient sous d'autres noms ; Qdrant n'en lit aucun.

#### Étape 1 — Configurer {#step-1--configure-10}

Soumettez cette configuration et lisez l'erreur du plan :

```hcl
enable_auto_password_rotation = true     # refused: needs a database engine
```

Le proxy Cloud SQL ne figure pas du tout sur le formulaire de ce module : `enable_cloudsql_volume` est un champ masqué du Groupe 0, et le wrapper transmet `false` au module socle quelle qu'en soit la valeur. *(Code uniquement.)*

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. L'opération échoue lors du plan avec le message *"enable_auto_password_rotation = true requires database_type to be set to a valid database engine (not "NONE")."* ; rien n'est modifié.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -c -E "cloudsql|DB_PASSWORD"                   # 0
gcloud secrets list --project="$PROJECT" --filter="name~cloudsql.*-$SERVICE$" --format="value(name)"   # none
```

*`database_type = "NONE"` avec `enable_cloudsql_volume = false` est prouvé sur `App_CloudRun` ; non re-exécuté sur Qdrant.*

#### Points de vigilance {#watch-out-for-9}

- **Ne modifiez pas `database_type`.** Sa description indique qu'il n'est pas référencé, mais le wrapper le transmet bien au module socle (`Qdrant_CloudRun/main.tf`), où il active les vérifications de base de données au moment du plan ainsi que les fonctionnalités de sauvegarde et de rotation. Un moteur Cloud SQL créerait au mieux une base de données que Qdrant ne lit jamais. *Ce qu'il provisionnerait d'autre n'a pas été retracé.*

#### Rétablir {#revert-10}

```hcl
enable_auto_password_rotation = false
```

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs ponctuels et récurrents aux côtés de Qdrant.

**Vous allez :** ajouter une paire de jobs d'initialisation chaînés · ajouter un job planifié qui indique la taille du stockage de Qdrant · exécuter le job planifié à la demande.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Cloud Run exécutés pendant le déploiement. Qdrant ne nécessite aucun job d'initialisation par défaut ; ne fournissez des jobs que pour des tâches de chargement de données personnalisées ou de migration. |
| `cron_jobs` | `[]` | Oui | Tâches planifiées récurrentes déployées en tant que jobs Cloud Run (par ex., pour des snapshots de collections ou des tâches de maintenance). |

Qdrant n'a **pas de job d'initialisation par défaut**, rien ne nécessite donc de précision supplémentaire. Deux éléments diffèrent par rapport aux valeurs par défaut du module socle : dans ce module, la propriété `execute_on_apply` d'un job prend par défaut la valeur `false` (définissez-la explicitement), et un job ne peut pas atteindre l'API de Qdrant à moins que son trafic ne soit considéré comme interne — les jobs utilisent le service `vpc_egress_setting`, et seul `ALL_TRAFFIC` achemine les appels `run.app` via le VPC (Lab 5). Un job peut cependant monter le bucket de stockage de Qdrant par nom de volume.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [
  { name = "lab-first", description = "First lab job"
    image = "alpine:3.19", execute_on_apply = true
    command = ["/bin/sh", "-c"], args = ["echo 'lab first job ran'"]
    cpu_limit = "1000m", memory_limit = "512Mi" },        # Cloud Run Jobs floor: 1 vCPU / 512Mi
  { name = "lab-second", description = "Runs after lab-first"
    image = "alpine:3.19", execute_on_apply = true, depends_on_jobs = ["lab-first"]
    command = ["/bin/sh", "-c"], args = ["echo 'lab second job ran'"]
    cpu_limit = "1000m", memory_limit = "512Mi" },
]
cron_jobs = [{
  name = "storage-report", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["du -sh /qdrant/storage && ls -la /qdrant/storage/collections"]   # read only
  mount_gcs_volumes = ["storage"]
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-storage-report` ainsi que le déclencheur du planificateur (scheduler), et exécute les deux jobs d'initialisation dans l'ordre. Le service lui-même n'est pas modifié. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
for J in lab-first lab-second; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs describe "$SERVICE-storage-report-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-storage-report-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-storage-report\"" --project="$PROJECT" \
  --limit=20 --format="value(textPayload)"          # the size of the storage and one directory per collection
```

Résultat attendu : les deux jobs d'initialisation ont réussi, `lab-second` après `lab-first` ; le planificateur est `ENABLED` ; l'exécution manuelle journalise la taille du stockage et un répertoire par collection. *Vérifié sur `Odoo_CloudRun`, ordre des jobs du Lab 13 et planificateur ; le montage `mount_gcs_volumes` sur un job est géré par le code uniquement ; non re-exécuté sur Qdrant.*

#### Pour aller plus loin {#explore-further-8}

- Définissez `paused = true` sur l'entrée cron et réappliquez : le job du planificateur devient `PAUSED`.
- Définissez `vpc_egress_setting = "ALL_TRAFFIC"` (Lab 5) et ajoutez un job exécutant `curlimages/curl:8.10.1` avec `args = ["-fsS", "<your-service-url>/readyz"]` (une URL littérale — Cloud Run ne développe pas `$(VAR)`) : il peut désormais atteindre le service interne.

#### Points de vigilance {#watch-out-for-10}

- Les jobs Cloud Run nécessitent au moins 1 vCPU / 512 Mo ; les valeurs inférieures sont rejetées.
- N'écrivez jamais dans `/qdrant/storage` à partir d'un job : il s'agit d'un deuxième rédacteur sur les segments en direct de Qdrant. Alimentez les collections via l'API à la place.
- `script_path` est résolu par rapport au répertoire du module socle ; Qdrant ne fournit aucun script de job.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Vos jobs et le déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** comprendre les sondes de Qdrant, voir pourquoi le test de disponibilité (uptime check) nécessite un point de terminaison public, et ajouter votre propre alerte.

**Vous allez :** lire et ajuster les sondes de vivacité · voir le test de disponibilité ignoré sur un service interne · ajouter une alerte mémoire.
**Durée :** 20 min · **Coût :** faible · **Prérequis :** `support_users` (Lab 2) si vous souhaitez recevoir des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup probe) Cloud Run. Qdrant expose /readyz une fois totalement prêt. Exemple : &#123; enabled = true, type = "HTTP", path = "/readyz", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Cloud Run. Utilise /livez (le point de terminaison de vivacité dédié de Qdrant). Ne remplacez pas par /readyz — Qdrant se déclare non-prêt lors du chargement de grandes collections, ce qui provoque des redémarrages intempestifs du conteneur. Exemple : &#123; enabled = true, type = "HTTP", path = "/livez", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration alternative de la sonde de démarrage. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration alternative de la sonde de vivacité. Utilise /livez (le point de terminaison de vivacité dédié de Qdrant). |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité Google Cloud Monitoring pour le service Qdrant. |
| `alert_policies` | `[]` | Oui | Politiques d'alerte à seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (valeur par défaut `ALIGN_MEAN`). |

**Les sondes de vivacité proviennent de `startup_probe` et `liveness_probe`**, que la configuration de Qdrant transmet au module socle sans modification. Valeurs par défaut : HTTP de démarrage **`/readyz`**, délai initial de 15 s, toutes les 10 s, jusqu'à 10 échecs (Qdrant répond une fois ses collections chargées) ; HTTP de vivacité **`/livez`**, délai initial de 30 s, toutes les 30 s, 3 échecs. Aucun des deux objets ne possède de champs optionnels, vous devez donc redéfinir chacun d'eux lorsque vous modifiez une sonde. `startup_probe_config` et `health_check_config` sont transmis, mais le module socle utilise plutôt les sondes de la configuration de l'application, les modifier n'a donc aucun effet.

**Le test de disponibilité nécessite une cible publique.** Le module socle ne le crée que lorsque le service maintient une instance active (`min_instance_count >= 1`, la valeur par défaut ici) **et** est accessible publiquement — `ingress_settings = "all"` ou l'équilibreur de charge Cloud Armor du Lab 10. Sur le service interne par défaut, `uptime_check_config.enabled = true` ne crée rien.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
uptime_check_config = { enabled = true, path = "/readyz", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "qdrant-memory"
  metric_type        = "run.googleapis.com/container/memory/utilizations"
  comparison         = "COMPARISON_GT"
  threshold_value    = 0.85
  duration_seconds   = 300
  aggregation_period = "300s"
  per_series_aligner = "ALIGN_PERCENTILE_99"     # a distribution metric
}]
startup_probe = {
  enabled = true, type = "HTTP", path = "/readyz"
  initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 30
}
```

Un budget de démarrage plus long laisse à Qdrant le temps de charger de grandes collections à partir du bucket lors d'un démarrage à froid (cold start).

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée votre politique d'alerte et déploie une nouvelle révision pour la modification de la sonde. Avec l'entrée par défaut, aucun test de disponibilité n'est créé ; avec l'équilibreur de charge du Lab 10 en place, un test est créé par rapport au nom d'hôte de l'équilibreur de charge. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_CloudRun`*, qui fait appel au même code du module socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|path:|failureThreshold|periodSeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Résultat attendu : la sonde de démarrage sur `/readyz` avec `failureThreshold: 30`, la sonde de vivacité sur `/livez` ; aucun test de disponibilité sur le service interne (un sur `/readyz` si le Lab 10 est appliqué) ; une politique pour `qdrant-memory`.

#### Pour aller plus loin {#explore-further-9}

- Modifiez `startup_probe_config` et constatez qu'aucun changement n'apparaît sur la révision.

#### Points de vigilance {#watch-out-for-11}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal (front end) de Cloud Run répond lui-même à ce chemin.
- Abaisser `min_instance_count` à 0 supprime également tout test de disponibilité : un test effectué sur un service à mise à l'échelle à zéro (scale-to-zero) indique soit qu'il est hors service pendant son sommeil, soit le maintient actif.
- `/readyz` prouve que Qdrant a démarré, mais pas qu'une collection spécifique est saine ; vérifiez `GET /collections/<name>` pour `status: green`.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/readyz" }
alert_policies      = []
startup_probe = {
  enabled = true, type = "HTTP", path = "/readyz"
  initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10
}
```

---

### Lab 23 — VPC Service Controls et journalisation d'audit (Groupe 23) {#lab-23--vpc-service-controls--audit-logging-group-23}

> **Objectif :** activer les journaux d'audit détaillés et demander un périmètre VPC-SC tout en vérifiant honnêtement s'il a bien été créé.

**Ce que vous allez faire :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Temps :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume dans Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet niché dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. Les journaux d'audit ne nécessitent rien en externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR du sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si défini sur true, les violations VPC-SC sont enregistrées dans les journaux mais pas bloquées. |
| `organization_id` | `""` | Oui | ID de l'organisation GCP pour la règle Access Context Manager de VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud Audit Logs détaillés pour tous les services GCP pris en charge. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_audit_logging = true
enable_vpc_sc        = true
vpc_sc_dry_run       = true              # observe, never enforce on first enable
vpc_cidr_ranges      = ["10.0.0.0/8"]
admin_ip_ranges      = ["<your-admin-cidr>"]   # Group 10 variable; VPC-SC skips when empty
# organization_id    = "<your-org-id>"   # required if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour** (~3 à 5 min). Dans un projet sans organisation, ou niché dans un dossier sans `organization_id`, le journal affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; le apply réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_CloudRun`*, qui appelle le même code du module socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **alors même que vous avez défini `enable_vpc_sc = true`** — le module indique ce qui s'est réellement passé, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, pas à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-10}

- Lisez un secret (`gcloud secrets versions access latest --secret=lab-api-key --project="$PROJECT"` (Lab 6)) et recherchez l'entrée DATA_READ correspondante dans l'explorateur de journaux (Logs Explorer) — elle n'existe que si la journalisation d'audit est activée.

#### Points de vigilance {#watch-out-for-12}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une IP manque dans les niveaux d'accès.
- Si `admin_ip_ranges` est vide, VPC-SC est ignoré pour éviter de bloquer l'accès aux administrateurs.

#### Rétablir {#revert-13}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---


## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision
   immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle** en modifiant les entrées de CPU et de mémoire et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification du service, de sorte qu'une modification manuelle de `gcloud` serait annulée lors du apply suivant. Conservez exactement une instance (Lab 4).

3. **Mettez à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page des détails du déploiement ; une nouvelle image est construite et une nouvelle révision est déployée. Voir le Lab 3.

4. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~qdrant-api-key" --format="value(name.basename())"   # the API key, if enabled
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"            # $SERVICE-files-export, and your jobs if any
   gcloud storage du -s "gs://gcs-$SERVICE-storage"                                                             # Qdrant's data size
   ```

5. **Créez un instantané ou copiez le bucket de stockage avant toute modification risquée** (changements de version, modifications du stockage) : Lab 7.

6. **Surveillez les quotas régionaux.** Un service always-on (toujours actif) mobilise le quota de CPU Cloud Run 24h/24 et 7j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui fixe définitivement le service à zéro instance tout en continuant d'indiquer `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-<job>\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du CPU et de la mémoire. Le module crée des règles d'alerte sur le CPU et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude **et** qu'il est accessible publiquement — sur le service interne par défaut, il n' y en a aucun (Lab 14) ; vérifiez qu'il est au vert sous Monitoring → Uptime checks, et examinez Alerting → Policies.

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 23), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Logging → Logs Explorer** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous risquez le plus de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas selon la charge de travail déployée dans le conteneur.

- **Révision malsaine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour y détecter les erreurs de démarrage, et vérifiez que les variables d'environnement et les secrets ont bien été résolus. Un `container_port` modifié empêche la révision d'être prête (Qdrant écoute sur le port 6333), tandis que le trafic reste sur la révision précédente. Une révision dont la sonde de vivacité (liveness) continue d'échouer après un changement de version ou un chargement de données peut simplement avoir besoin de plus de temps pour charger ses collections — augmentez `startup_probe.failure_threshold` (Lab 14).
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreur 404 depuis votre station de travail :** normal — le service est interne (Lab 5). Lisez le titre de la page : `404 Page not found` est l'entrée, la page `Error 404 (Not Found)!!1` de Google correspond à une liaison `run.invoker` manquante ou à un chemin géré par le frontal comme `/healthz`.
- **Erreur 404 depuis votre propre application sur Cloud Run :** sa sortie (egress) est `PRIVATE_RANGES_ONLY`, ses appels vers `run.app` ne sont donc pas internes. Définissez la sortie de l'appelant sur `ALL_TRAFFIC` (Lab 5).
- **Collections manquantes après un Update :** vérifiez que la révision monte toujours `gcs-$SERVICE-storage` sur `/qdrant/storage`. Les causes habituelles sont `enable_nfs` activé (Qdrant démarre alors sur le disque partagé vide), une entrée personnelle nommée `storage` dans `gcs_volumes` (Lab 11), ou un `application_name` ou `tenant_id` modifié.
- **`Filesystem check failed for storage path /qdrant/storage` dans le journal :** normal sur cette variante — avis de Qdrant sur GCS FUSE (ou NFS). Ce n'est pas la cause de l'échec d'une révision ; regardez plus bas dans le journal.
- **Erreur 401 de Qdrant après activation de la clé :** le client doit envoyer un en-tête `api-key: <key>` ; lisez la clé depuis le secret `…-qdrant-api-key` (Lab 3).
- **Le test de disponibilité n'apparaît jamais :** normal pour un service interne ; il nécessite une entrée publique ou l'équilibreur de charge (Lab 14).
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour s'appliquer après le apply (Lab 10).
- **Le plan échoue sur l'entrée, l'IAP, le périmètre ou une combinaison de fonctionnalités :** lisez le message — ces gardes-fous se déclenchent avant toute modification (Labs 2, 5, 7, 9, 12).
- **Échec du build ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour voir le journal du build en échec sous Cloud Build → History.
- **Erreurs 403 / de permission :** vérifiez les rôles IAM du compte de service d'exécution (il doit pouvoir utiliser le bucket de stockage) et assurez-vous que tous les secrets référencés existent dans Secret Manager. Avec un périmètre actif, une identité située en dehors de `fence_administrators` se voit refuser l'accès par conception.
- **`Quota exceeded` / 503 sans journaux au démarrage à froid (cold start) :** le quota régional de CPU Cloud Run est épuisé par les services always-on ; réduisez la voilure d'autres services avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Pièges de configuration* du guide de configuration (Configuration Guide) pour connaître les particularités propres à chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé : le service Cloud Run,
le bucket de stockage **avec toutes les collections qu'il contient**, le bucket de sauvegardes, les secrets Secret Manager,
les jobs Cloud Run et les images Artifact Registry. Les ressources possédées par **Services_GCP** (le VPC, le registre
partagé) sont gérées séparément et ne sont pas supprimées ici.

Les labs fonctionnels peuvent laisser des éléments que le module ne possède pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Task 2 | La VM `qdrant-lab-client` | `gcloud compute instances delete qdrant-lab-client --project="$PROJECT" --zone="$ZONE"` |
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 7 | Votre bucket de sauvegarde et ses copies | `gcloud storage rm -r "gs://<your-backup-bucket>"` |
| Lab 5 | La marque / l'écran de consentement OAuth | ne peut pas être supprimé ; sans conséquence |
| Lab 10 | L'enregistrement DNS A pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 8 | Un rôle supplémentaire accordé au compte **partagé** `cloudrun-sa-…` | `gcloud projects remove-iam-policy-binding` |
| Lab 8 | L'attestateur Binary Authorization / la clé KMS créée par le module si absente | ressources de projet partagé ; à conserver ou à supprimer délibérément |
| Lab 23 | Une règle d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la destruction échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete**.

---

### Notes propres à Qdrant pour les tâches 3 à 6 {#qdrant-specific-notes-for-tasks-36}

- **The data is the bucket.** `gs://gcs-$SERVICE-storage` contient chaque collection ; une nouvelle révision
  ou une instance remplacée la remonte. Prenez un instantané ou copiez-la avant des modifications de version ou de stockage (Lab 7) ; la supprimer du déploiement la supprime.
- **Qdrant does not trust that storage.** L'erreur de vérification du système de fichiers FUSE est enregistrée à chaque
  démarrage. Les données ont survécu à un redémarrage lors d'un test précédent, mais pour les collections que vous ne pouvez pas reconstruire,
  préférez `Qdrant_GKE` avec son disque de blocs.
- **One writer.** Conservez `max_instance_count = 1` et n'écrivez jamais dans `/qdrant/storage` depuis
  quoi que ce soit d'autre.
- **Internal by design.** L'intégrité est lue à partir de la sonde de disponibilité (readiness) de la révision ; les appels d'API proviennent de l'intérieur
  du VPC. L'ouverture du service nécessite la clé d'API ; le module impose cela pour l'accès public, Cloud
  Armor et le CDN (Labs 5 et 10).
- **Upgrades.** Définissez `application_version` sur une version plus récente et avancez uniquement ; `latest` signifie
  la version épinglée `v1.21.0`.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit.

**Sur Qdrant, beaucoup d'entre elles sont déclarées mais jamais transmises au socle, elles n'ont donc aucun effet :**
`container_image_source`, `container_image`, `container_build_config`, `container_resources`
(la taille provient de `cpu_limit`/`memory_limit`, Lab 4), `application_description`,
`additional_services`, `additional_containers`, `network_name`, `nfs_volume_name`,
`service_url_env_var_name`, `sql_instance_name`, `sql_instance_base_name`, `redis_host`,
`redis_port`, `redis_auth`, `enable_postgres_extensions`, `postgres_extensions`,
`enable_mysql_plugins`, `mysql_plugins`, `job_execution_wait_timeout`,
`module_writable_secret_ids`, `application_database_name`, `application_database_user`,
`binauthz_evaluation_mode`, `max_revisions_to_retain`, `prereq_subnet_cidr_override` et
`backup_uri`. `enable_redis` et `enable_cloudsql_volume` sont remplacées par `false`. Les
champs `db_*_env_var_name` sont transférés mais ne copient que les valeurs de substitution `DB_*` du socle
(Lab 12).

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. (par ex., « Qdrant Cloud Run : Déployer la base de données vectorielle Qdrant sur Google Cloud Run. ») |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe pour ce module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste d'autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. (par ex., ['Services_GCP']) |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut des variables de Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent les noms des variables booléennes de Services_GCP en 1:1. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la VM NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, jamais quelque chose qu'une chaîne de dépendances automatisée devrait demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | voir `40` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. (par ex., 50) |
| `require_credit_purchases` | voir `false` | **Non** | Applique une vérification du solde de crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | voir `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | voir `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | voir `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque la valeur est vraie, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | voir `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | voir `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. (par ex., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | voir `""` | Oui | E-mail du compte de service à emprunter (impersonation) lors de l'appel des API GCP depuis des scripts shell. Laissez vide pour utiliser les identifiants de l'exécuteur. (par ex., 'deployer@my-project.iam.gserviceaccount.com') |
| `enable_cloudsql_volume` | voir `false` | Oui | Injecte un conteneur side-car Cloud SQL Auth Proxy. Qdrant n'utilise pas Cloud SQL — cela doit rester faux. |
| `backup_uri` | voir `""` | **Non** | Non utilisé : l'importation lit backup_file, un nom de fichier simple dans le bucket de sauvegardes. Définir ceci ne change rien ; il est conservé pour que les configurations existantes puissent toujours être analysées. |
| `binauthz_evaluation_mode` | voir `"ALWAYS_ALLOW"` | Oui | Mode d'application de Binary Authorization. Non référencé — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `max_revisions_to_retain` | voir `7` | Oui | Nombre maximal de révisions Cloud Run à conserver. Non référencé — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `db_host_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de **l'IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `additional_containers` | voir `[]` | Oui | Conteneurs SIDECAR dans le pod ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des additional_services (services séparés). À utiliser pour les side-cars que l'application doit atteindre via un protocole autre que HTTP/loopback que la communication de service à service de Cloud Run ne peut pas transporter, par exemple un MongoDB auquel l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (d'entrée) démarre après chaque side-car dont le port de démarrage TCP (startup_tcp_port) est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) sur nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | voir `[]` | Oui | Services Cloud Run séparés nommés `$SERVICE-<name>`. Leur URL est injectée dans le conteneur principal en tant que `<NAME>_URL` (ou `output_env_var_name`). L'entrée par défaut est réservée à l'interne. |
| `application_database_name` | voir `"crappdb"` | Oui | **Inerte.** La base de données porte toujours le nom de `$SERVICE` (les tirets sont remplacés par des underscores). |
| `application_database_user` | voir `"crappuser"` | Oui | **Inerte.** L'utilisateur porte toujours le nom de `$SERVICE`. |
| `application_description` | voir `variables.tf` | Oui | Description enregistrée sur le service Cloud Run. |
| `container_build_config` | voir `variables.tf` | Oui | Chemin/contenu du Dockerfile, contexte, `build_args`, dépôt cible, `base_image` pour le build personnalisé. |
| `container_image` | voir `""` | Oui | URI d'image pour `prebuilt` (requis alors — vérification au moment du plan), ou source de mise en miroir. |
| `container_image_source` | voir `"custom"` | Oui | `custom` compile l'application d'exemple avec Cloud Build ; `prebuilt` déploie `container_image` tel quel. |
| `container_resources` | voir `variables.tf` | Oui | Limites de CPU/mémoire (`cpu_request`, `mem_request` optionnels). |
| `db_password_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | voir `false` | Oui | Identique à ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | voir `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. |
| `enable_redis` | voir `false` | Oui | Injecte `REDIS_HOST`, `REDIS_PORT` et (sans authentification) `REDIS_URL`. Sans `redis_host`, l'hôte est la VM NFS (qui exécute Redis). |
| `job_execution_wait_timeout` | voir `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant d'avorter. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai d'attente global du build. Définissez-le au moins sur les durées d'expiration des tâches du job (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | voir `{}` | Oui | ID de secret Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les scripts de post-installation écrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `mysql_plugins` | voir `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après l'approvisionnement. Nécessite enable_mysql_plugins = true et un database_type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de la robustesse des mots de passe). Vérifiez la disponibilité des plugins pour votre version spécifique de MySQL dans Cloud SQL avant de les activer. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) lorsqu'il est appelé à partir d'un module wrapper, et non directement de cette variable. La définition de cette variable lors du déploiement autonome de App_CloudRun n'a aucun effet sur le déploiement. |
| `network_name` | voir `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `nfs_volume_name` | voir `"nfs-data-volume"` | Oui | Nom de volume utilisé sur la révision. |
| `postgres_extensions` | voir `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après l'approvisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) lorsqu'il est appelé à partir d'un module wrapper, et non directement de cette variable. La définition de cette variable lors du déploiement autonome de App_CloudRun n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | voir `""` | **Non** | CIDR de sous-réseau principal du VPC **intégré** (inline) (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, donc ce lab ne le modifie pas. |
| `redis_auth` | voir `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec AUTH activé, définissez ceci sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie peut être stockée dans l'état Terraform, restreignez donc l'accès à l'état. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://host:port) ; une fois défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe n'est jamais placé dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |
| `redis_host` | voir `""` | Oui | Hôte Redis explicite (par ex., une IP Memorystore). Memorystore n'est jamais auto-découvert. |
| `redis_port` | voir `"6379"` | Oui | Injecté en tant que `REDIS_PORT`. |
| `sql_instance_base_name` | voir `"app-sql"` | Oui | Nom de base pour une instance intégrée (inline) (autonome uniquement). |
| `sql_instance_name` | voir `""` | **Non** | Cible une instance spécifique au lieu de la découverte. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajout de destinataires d'alertes et de libellés de coûts, et exécution de Qdrant sous son propre compte de service au lieu de celui partagé par le client |
| Lab 3 — Identité de l'application | Définition du nom d'affichage et de la description, activation de la clé d'API de Qdrant, et modification de `application_version` pour tracer la nouvelle image et la nouvelle révision |
| Lab 4 — Exécution et mise à l'échelle | Dimensionnement du CPU et de la mémoire, et observation des raisons pour lesquelles Qdrant reste sur une seule instance et une seule révision |
| Lab 5 — Ingrédients, VPC et IAP | Observation de la nature strictement interne de Qdrant, constatation du refus par le module d'un trafic d'entrée public sans clé d'API, et sélection du mode de trafic sortant |
| Lab 6 — Variables d'environnement et secrets | Injection de variables d'environnement en clair et issues de Secret Manager, observation du déplacement automatique d'une variable au nom explicite de secret vers Secret Manager, et ajout de libellés et d'annotations sur le service |
| Lab 7 — Sauvegarde et maintenance | Observation du contenu copié par la sauvegarde planifiée en l'absence de base de données, observation du rôle du paramètre de rétention, et protection des collections à l'aide de snapshots Qdrant |
| Lab 8 — CI/CD et intégration GitHub | Activation de Binary Authorization et relecture de la politique ; parcours (ou exécution) du pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Observation du plan refusant les scripts SQL personnalisés sur un module sans base de données, et de l'effet de la sélection des champs du serveur NFS dans ce groupe |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Placement de Qdrant derrière un équilibreur de charge HTTPS global et un WAF — avec la clé d'API activée, ce que requiert le module |
| Lab 11 — Cloud Storage et NFS | Ajout de buckets et d'un point de montage GCS Fuse à côté de `/qdrant/storage`, preuve de la persistance des collections après un redémarrage, et observation des modifications apportées par `enable_nfs` |
| Lab 12 — Backend de base de données | Compréhension de la configuration « sans base de données » de Qdrant et observation du refus par le plan de la rotation et du proxy Cloud SQL |
| Lab 13 — Jobs et tâches planifiées | Ajout de vos propres jobs d'initialisation chaînés et d'un job planifié rapportant la taille du bucket de stockage de Qdrant |
| Lab 14 — Observabilité et santé | Ajustement des sondes `/readyz` et `/livez` de Qdrant, observation de la nécessité d'un point de terminaison public pour le test de disponibilité, et ajout d'une politique d'alerte personnalisée |
| Lab 23 — Contrôles de service VPC et journalisation d'audit | Activation de la journalisation d'audit détaillée et tentative d'établissement d'un périmètre VPC-SC, avec vérification de sa création effective |
