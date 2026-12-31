---
title: "Evolution API sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez Evolution API sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/EvolutionAPI_CloudRun.md @ ce7fdd13 sha256:f1ad03a15242 -->

# EvolutionAPI sur Cloud Run — Guide de lab {#evolutionapi-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/EvolutionAPI_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 40 à 50 minutes, dont la majeure partie à attendre le premier déploiement ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble du lab de bout en bout prend environ 7 à 8 heures.

Evolution API est une passerelle WhatsApp open-source : un serveur Node.js qui expose une API REST pour
créer des « instances » WhatsApp (chacune correspondant à une session téléphonique liée), envoyer et recevoir des messages,
et transférer des événements vers des webhooks. Le module **Evolution API on Cloud Run** l'exécute en tant que service Cloud Run
v2 (gen2) sur le port **8080**, adossé à Cloud SQL pour **PostgreSQL 15** et un cache Redis. Il
s'agit d'un wrapper léger : les éléments spécifiques à Evolution-API proviennent de la configuration partagée de l'application Evolution API —

- une image légère construite avec Cloud Build `FROM evoapicloud/evolution-api:<tag>` (le `application_version = "v2.1.1"` par défaut ; `latest` est également associé à `v2.1.1`), dont le point d'entrée (`cloud-entrypoint.sh`) assemble `DATABASE_CONNECTION_URI` et `CACHE_REDIS_URI` à partir des variables `DB_*` et `REDIS_*` de la plateforme, attend la socket Cloud SQL, puis exécute les migrations Prisma propres à l'image et démarre le serveur ;
- une clé API globale générée, stockée dans Secret Manager et injectée en tant que `AUTHENTICATION_API_KEY`
  (nécessaire pour chaque appel d'administration et d'instance) ;
- un job `db-init` qui crée le rôle de base de données et la base de données et transmet le schéma `public` à 
  l'utilisateur de l'application, ainsi qu'un compartiment `storage`.

Tout le reste (réseau, secrets, jobs, sauvegardes, sécurité et surveillance) provient du
socle App_CloudRun.

Les valeurs par défaut sont **toujours activées** : une instance maintenue au chaud (`min_instance_count = 1`), au maximum une 
(`max_instance_count = 1`), et un processeur alloué 24h/24 (`cpu_always_allocated = true`) à 
2 vCPU / 4 Gio. C'est délibéré — une session WhatsApp est un socket persistant maintenu en mémoire de l'instance — et cela facture une instance 24h/24, 7j/7 (Lab 4).

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur la messagerie 
WhatsApp elle-même. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez 
les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (Tâches 1 à 2).** Déployez une base de référence avec les paramètres par défaut et vérifiez-la, y compris un 
  appel API authentifié et la création d'une première instance. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Evolution API avec les valeurs par défaut, effectuer un appel API authentifié et identifier chaque ressource créée | 30–40 min | Référence | Aucun |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter Evolution API avec son propre compte de service au lieu de celui partagé par le tenant | 20–25 min | Non | Isolation uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage/la description de l'application, incrémenter `application_version` et tracer la nouvelle image et révision produites | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le processeur/la mémoire, comprendre pourquoi Evolution API reste toujours activé sur exactement une instance, et répartir le trafic entre les révisions | 30–40 min | Oui (instance toujours activée) | Aucun |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et placer une authentification Google devant Evolution API | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et gérées par Secret Manager, et voir les valeurs nommées comme des secrets migrées automatiquement vers Secret Manager | 20 min | Négligeable | Aucun |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et voir quel fichier une restauration lit réellement | 20–30 min | Faible | Aucune |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un bucket et faire exécuter ceux-ci par le module sur la base de données de l'application | 20–30 min | Non | Importer deux fichiers `.sql` (illustré) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS mondial, un WAF et un CDN devant Evolution API, sur un domaine nip.io ou personnalisé | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter des compartiments et un point de montage GCS Fuse, et découvrir à quoi sert réellement le partage NFS (Redis, pas les fichiers) | 25 min | Petit | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Voir quels paramètres de base de données sont dynamiques, lire la manière dont le point d'entrée se connecte et exécuter une rotation automatique des mots de passe de bout en bout | 30–40 min | Faible | Aucun |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter votre propre job après le job intégré `db-init` et ajouter un job planifié qui appelle l'API | 25 min | Petit | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Ajuster les sondes d'Evolution API, créer un test de disponibilité et une règle d'alerte personnalisée | 20 min | Petit | Aucun |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Voir quelles variables Redis atteignent Evolution API, comment son point d'entrée les transforme en `CACHE_REDIS_URI`, et pourquoi Redis ne peut pas être désactivé | 15 min | Non | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Evolution API depuis la plateforme RAD, appeler son API avec la clé générée et localiser
  chaque ressource provisionnée.
- Expliquer comment le module connecte Evolution API à PostgreSQL et Redis, et pourquoi il s'exécute sous la forme d'une
  unique instance toujours active.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployés.
- Reconnaître les paramètres affichés par ce module mais non utilisés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry, le serveur NFS qui exécute également
  Redis, et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer cela
  vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet
  cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**, et un quota régional de processeur Cloud Run pour une 
  instance 2 vCPU toujours active.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Le rôle IAM **Project Owner** (ou équivalent) sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de données (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Toutes les autres données — y compris tout ce qui concerne les labs de fonctionnalités — sont modifiées ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Un accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez une fois ces variables shell ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La Tâche 1 ajoute `SERVICE`, `SERVICE_URL`, `DB_SECRET` et `API_KEY`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les données indiquées par le lab et validez. La mise à jour exécute le même pipeline de plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan (plan-time) est attendu et instructif.** Plusieurs labs vous demandent de soumettre volontairement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis faites un **Revert** avant de commencer le lab suivant — sauf si un lab indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent, sauf si vous donnez à une entrée le même nom.
- **Vérification par relecture de l'objet déployé.** Un apply réussi prouve uniquement que Terraform s'est terminé. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste le point de terminaison. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'appliquaient proprement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **EvolutionAPI (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Rpassez en revue le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme build l'image du wrapper dans Cloud Build (`FROM evoapicloud/evolution-api:v2.1.1`),
   génère le mot de passe de la base de données et la clé API globale, exécute le job `db-init` (il attend
   PostgreSQL, crée ou met à jour le rôle et la base de données, et fait de l'utilisateur de l'application le propriétaire du
   schéma `public`), et démarre le service. Au premier démarrage, l'entrypoint attend environ deux
   minutes pour le socket Cloud SQL, puis Prisma crée le schéma avant que le serveur n'écoute, ce
   qui explique pourquoi la sonde de démarrage (startup) autorise jusqu'à environ huit minutes et demie. Les premiers déploiements prennent environ **20–35 minutes** (Cloud SQL et le build de l'image dominent).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~evolutionapi" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   API_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~evolutionapi-api-key" --format="value(name)" --limit=1)
   API_KEY=$(gcloud secrets versions access latest --secret="$API_SECRET" --project="$PROJECT")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"; echo "API key secret: $API_SECRET"
   ```

   Le secret de la clé API se nomme `secret-<tenant><hash>-evolutionapi-api-key` — d'après le préfixe
   du tenant, et non le nom complet du service — donc si vous exécutez deux déploiements d'Evolution API dans un même projet,
   choisissez celui dont le préfixe correspond à votre `$SERVICE`.

La configuration de base avec les valeurs par défaut : 2 vCPU / 4 GiB, CPU toujours alloué, exactement une instance (min 1,
max 1), sondes de démarrage et de vivacité HTTP sur `/`, socket Cloud SQL monté sur `/cloudsql`
(`enable_cloudsql_volume = true`), partage NFS sur `/opt/evolutionapi/storage`, Redis activé et
servi depuis le serveur NFS, et trois buckets — `gcs-$SERVICE-storage` provenant de la configuration
d'Evolution API, `gcs-$SERVICE-data` provenant de la liste par défaut `storage_buckets`, et celui du socle
`gcs-$SERVICE-backups`.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées (par exemple, 'my-project-123'). |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez qu'Evolution API est opérationnel. `/` est le chemin utilisé par les deux sondes, et il ne nécessite aucune clé :

   ```bash
   curl -s "$SERVICE_URL/"
   ```

   L'enregistrement du 2026-09-11 montre un 200 dont le corps commence par
   `{"status":200,"message":"Welcome to the Evolution API, it is working!","version":"2.1.1"}`
   (plus quelques champs supplémentaires). Une page 404 au style Google sur chaque chemin
   sans logs de requête signifierait en revanche que la permission d'invocation publique est manquante (Tâche 5).

2. Effectuez un appel authentifié. Chaque endpoint d'administration et d'instance vérifie l'en-tête `apikey`
   par rapport à `AUTHENTICATION_API_KEY` :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/instance/fetchInstances"                     # no key: rejected
   curl -s -H "apikey: $API_KEY" "$SERVICE_URL/instance/fetchInstances"                                 # []  on a fresh deploy
   ```

3. **Créer une première instance** (une session WhatsApp qui n'est pas encore appairée) :

   ```bash
   curl -s -X POST "$SERVICE_URL/instance/create" -H "apikey: $API_KEY" -H "Content-Type: application/json" \
     -d '{"instanceName":"lab","integration":"WHATSAPP-BAILEYS","qrcode":true}' | head -c 400; echo
   curl -s -H "apikey: $API_KEY" "$SERVICE_URL/instance/fetchInstances" | head -c 400; echo
   ```

   Sur la variante GKE, l'enregistrement du 2026-09-11 montre que cette création renvoie **201** et que l'instance
   survit au remplacement d'un pod, car l'état de l'instance est stocké dans PostgreSQL ; cela n'a pas
   été répété sur Cloud Run. Appairer un téléphone signifie scanner le code QR renvoyé avec WhatsApp — non
   pratiqué pour ce guide.

   **La clé API est le seul identifiant.** Il n'y a pas de compte utilisateur ou de page de connexion devant
   l'API : toute personne détenant la clé peut créer des instances et envoyer des messages, et le service est
   public par défaut. Conservez la clé dans Secret Manager et traitez-la comme permanente — les instances et
   les intégrations qui l'utilisent cessent de fonctionner si elle change.

4. Observez comment l'entrypoint s'est connecté :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=300 \
     | grep "cloud-entrypoint"
   ```

   Attendez-vous à `Cloud Run: Postgres over Cloud SQL socket /cloudsql/…`,
   `Built CACHE_REDIS_URI from REDIS_HOST (<nfs-ip>:6379)`, une ligne `SERVER_URL:` avec l'adresse `run.app` (Evolution API
   l'intègre dans les URL des codes QR et des rappels webhook), `Cloud SQL socket ready after ~Ns.`, et le
   transfert à Prisma et au serveur.

5. Découvrez ce que la ligne de base a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~evolutionapi" --format="value(name)"
   # the DB password plus secret-<tenant><hash>-evolutionapi-api-key
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   ```

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts, et exécuter
> Evolution API sous son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des libellés · basculer l'identité d'exécution vers un compte de service dédié · découvrir comment fonctionne la barrière optionnelle IAM-deny et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire de projet (Owner) seul ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Yes | Adresses e-mail des utilisateurs autorisés à accéder via IAM et à recevoir les alertes de surveillance (par exemple, ['admin@example.com']) |
| `resource_labels` | `{}` | Yes | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module (par exemple, &#123; env = "prod", team = "support" }) |
| `dedicated_service_account_id` | `""` | **No** | Exécute cette application sous son PROPRE compte de service (cet identifiant de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié n'obtient que les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et vice-versa. À utiliser pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer un déploiement en cours peut casser une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **No** | Isole cette application au sein d'un projet partagé : ses secrets, buckets, services et jobs sont étiquetés, et une politique de refus IAM (deny) permet uniquement à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Adresses e-mail des personnes autorisées à accéder aux ressources cloisonnées de cette application lorsque fence_enabled est actif : quiconque déploie l'application et les administrateurs de secours (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "messaging" } # lowercase keys/values
dedicated_service_account_id = "evolutionapi-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles liaisons IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois politiques d'alerte, à des modifications de libellés sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: evolutionapi-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~evolutionapi-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Evolution API still works under the new identity (API key secret, database and Redis reachable)
curl -s -o /dev/null -w "%{http_code}\n" -H "apikey: $API_KEY" "$SERVICE_URL/instance/fetchInstances"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application dans le tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour voir l'attribution par secret :
  `gcloud secrets get-iam-policy "$API_SECRET" --project="$PROJECT"`.
- **Barrière (parcours de lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réaffecte chaque job et le service ; faites-le
  pendant une période calme — la nouvelle révision supprime tous les sockets WhatsApp actifs et les sessions
  se reconnectent. Le réinitialiser remet Evolution API sur le compte partagé.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (il est lié à l'application) ; le compte partagé ne l'est pas.
- `support_users` sont de véritables attributions IAM sur le projet, pas seulement des destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

Rétablir le compte crée une nouvelle révision s'exécutant en tant que compte partagé ; le compte dédié est supprimé par l'apply.

---


---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et la version de l'application, et suivre une montée de version jusqu'à une nouvelle image et une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · incrémenter `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"evolutionapi"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run et les secrets Secret Manager. (par ex., 'evolutionapi') |
| `display_name` | `"Evolution API"` | Oui | Nom lisible par l'homme pour l'application. Affiché dans l'interface de la plateforme. (par ex., 'Evolution API') |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. (par ex., 'Evolution API WhatsApp gateway sur Cloud Run') |
| `application_version` | `"v2.1.1"` | Oui | Tag de l'image Evolution API. Incrémentez pour déclencher un nouveau build d'image et une nouvelle révision. (par ex., 'v2.1.1', 'latest'). |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
display_name        = "Evolution API (lab)"               # free text, safe to change any time
description         = "Evolution API module lab walkthrough"
application_version = "<evolution-api-release>"           # a tag published for evoapicloud/evolution-api; was v2.1.1
```

**Ce que cela fait dans ce module.** `application_version` est transmis au build de l'image en tant qu'argument
`EVOLUTIONAPI_VERSION` (`latest` est mappé sur `v2.1.1`), il sélectionne donc la version
d'Evolution API et étiquette également l'image dans Artifact Registry ; choisissez un tag qui existe pour
`evoapicloud/evolution-api` sur Docker Hub. `description` devient la description
du service Cloud Run. `display_name` nomme le tableau de bord Cloud Monitoring
(`<display_name> - Cloud Run Dashboard (…)`), qui n'existe qu'une fois la surveillance configurée
(destinataires d'alertes, règles d'alerte ou test de disponibilité — Labs 2 et 14).

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour** avec le mode avancé. Le changement de version exécute Cloud Build (~3–5 min) et crée une nouvelle révision ; les champs de nom mettent à jour le service en place. Rien n'est détruit. **Ne pas passer à une version antérieure** à celle qui est déjà en cours d'exécution : les migrations Prisma ne vont que dans le sens avancer.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Image tag and APP_VERSION follow application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect …/evolutionapi:<evolution-api-release> (or its digest)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 APP_VERSION   # expect <evolution-api-release>

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

`curl -s "$SERVICE_URL/"` signale désormais le nouveau `version`, et `fetchInstances` liste toujours l'instance `lab` de la Tâche 2 — elle réside dans PostgreSQL, et non dans la révision. La nouvelle révision supprime bien les sockets WhatsApp actifs ; les sessions appairées se reconnectent à partir de l'état stocké.

#### Pour aller plus loin {#explore-further-1}

- Définissez `application_version = "latest"` et réappliquez : le tag `latest` est réutilisé, il est donc impossible de deviner ce qui s'exécute à partir du tag. Lisez plutôt le **digest** de l'image à partir de la révision (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Réappliquez avec la *même* version : aucun nouveau build ni aucune nouvelle révision n'est créé — une reconstruction nécessite un changement de version.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ou `tenant_id`) après le premier déploiement**, même si le formulaire n'affiche pas d'avertissement. Tous deux sont intégrés dans le nom de chaque ressource ; un changement crée un service, une base de données, des buckets et des secrets flambant neufs, tout en rendant les anciens orphelins ou en les détruisant.
- `application_name` plus `tenant_id` doivent respecter le budget de nommage de 63 caractères — une vérification au moment du plan rejette les noms trop longs.

#### Rétablir {#revert-1}

Restaurez `display_name = "Evolution API"` et `description = "Evolution API - WhatsApp Business API gateway"`. Laissez `application_version` sur la version que vous avez choisie ; revenir à `v2.1.1` n'est sûr que si elle n'est pas plus ancienne que celle actuellement en cours d'exécution.

---


---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner correctement Evolution API, comprendre pourquoi elle est toujours active sur exactement une
> instance, et déployer en toute sécurité avec le fractionnement du trafic.

**Vous allez :** modifier le CPU/la mémoire, relire les paramètres de fonctionnement en continu (always-on), étiqueter et répartir le trafic entre les révisions, et voir quels champs d'exécution sont actifs.
**Durée :** 30 à 40 min · **Coût :** les **valeurs par défaut** facturent déjà une instance 2 vCPU / 4 GiB fonctionnant en continu 24h/24 ; le dimensionnement de ce lab réduit cela · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `"custom"` | Oui | Détermine la source de l'image de conteneur. Utilisez « prebuilt » pour déployer directement une image existante, ou « custom » pour builder une image modifiée à partir du code source à l'aide de Cloud Build. |
| `container_image` | `""` | Oui | URI complète de l'image de conteneur à déployer. Laissez vide pour utiliser l'image EvolutionAPI par défaut. |
| `cpu_limit` | `"2000m"` | Yes | Limite de processeur allouée à chaque instance de conteneur. (par ex., '2000m') |
| `memory_limit` | `"4Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. EvolutionAPI requiert au moins 2Gi pour un fonctionnement fiable. (par ex., '4Gi') |
| `cpu_always_allocated` | `true` | Oui | Lorsque défini sur true, le CPU est alloué en tout temps (cpu_idle=false, facturation basée sur l'instance). Défini par défaut sur TRUE : Evolution API maintient des connexions de socket WhatsApp (Baileys) persistantes et traite les webhooks/messages entrants sans requête HTTP entrante, de sorte que la limitation basée sur les requêtes (throttling) supprimerait les connexions actives. Ne le définissez PAS sur false à moins de l'utiliser uniquement de manière interactive et de tolérer les reconnexions. |
| `container_resources` | `null` | Yes | Limites de ressources processeur et mémoire allouées à chaque instance de conteneur. cpu_limit est spécifié en millicores (par ex., '2000m'). memory_limit est spécifié en Mo ou Go (par ex., '4Gi'). Lorsqu'il est défini, remplace cpu_limit et memory_limit. |
| `min_instance_count` | `1` | Oui | Nombre minimal d'instances de conteneur Cloud Run à maintenir en cours d'exécution. Défini par défaut sur 1 : Evolution API maintient des connexions de socket WhatsApp en mémoire, une instance doit donc rester active (warm). (par ex., 1) |
| `max_instance_count` | `1` | Oui | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Figé à 1 : les sessions de socket WhatsApp sont conservées par instance et ne sont pas partagées entre les révisions (réplicas), de sorte qu'un passage à l'échelle (scale out) fragmente les connexions actives. (par ex., 1) |
| `container_port` | `8080` | Oui | Port TCP sur lequel Evolution API écoute à l'intérieur du conteneur. Par défaut, 8080 (SERVER_PORT). |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez « gen2 » (recommandé). |
| `timeout_seconds` | `300` | Yes | Durée maximale d'une requête en secondes avant que Cloud Run ne renvoie une erreur 504. (par ex., 300) |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un proxy d'authentification Cloud SQL en sidecar pour des connexions sécurisées via socket Unix à PostgreSQL. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run. |
| `service_labels` | `{}` | Oui | Étiquettes personnalisées appliquées à la ressource de service Cloud Run. |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image du conteneur dans Artifact Registry avant le déploiement. Toujours vrai pour EvolutionAPI (image Docker Hub). |
| `traffic_split` | `[]` | Yes | Allocation du trafic entre les réplicas Cloud Run pour les déploiements canaris. |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le service Cloud Run. (par ex., 'http1' ou 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers pour le socket Unix Cloud SQL Auth Proxy. (par ex., '/cloudsql') |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit            = "1000m"   # 1 vCPU
memory_limit         = "2Gi"     # the floor the module's own description gives for Evolution API
cpu_always_allocated = true      # keep: WhatsApp sockets and inbound events need CPU with no request
min_instance_count   = 1         # keep: an absent instance holds no session at all
max_instance_count   = 1         # keep: sessions are per instance and not shared
timeout_seconds      = 600
service_labels       = { tier = "messaging" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et **d'une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 1000m` (ou `'1'`), `memory: 2Gi`, `minScale: '1'`, `maxScale: '1'`,
`cpu-throttling: 'false'` (toujours alloué), `timeoutSeconds: 600`, ainsi que votre libellé (label) et
votre annotation. Confirmez ensuite que l'instance reste active : attendez 20 minutes sans trafic et chronométrez une requête — elle doit répondre en bien moins d'une seconde au lieu de subir un démarrage à froid (cold start). Le fait de savoir si 1 vCPU /
2 GiB suffisent pour votre volume de messages n'a jamais été mesuré.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"
```

#### Pour aller plus loin {#explore-further-2}

- **Fractionnement du trafic / canari.** Listez les révisions, puis envoyez 10 % vers la plus récente et conservez 90 % sur la précédente, avec une balise stable pour chacune :

  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" --limit=2
  ```

  ```hcl
  traffic_split = [
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 10, tag = "canary" },
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "<previous-revision-name>", percent = 90, tag = "stable" },
  ]
  ```

  Vérifiez avec `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"` ;
  chaque balise obtient sa propre URL (`https://canary---...run.app`). Les entrées dont la somme n'est pas égale à 100, ou une entrée REVISION sans `revision`, entraînent l'échec du plan.
- **Pourquoi un fonctionnement en continu.** Les descriptions du module lui-même en donnent les raisons : une session WhatsApp est un socket maintenu en mémoire dans l'instance, et les messages entrants ainsi que les livraisons de webhooks arrivent sans requête HTTP pour réveiller l'instance. `min_instance_count = 0` permettrait à Cloud Run de supprimer l'instance environ 15 minutes après la dernière requête, emportant chaque session avec elle ; `cpu_always_allocated =
  false` conserve l'instance mais limite son CPU entre les requêtes. Aucune de ces options n'a été mesurée sur ce module ; les descriptions déconseillent les deux.
- `container_resources`, lorsqu'il est défini, **remplace** `cpu_limit` et `memory_limit` : le wrapper l'applique par-dessus le propre dimensionnement de la configuration d'Evolution API. Laissez-le `null` et utilisez les deux champs simples.
- `container_image_source = "prebuilt"` ignore le build allégé. Le point d'entrée qui assemble
  `DATABASE_CONNECTION_URI` et `CACHE_REDIS_URI` n'existe que dans le build personnalisé, de sorte qu'une image standard
  démarre sans URL de base de données ; et avec `container_image` laissé vide, le module se replie sur
  `atendai/evolution-api`, un espace de noms (namespace) que le Dockerfile du module indique comme étant désormais soumis à des restrictions pour les tirages (pulls) anonymes. Conservez `custom`.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- `memory_limit` en dessous de 2Gi est inférieur aux recommandations du module pour Evolution API.
- `container_port` doit rester à 8080 — la configuration d'Evolution API définit `SERVER_PORT = "8080"`.
- N'augmentez pas `max_instance_count` au-delà de 1. Les sessions sont propres à chaque instance, une deuxième instance les fragmente donc ; et une répartition du trafic (traffic split) qui envoie des requêtes à deux révisions à la fois produit le même effet tant qu'elle dure.
- `execution_environment = "gen1"` est refusé au moment du plan lorsque NFS est activé.
- `min_instance_count = 1` est ce qui rend le test de disponibilité du Lab 14 possible ; revenir à 0 supprime le test de disponibilité.

#### Rétablir {#revert-2}

```hcl
cpu_limit            = "2000m"
memory_limit         = "4Gi"
cpu_always_allocated = true
min_instance_count   = 1
max_instance_count   = 1
timeout_seconds      = 300
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

Le retour arrière (rollback) crée une révision supplémentaire et rétablit la configuration par défaut de 2 vCPU / 4 GiB en fonctionnement en continu.

---


---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent atteindre l'URL `run.app` d'Evolution API et exiger une
> connexion Google avant qu'une requête n'atteigne l'API.

**Vous allez :** restreindre l'ingress et observer le code 404 distinct · choisir un mode d'egress · lire (ou appliquer) l'IAP et voir les barrières de sécurité (guardrails) au moment du plan.
**Temps :** 15 min (ingress/egress) ; +15 min pour l'IAP · **Coût :** aucun · **Prérequis / configuration externe :** l'IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs & Services (API et services) → OAuth consent screen (Écran de consentement OAuth)) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Contrôle quelles sources de trafic peuvent accéder au service Cloud Run. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Contrôle quel trafic sortant est acheminé via le VPC. |
| `enable_iap` | `false` | **No** | Active Identity-Aware Proxy pour exiger une authentification par identité Google. |
| `iap_authorized_users` | `[]` | Yes | Utilisateurs autorisés à accéder via l'IAP. (ex. : ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Groupes Google autorisés à accéder via l'IAP. (ex. : ['group:support@example.com']) |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'ingress (aucune configuration externe requise) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place (in-place), environ 2 minutes. Pas de nouvelle base de données ni de modifications de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite de nouveau `ingress_settings = "all"` et confirmez que `/` renvoie 200.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : une URL `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"` non authentifiée
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant d'utilisateur autorisé accède au JSON de bienvenue `/`.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme invoqueur et l'absence de `allUsers`.
- **Mesures de protection (guardrails), sans marque :** configurez `enable_iap = true` sans aucun utilisateur, ou dans un projet sans
  écran de consentement. Le plan échoue avant qu'aucun changement ne soit effectué. C'est délibéré : l'activation d'IAP
  supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Evolution API
  inaccessible à tout le monde.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine le trafic sortant d'Evolution API — les connexions
  WhatsApp et les livraisons de webhooks — via Cloud NAT. Vérifiez que le service répond toujours par 200. Cela
  n'a pas été mesuré avec une session appairée.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = entrée (ingress) interne ;
  page `Error 404 (Not Found)!!1` de Google = permission d'invoqueur manquante ; une erreur 404 au format JSON provenant d'Evolution
  API elle-même = chemin incorrect.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le `enable_cdn` du Lab 10.
- IAP est conçu pour les navigateurs. Les clients et les webhooks qui appellent l'API avec seulement un en-tête `apikey`
  ne peuvent pas passer par une authentification IAP. IAP convient donc à un déploiement réservé aux administrateurs, et non à un déploiement qui reçoit des
  appels d'autres systèmes. La clé d'API reste obligatoire derrière IAP.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

La désactivation de l'IAP rétablit la liaison d'invoker public.

---


---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre la configuration et les identifiants à Evolution API en toute sécurité, et voir le module
> empêcher l'affichage des valeurs sensibles en clair.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret Secret Manager existant · observer la conversion automatique d'une variable au nom d'identifiant en secret.
**Temps :** 20 min · **Coût :** négligeable (un ou deux secrets) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en clair injectées dans la révision Cloud Run. À utiliser pour la configuration non sensible d'Evolution API. (par ex., &#123; CONFIG_SESSION_PHONE_CLIENT = "Evolution" }) |
| `secret_environment_variables` | `{}` | Yes | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `explicit_secret_values` | `{}` | Yes | Valeurs sensibles brutes écrites directement dans Secret Manager lors du déploiement. À utiliser lorsque la valeur du secret est connue au moment du plan et doit être injectée sans référencer un secret existant. Toutes les valeurs sont traitées comme sensibles. (ex. : &#123; MY_API_KEY = "secret-value" }) |
| `secret_propagation_delay` | `30` | Yes | Secondes à attendre après la création d'un secret avant de continuer. (ex. : 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de rotation des secrets dans Secret Manager. (ex. : '2592000s' pour 30 jours) |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que vous allez référencer (épinglé à votre région, ce qui est requis pour les projets gérés par RAD) :

```bash
printf 'lab-secret-value' | gcloud secrets create evolutionapi-lab-marker --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
environment_variables = {
  LOG_LEVEL          = "ERROR,WARN,INFO"       # overrides the module's own LOG_LEVEL = "ERROR"
  EVO_LAB_MARKER     = "group-6"
  LAB_WEBHOOK_TOKEN  = "not-a-real-token"      # credential-named: will be moved to Secret Manager
}
secret_environment_variables            = { EVO_LAB_SECRET = "evolutionapi-lab-marker" }
protect_sensitive_environment_variables = true
secret_propagation_delay                = 60
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Attendez-vous à un nouveau secret (pour `LAB_WEBHOOK_TOKEN`), à des attributions IAM sur les secrets et à une nouvelle révision.
Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "name: (LOG_LEVEL|EVO_LAB_MARKER|EVO_LAB_SECRET|LAB_WEBHOOK_TOKEN|AUTHENTICATION_API_KEY)" -A4
gcloud secrets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE-env-lab-webhook-token"
```

Attendu : `LOG_LEVEL` et `EVO_LAB_MARKER` ont des lignes `value:` en texte clair ; `EVO_LAB_SECRET`,
`LAB_WEBHOOK_TOKEN` et les propres `AUTHENTICATION_API_KEY` du module ont des blocs `secretKeyRef` (pas de
texte brut) ; un secret nommé `secret-$SERVICE-env-lab-webhook-token-...` existe. Vos
`environment_variables` sont fusionnées **par-dessus** celles du module (`LOG_LEVEL`, `DATABASE_*`,
`CACHE_REDIS_*`, `SERVER_*`), de sorte que le même nom remplace la valeur du module.

#### Pour aller plus loin {#explore-further-4}

- Définissez `protect_sensitive_environment_variables = false` et relancez l'apply : `LAB_WEBHOOK_TOKEN` s'affiche
  désormais en texte clair pour toute personne ayant un accès en lecture au service — c'est la raison pour laquelle la valeur par défaut est `true`.
- Référencez un secret qui n'existe pas : le plan affiche un avertissement le mentionnant (il n'échoue pas),
  et la révision échoue ensuite à démarrer car le secret ne peut pas être résolu.
- **Webhook global.** Evolution API lit ses paramètres dans des variables d'environnement ; son webhook
  global, par exemple, est configuré avec des variables telles que `WEBHOOK_GLOBAL_ENABLED` et
  `WEBHOOK_GLOBAL_URL` (noms issus de la documentation d'Evolution API, et non de ce module). L'acheminement des
  webhooks n'a pas été testé pour ce guide.

#### Points de vigilance {#watch-out-for-4}

- Les secrets sont lus lorsqu'une instance démarre. L'ajout d'une nouvelle version d'un secret référencé n'est pris en compte par
  Evolution API qu'au prochain réplica ou redémarrage d'instance.
- Ne surchargez pas `DATABASE_ENABLED`, `DATABASE_PROVIDER`, `CACHE_REDIS_ENABLED` ou
  `AUTHENTICATION_TYPE` : le point d'entrée et le câblage de la base de données s'attendent aux valeurs du module.
- Dans un projet géré par RAD, les secrets doivent être épinglés à la région de déploiement ; un secret avec réplication automatique (globale) est refusé par la politique d'emplacement.

#### Rétablir {#revert-4}

```hcl
environment_variables                   = {}
secret_environment_variables            = {}
protect_sensitive_environment_variables = true
secret_propagation_delay                = 30
```

Supprimez ensuite le secret que vous avez créé : `gcloud secrets delete evolutionapi-lab-marker --project="$PROJECT" --quiet`.

---


---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier les sauvegardes de la base de données, en lancer une à la demande et restaurer un dump dans la base de données.

**Vous allez :** modifier le calendrier et la conservation des sauvegardes · exécuter une sauvegarde à la demande et trouver le fichier · apprendre quel fichier une restauration lit réellement.
**Durée :** 20 à 30 min · **Coût :** faible (stockage bucket) · **Prérequis / configuration externe :** aucun. Une restauration nécessite un dump de votre cru stocké dans `gs://gcs-$SERVICE-backups/` ; la configuration d'Evolution API ne fournit aucun exemple de dump.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron pour la sauvegarde automatisée de la base de données. (ex. : '0 2 * * *') |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde. (ex. : 7) |
| `enable_backup_import` | `false` | **Non** | Déclenche un job d'import de base de données ponctuel lors du déploiement. |
| `backup_source` | `"gcs"` | **Non** | Source pour l'import de la sauvegarde : 'gcs' ou 'gdrive'. |
| `backup_file` | `"backup.sql"` | **Non** | Nom du fichier de sauvegarde à importer. Pour une source GCS, indiquez le nom du fichier dans le bucket de sauvegardes (ex. : 'backup.sql'). Pour une source Google Drive, indiquez l'ID du fichier. Utilisé uniquement lorsque enable_backup_import est défini sur true. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde. (ex. : 'sql', 'gz') |

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

**Restauration (lue depuis le code, non exécutée sur ce module).** Une sauvegarde va uniquement dans une base de données **vide** ; sur un site qui contient des données, l'import s'arrête et ne modifie rien. Effectuez donc un deuxième déploiement avec un autre `application_name` et un autre `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom du fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis définissez `enable_backup_import = false`.

#### Étape 2 — Appliquer {#step-2--apply-5}

**Mise à jour**. Met à jour le job Cloud Scheduler et le paramètre de rétention du job de sauvegarde (~2 min). Une mise à jour de restauration ultérieure exécute le job d'import ; l'apply échoue de manière visible si l'import se termine par un code de retour différent de zéro.

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Schedule and retention
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)


# Take a backup now and find the file
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"
```

Attendez-vous au nouveau calendrier, à une règle de cycle de vie unique qui supprime uniquement `unfinished-backups/` après 2 jours
(les 21 jours sont appliqués par le job de sauvegarde : à partir de sa prochaine exécution, il supprime les archives dans `backups/`
plus anciennes que cela et conserve les trois plus récentes) et à un nouveau fichier de dump dans le bucket de sauvegardes. Le dump
contient les tables d'Evolution API (les instances, l'état de leur session WhatsApp, les contacts, les conversations et les messages stockés
[le module active tous ces commutateurs `DATABASE_SAVE_*`]). C'est tout ce dont il est besoin pour
rétablir les sessions ; rien de ce dont l'application a besoin ne réside sur le partage NFS.

#### Pour aller plus loin {#explore-further-5}

- Déclencher le chemin planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- Restaurez l'un de vos propres exports : copiez-le dans le bucket de sauvegardes et définissez `backup_file` sur son nom de fichier brut. Sur une base de données restaurée, une session appairée peut ou non se reconnecter (non testé).

#### Points de vigilance {#watch-out-for-5}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour.
- `backup_file` est un nom de fichier, et non un URI. Un nom incorrect fait échouer le job d'importation, ainsi que l'apply.
- Un import qui échoue avec `password authentication failed` signifie généralement que le mot de passe de la base de données et le secret ont divergé (voir le Lab 12, `database_password_length`) ; réexécutez `$SERVICE-db-create`.

#### Rétablir {#revert-5}

```hcl
enable_backup_import  = false
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

Si vous avez exécuté une restauration, définissez `enable_backup_import = false` dans le même retour arrière (rollback).

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer Binary Authorization pour le service, observer ce qu'il fait et ne fait pas, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre depuis le service et ses dépendances associées · observer une vérification au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build lors d'un push · *(externe)* promouvoir une release à travers dev → staging → prod.
**Durée :** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Coût :** nul (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour CI/CD uniquement — un dépôt GitHub que vous contrôlez et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit une installation de l'application Cloud Build GitHub. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur Cloud Build pour le déploiement automatique depuis GitHub. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub. (ex. : 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Oui | Token d'accès personnel GitHub pour l'authentification Cloud Build. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée pour le déclencheur Cloud Build. |
| `enable_cloud_deploy` | `false` | **Non** | Fait basculer la CI/CD des déploiements directs Cloud Build vers un pipeline Cloud Deploy. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images sont refusées uniquement lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Binary Authorization (pas de configuration externe) :

```hcl
enable_binary_authorization = true
```

Le mode d'évaluation de la politique reste sur la valeur par défaut du socle, `ALWAYS_ALLOW` (observer, ne rien
bloquer) : `binauthz_evaluation_mode` est un champ de groupe 0 masqué sur ce module et le wrapper ne
le transmet pas, il ne peut donc pas être modifié depuis le formulaire.

CI/CD (externe — uniquement si vous disposez d'un dépôt et d'identifiants) :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"        # or github_app_installation_id = "<installation-id>"
cicd_trigger_config   = { branch_pattern = "^main$", ignored_files = ["**.md"] }
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Mise à jour**. `enable_binary_authorization` n'est pas modifiable sans risque : le service est mis à jour avec une référence de politique Binary Authorization et l'image est signée (~5 min). CI/CD ajoute la connexion, le lien vers le dépôt et le déclencheur (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Binary Authorization is set on the service (and on any additional_services sibling)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i "binary-authorization"
# expect run.googleapis.com/binary-authorization: default

# The project policy and its evaluation mode
gcloud container binauthz policy export --project="$PROJECT"
gcloud container binauthz attestors list --project="$PROJECT"
```

Si vous avez configuré CI/CD :

```bash
gcloud builds triggers list --project="$PROJECT" --region="$REGION" --format="table(name,disabled)"
# push a commit to the matching branch, then:
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=5 --format="table(id,status,createTime)"
```

Attendez-vous à un déclencheur dont le nom contient votre tenant et le nom de votre application, ainsi qu'à un nouveau build (et une nouvelle révision) pour chaque push sur la branche.

#### Pour aller plus loin {#explore-further-6}

- **Garde-fous.** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent au moment du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services des étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- Une politique plus stricte (`REQUIRE_ATTESTATION`) est définie dans `Services_GCP`, et non ici. Elle s'applique à l'ensemble du projet et refuse toute image qui n'a pas été signée par chaque attestateur spécifié dans la politique, y compris lors des retours arrière.
- Cloud Deploy constitue un **second chemin de code** : chaque étape possède son propre service, sa propre base de données et ses propres jobs. Un déploiement préconstruit Cloud Deploy met en miroir son image à la manière du chemin direct.
- Le jeton GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données de l'application dans le cadre d'un déploiement.

**Vous allez :** préparer deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils se sont exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** un bucket contenant vos fichiers `.sql` — ce lab utilise le propre bucket `gcs-$SERVICE-data` du module.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL personnalisés. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur root de la base de données. |

#### Étape 1 — Configurer {#step-1--configure-7}

Préparez deux scripts où le second dépend du premier, de sorte qu'un mauvais ordre échoue bruyamment :

```bash
printf 'CREATE TABLE IF NOT EXISTS lab_order (id SERIAL PRIMARY KEY, note TEXT);\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\n"                   > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://gcs-$SERVICE-data/sqlscripts/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "gcs-<service>-data"     # paste the real bucket name ($SERVICE expanded)
custom_sql_scripts_path     = "sqlscripts"
custom_sql_scripts_use_root = false                    # prove the app user has enough privilege
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Crée et exécute le job (~2 à 3 min).

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run jobs executions list --job="$SERVICE-custom-sql" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,status.succeededCount,status.failedCount)"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-custom-sql\"" \
  --project="$PROJECT" --limit=30 --format="value(textPayload)" | grep -E "Found|\.sql|CREATE|INSERT|ERROR"
```

Attendez-vous à `Found 2 SQL script(s)`, puis `01-create.sql` → `CREATE TABLE` avant `02-insert.sql` → `INSERT 0 1`, et aucun `relation does not exist`.

#### Pour aller plus loin {#explore-further-7}

- Ajoutez `03-grant.sql` avec `CREATE EXTENSION IF NOT EXISTS pg_trgm;` et relancez avec `use_root = false`, puis `true`, pour voir quelles instructions nécessitent l'utilisateur root.
- Définissez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe vide n'exécuterait rien silencieusement).

#### Points de vigilance {#watch-out-for-7}

- Chaque `.sql` sous le préfixe s'exécute à chaque apply où le job s'exécute — écrivez des scripts idempotents (`IF NOT EXISTS`).
- N'écrivez pas dans les tables propres d'Evolution API : Prisma gère ce schéma, et une migration ultérieure pourrait entrer en conflit avec votre modification.
- `use_root = true` exécute du SQL arbitraire avec les privilèges globaux de l'instance sur une instance **partagée**.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket/chemin ; faites un apply. Supprimez les fichiers mis en scène : `gcloud storage rm "gs://gcs-$SERVICE-data/sqlscripts/**"`. La table `lab_order` reste dans la base de données ; Evolution API l'ignore et les migrations Prisma ne touchent pas aux tables qu'elles ne possèdent pas.

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Evolution API derrière un équilibreur de charge HTTPS mondial doté d'un pare-feu
> d'application web, d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et commute le trafic entrant) · accéder à
Evolution API sur un nom d'hôte `nip.io` automatique · prouver que les sondes XSS et d'injection SQL sont bloquées · activer
le CDN.
**Durée :** 30 à 45 min (l'obtention du certificat prend le plus clair du temps) · **Coût :** oui — une règle de transfert
mondiale, une IP statique et une politique Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration
externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active le WAF Cloud Armor frontal d'un équilibreur de charge HTTPS global. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages CIDR IP autorisées pour l'accès administratif. |
| `application_domains` | `[]` | Oui | Noms de domaine personnalisés pour l'équilibreur de charge Cloud Armor. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS global. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneur sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de 30 fixée par Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. (ex. : 30)  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de 30 fixée par Services_GCP. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # see Watch out for: an API gains little from CDN
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à environ 15 à 17 nouvelles ressources (règle de sécurité, NEG, service backend, mappage d'URL, IP globale, certificat, proxy HTTPS, règles de transfert) et à une modification du trafic entrant (ingress) sur le service. L'apply prend
5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre
15 à 60 minutes supplémentaires.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Evolution API through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"                                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles
comprennent votre plage administrative, les règles préconfigurées SQLi/XSS/LFI/RCE et un blocage basé sur le taux, et les deux URL de sonde renvoient **403**.

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `whatsapp.<your-domain>` pointant vers `LB_IP`, puis définissez
  `application_domains = ["whatsapp.<your-domain>"]`. Surveillez le certificat avec
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le protocole HTTP sur le port 80 redirige vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- Vérifiez les accès au CDN avec `curl -sI "https://$LB_HOST/" | grep -i -E "age|cache"` lors de
  requêtes répétées. Les réponses d'Evolution API étant du JSON dynamique, attendez-vous à en voir peu, voire aucune.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- **`SERVER_URL` pointe toujours vers l'adresse `run.app`**, qui est désormais fermée. Le point d'entrée
  la définit à partir de `CLOUDRUN_SERVICE_URL` sauf si vous la configurez vous-même, et Evolution API l'intègre dans les URLs de codes QR
  et de rappels de webhook. Définissez
  `environment_variables = { SERVER_URL = "https://<lb-host>" }` (Lab 6) lorsque vous placez le service derrière l'équilibreur de charge.
- Les règles préconfigurées SQLi/XSS du WAF inspectent également les corps de requêtes ; le texte d'un message qui ressemble
  à une injection peut être bloqué avec une erreur 403. Non mesuré sur ce module — testez avec votre propre
  trafic avant de vous y fier.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est actif.
- Ne combinez pas le CDN avec IAP (Lab 5). Une API qui répond par du JSON par clé tire peu de profit d'un CDN ;
  `enable_cdn = false` est le paramètre judicieux ici.

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

Le retour arrière (rollback) supprime l'équilibreur de charge, la règle, le certificat et l'IP, et rétablit l'accès entrant (ingress) à votre
valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous avez créé.

---


---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** ajouter des buckets et un point de montage GCS Fuse, et découvrir à quoi sert réellement le
> partage NFS sur ce module.

**Vous allez :** ajouter un bucket et un point de montage GCS Fuse · prouver qu'un fichier sur le montage survit à un nouveau
réplica · constater que le partage NFS ne contient aucun fichier et est conservé pour Redis.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK
créent un anneau de clés et des clés KMS ; elles n'ont pas été testées lors du test de groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | voir `variables.tf` | **Non** | Liste des buckets GCS à provisionner pour l'application. |
| `enable_nfs` | `true` | **No** | Provisions a shared network folder (NFS) for EvolutionAPI attachment storage. |
| `nfs_mount_path` | `"/opt/evolutionapi/storage"` | **Non** | Chemin de système de fichiers à l'intérieur du conteneur où le volume NFS est monté (par ex. '/opt/evolutionapi/storage'). |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |
| `gcs_volumes` | `[]` | **Non** | Liste des buckets GCS à monter en tant que volumes du système de fichiers à l'aide de GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés CMEK KMS et active le chiffrement CMEK sur les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK sur le dépôt Artifact Registry. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },                                   # keep the default bucket
  { name_suffix = "media", storage_class = "STANDARD" },      # a new bucket for the mount
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-media` et déploie un nouveau réplica avec le volume. Le propre bucket
`gcs-$SERVICE-storage` du module provient de la configuration d'Evolution API, et non de cette liste,
il est donc conservé. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets list --project="$PROJECT" --format="table(name,versioning_enabled)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-media at /mnt/gcs-media, the NFS volume at /opt/evolutionapi/storage, and /cloudsql
```

**Write-restart-read on the mount.** Cloud Run n'ayant pas de shell dans lequel faire un exec, écrivez via le
bucket et relisez après une nouvelle révision :

```bash
echo "lab $(date -u)" | gcloud storage cp - "gs://gcs-$SERVICE-media/lab-marker.txt"
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud storage cat "gs://gcs-$SERVICE-media/lab-marker.txt"
```

L'objet se trouve dans le bucket et survit donc à toutes les révisions. Evolution API ne lit jamais
lui-même `/mnt/gcs-media` — le mount vous appartient. (La prochaine **Update** supprime
à nouveau la variable `LAB_RESTART` ; c'est sans danger. Cela entraîne également
la déconnexion momentanée des sockets WhatsApp en direct `update`.)

**À quoi sert le partage NFS.** `enable_nfs = true` monte le partage sur
`/opt/evolutionapi/storage`, et la description de la variable indique qu'il est destiné au stockage des pièces jointes.
Le relevé du 11-09-2026 a montré ce chemin monté et **vide** : Evolution API conserve les instances,
les sessions et les messages dans PostgreSQL, et rien dans ce module ne le pointe vers ce chemin. Le partage
reste indispensable car le serveur NFS héberge également Redis et `REDIS_HOST` a pour
adresse par défaut :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "name: (REDIS_HOST|NFS_SERVER_IP)"
```

Des valeurs égales signifient que désactiver NFS entraînerait Redis avec lui.

#### Pour aller plus loin {#explore-further-9}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- La suppression d'une entrée de `storage_buckets` (y compris la valeur par défaut `data`) supprime ce bucket ainsi que son contenu (`force_destroy` vaut true par défaut).
- Ne désactivez pas `enable_nfs` à moins de configurer également `redis_host` sur un autre serveur Redis : sans
  l'un ni l'autre, le plan échoue (`either redis_host must be set or enable_nfs must be true`), car
  Redis est obligatoire pour ce module (Lab 21). Déplacer `nfs_mount_path` ne modifie rien de ce
  que l'application utilise.

#### Rétablir {#revert-9}

```hcl
storage_buckets = [{ name_suffix = "data" }]
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-media` (avec votre marqueur) et retire le mount.

---


---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** voir quels paramètres de base de données sont actifs et faire pivoter le mot de passe de la base de données automatiquement sans perturber l'application.

**Vous allez :** identifier les variables qui nomment réellement la base de données · découvrir comment l'entrypoint se connecte · activer la rotation automatique des mots de passe et l'exécuter de bout en bout.
**Temps :** 30 à 40 min · **Coût :** faible (un job de rotation et un petit service de répartition) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL. Evolution API nécessite PostgreSQL. (ex. : 'POSTGRES_15') |
| `db_name` | `"evolution"` | Oui | Nom de la base de données PostgreSQL pour Evolution API. (ex. : 'evolution') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"evolution"` | Oui | Nom d'utilisateur de la base de données PostgreSQL pour Evolution API. (ex. : 'evolution') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe généré aléatoirement pour l'utilisateur de la base de données. Plage valide : 16-64. (par ex., 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS d'exécution interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc aucun retour arrière possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez cette valeur une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après la rotation du mot de passe avant de redémarrer le service Cloud Run. (par ex., 90) |

**Ce que chaque paramètre fait réellement dans ce module.**

- `db_name` et `db_user` ne nomment rien : la base de données et l'utilisateur portent le nom du service
  (`$SERVICE`, tirets convertis en underscores), et le socle injecte ces noms sous les variables `DB_NAME` et
  `DB_USER`. Les deux variables parviennent jusqu'à la configuration d'Evolution API et s'arrêtent là. (La
  valeur de repli (fallback) propre à l'entrypoint est `evolution`, utilisée uniquement si `DB_NAME`/`DB_USER` étaient absentes.)
- L'entrypoint construit `DATABASE_CONNECTION_URI` à partir des noms canoniques `DB_*`. Avec
  la valeur par défaut `enable_cloudsql_volume = true`, `DB_HOST` est le répertoire des sockets et l'URI utilise
  la forme sans autorité de Prisma `postgresql://<user>:<password>@localhost/<db>?host=/cloudsql/…&sslmode=disable`
  (le mot de passe est encodé en pourcentage). Les alias `db_*_env_var_name` constituent le groupe 0 (absents de ce
  formulaire) ; le wrapper les transmet, mais Evolution API ne les lit pas.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour (Update).** Ajoute le job de rotation, le service de dispatch, le déclencheur Eventarc et un compte de service dédié au gestionnaire de rotation (~4 min).

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_IP|DB_NAME|DB_USER"
```

Attendez-vous à `DB_HOST = /cloudsql/<project>:<region>:<instance>` (le répertoire des sockets), `DB_IP` = l'IP
privée, ainsi qu'à `DB_NAME` et `DB_USER` égaux au nom du service, et non à `evolution`.

À présent, effectuez une rotation du mot de passe de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
curl -s -o /dev/null -w "%{http_code}\n" -H "apikey: $API_KEY" "$SERVICE_URL/instance/fetchInstances"
```

Attendez-vous à `=== Rotation complete. New=… Old=… ===` et à une nouvelle version de `ENABLED` avec la précédente
`DISABLED` (conservée pour le retour arrière). Les instances lisent le mot de passe au démarrage. Pour prouver qu'une instance *neuve* utilise le nouveau mot de passe, forcez-la (effectuez une **Update** avec une modification sans conséquence, par exemple
`environment_variables = { ROTATION_CHECK = "1" }`) et appelez à nouveau `fetchInstances` — cela lit
la base de données. `/` seul ne suffit pas à prouver que la base de données est accessible. Une instance neuve incapable de s'authentifier ne démarre jamais : Prisma effectue les migrations et se connecte avant que le serveur n'écoute, de sorte que la révision échoue à sa sonde de démarrage et le trafic reste sur l'ancienne.

La rotation s'exécute également selon sa propre planification : `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Pour aller plus loin {#explore-further-10}

- Définissez `db_name = "labdb"` et appliquez : aucune base de données `labdb` n'apparaît (`gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT"`) et `DB_NAME` reste inchangé.
- Soumettez `database_type = "MYSQL_8_0"` et lisez l'erreur du plan : le module n'accepte que PostgreSQL 13–15 ou `NONE`. Soumettez `database_type = "NONE"` avec `enable_cloudsql_volume` toujours réglé sur `true` pour observer la seconde règle de validation. N'appliquez pas `NONE` — voir ci-dessous.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` interrompt la connexion s'il est modifié sur un déploiement en cours d'exécution.** Il écrit un nouveau mot de passe dans Secret Manager et détruit l'ancienne version alors que la base de données conserve l'ancien mot de passe. Pour corriger ce problème, réexécutez le job de base de données idempotent : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Utilisez `enable_auto_password_rotation` pour modifier les mots de passe.
- **Ne modifiez pas `database_type`.** MySQL est rejeté au moment du plan ; `NONE` franchit la règle de validation (avec `enable_cloudsql_volume = false`) mais laisse Evolution API sans base de données, et le serveur ne démarrera pas sans elle (car `DATABASE_ENABLED = "true"` et Prisma se connectent dès le démarrage).
- Lors du diagnostic d'un échec de connexion, une ligne `pg_hba.conf … no encryption` sous `password authentication failed` correspond à la nouvelle tentative sans SSL de psql, et non à une défaillance TLS — corrigez les identifiants.

#### Rétablir {#revert-10}

Définissez `enable_auto_password_rotation = false` et `db_name = "evolution"`, puis appliquez. Le job de rotation, le répartiteur, le déclencheur (trigger) et le compte du rotateur sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret.

---


---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs uniques et récurrents autour d'Evolution API sans perdre
> le job essentiel `db-init` du module.

**Vous allez :** enchaîner votre propre job après le job intégré `db-init` · ajouter un job planifié qui
appelle l'API · exécuter le job planifié à la demande.
**Temps :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des Cloud Run jobs exécutés pendant le déploiement pour initialiser EvolutionAPI. |
| `cron_jobs` | `[]` | Oui | Liste des tâches récurrentes planifiées pour la maintenance d'EvolutionAPI. |

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [
  { # your job, chained after db-init
    name = "lab-marker", description = "Log a marker after db-init"
    image = "alpine:3.19", depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"]
    args = ["echo 'lab init job ran' && date -u"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "instance-count", schedule = "17 3 * * *", image = "curlimages/curl:8.10.1"
  command = ["/bin/sh", "-c"]
  args = ["curl -s -H \"apikey: $AUTHENTICATION_API_KEY\" \"$SERVICE_URL/instance/fetchInstances\" | head -c 2000"]
  env_vars        = { SERVICE_URL = "<paste $SERVICE_URL>" }
  secret_env_vars = { AUTHENTICATION_API_KEY = "<paste $API_SECRET>" }   # env name -> secret name
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker`, `$SERVICE-instance-count` ainsi que le déclencheur Scheduler, et exécute
la chaîne d'initialisation dans l'ordre. Comptez environ 5 minutes. Le job cron accède à l'URL publique du service, il ne fonctionne donc
que lorsque `ingress_settings = "all"`.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "lab init job ran" + a timestamp

gcloud scheduler jobs describe "$SERVICE-instance-count-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-instance-count-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-instance-count\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # the instances JSON
```

Résultat attendu : chaque job d'initialisation a réussi dans l'ordre de la chaîne (`lab-marker` se termine après `db-init`), le
planificateur est `ENABLED` avec votre expression cron, et l'exécution manuelle renvoie dans les logs la liste des instances (l'instance `lab`
issue de la tâche 2). Un corps de réponse vide ou une erreur 401 indique que la clé ou l'URL collée est erronée.

#### Pour aller plus loin {#explore-further-11}

- Définissez `paused = true` sur l'entrée cron et relancez un apply : le job du planificateur devient `PAUSED`.
- Le job lit la clé API de la même manière que le service : `secret_env_vars` associe un nom de variable d'environnement au nom d'un secret de Secret Manager.

#### Points de vigilance {#watch-out-for-11}

- Les jobs répertoriés dans `initialization_jobs` s'exécutent **en plus** du job intégré `db-init`. Un job portant le même nom **remplace** le job intégré, il doit donc effectuer le même travail.
- `script_path` est relatif au répertoire du module, tel qu'indiqué.
- Les jobs d'initialisation contournent le point d'entrée d'Evolution API. Un job exécuté sur l'image d'Evolution API ne possède donc pas de `DATABASE_CONNECTION_URI` ; il ne voit que les variables `DB_*` de la plateforme. Les migrations Prisma ne constituent pas un job ici — elles s'exécutent dans le conteneur de service à chaque démarrage.
- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Le `db-init` par défaut du module revient ; vos jobs et le déclencheur sont supprimés.

---


---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** ajuster les sondes d'Evolution API en fonction de son temps de démarrage, obtenir un test de disponibilité (uptime check) qui vous alerte, et ajouter votre propre alerte sur métrique.

**Vous allez :** inspecter et ajuster les sondes en direct · créer un test de disponibilité sur `/` · ajouter une
alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité ; une instance toujours active est nécessaire — voir
ci-dessous) · **Prérequis :** `min_instance_count >= 1` (Lab 4) pour le test de disponibilité, et
`support_users` (Lab 2) si vous souhaitez recevoir des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup) de Cloud Run. EvolutionAPI présente un démarrage lent en raison de la migration de schéma. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration pour la sonde de vivacité Cloud Run. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage au niveau du service Cloud Run. Détermine à quel moment le conteneur est prêt à recevoir du trafic après son démarrage. EvolutionAPI présente un démarrage lent en raison de la migration de schéma lors du premier démarrage. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité au niveau du service Cloud Run. Vérifie périodiquement si le conteneur en cours d'exécution est sain. En cas d'échec pendant failure_threshold fois consécutives, Cloud Run redémarre le conteneur. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration pour un test de disponibilité Google Cloud Monitoring. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

**Quels champs de sonde sont actifs.** `startup_probe` et `liveness_probe` sont transmis à la configuration d'Evolution API et deviennent les sondes de la révision : toutes deux utilisent HTTP sur `/`, la sonde de démarrage attendant 60 s puis autorisant 30 échecs à raison de 15 s (environ huit minutes et demie pour l'attente de la socket et la première migration de Prisma), tandis que la sonde de vivacité s'exécute toutes les 30 s après 60 s. `startup_probe_config` et `health_check_config` sont transmis au socle, qui les ignore au profit des valeurs de la configuration. `/` ne nécessite aucune clé API et répond dès que le serveur est à l'écoute — ce qui, dans cette image, ne se produit qu'après la connexion à la base de données.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # Group 4 default: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "evolutionapi-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre règle d'alerte,
et déploie une nouvelle révision pour la modification de la sonde. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|tcpSocket|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : la sonde de vivacité indique `periodSeconds: 60` ; un test de disponibilité (uptime check) `$SERVICE-uptime-check` sur `/` ciblant l'hôte du service (ou le nom d'hôte de l'équilibreur de charge si le Lab 10 est appliqué) ; une politique `$SERVICE-evolutionapi-request-volume`. Dans la Console, **Monitoring → Uptime checks** montre que le test réussit depuis plusieurs régions en quelques minutes.

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et réappliquez : le test de disponibilité est supprimé. C'est voulu — un
  test ciblant un service passant à zéro instance signalera soit qu'il est hors service pendant son sommeil, soit le maintiendra chaud
  et le facturera discrètement comme toujours actif.
- Modifiez `startup_probe_config` et observez l'absence de modification sur la révision — ce qui confirme quels champs
  sont actifs.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte
  qu'un test externe échouerait indéfiniment alors que le service est sain.
- Ne raccourcissez pas le délai de la sonde de démarrage : lors d'un premier démarrage, le point d'entrée peut attendre jusqu'à environ deux minutes que la socket Cloud SQL soit prête, puis Prisma crée l'intégralité du schéma avant l'ouverture du port. Un délai trop court entraîne l'échec de la révision alors que l'application est simplement en train de démarrer.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
```

---


---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** découvrir quelles variables Redis parviennent à Evolution API, comment son point d'entrée les transforme en `CACHE_REDIS_URI`, et pourquoi Redis ne peut pas être désactivé ici.

**Vous allez :** lire les variables Redis injectées · pointer explicitement `redis_host` vers le serveur et observer le wrapper injecter lui-même `CACHE_REDIS_URI` · voir ce que modifierait `redis_auth`.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `true` | **Non** | Active Redis pour le backend de cache d'Evolution API (CACHE_REDIS_URI). Requis — Evolution API utilise Redis pour la mise en cache des instances et des messages. |
| `redis_host` | `""` | Oui | Nom d'hôte ou IP du serveur Redis. Laissez vide pour utiliser l'IP du serveur NFS lorsque enable_redis est true. |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis. (par ex., '6379') |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si non requis. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se trouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

**Evolution API et Redis.** Redis est **obligatoire** sur ce module : la configuration active `CACHE_REDIS_ENABLED` avec le préfixe `evolution` et désactive le cache local, et une vérification au moment du plan provoque l'échec de `enable_redis = false` (*"Evolution API requires Redis (CACHE_REDIS_URI) for its cache backend"*). Evolution API lit une seule variable, `CACHE_REDIS_URI`, qui parvient au conteneur de l'une des deux manières suivantes :

- **`redis_host` vide (valeur par défaut) :** le socle injecte `REDIS_HOST` = l'adresse du serveur NFS et `REDIS_PORT`, et le point d'entrée construit `CACHE_REDIS_URI = redis://<host>:<port>/6` au démarrage (avec `REDIS_AUTH` intégré lorsqu'il est défini).
- **`redis_host` défini et `redis_auth` vide :** le wrapper lui-même injecte `CACHE_REDIS_URI = redis://<redis_host>:<redis_port>/6` en tant que variable en clair, et le point d'entrée n'y touche pas. Si `redis_auth` est défini, le wrapper s'arrête (de sorte que le mot de passe ne se retrouve jamais en clair) et le point d'entrée construit l'URI à partir du secret `REDIS_AUTH`.

La base de données 6 est en dur aux deux endroits.

#### Étape 1 — Configurer {#step-1--configure-13}

Lisez d'abord la référence (commande de l'étape 3), notez la valeur de `REDIS_HOST`, puis fixez-la explicitement :

```hcl
enable_redis = true
redis_host   = "<the REDIS_HOST value you read>"   # the same server, now named explicitly
redis_port   = "6379"
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Une nouvelle révision avec une variable supplémentaire (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

Lisez les variables avant et après :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 REDIS
```

| Paramètres | Injecté |
|---|---|
| référence (`redis_host = ""`) | `REDIS_HOST` = IP de la VM NFS, `REDIS_PORT` = 6379, `REDIS_URL` = `redis://<ip>:6379` ; pas de `CACHE_REDIS_URI` (le point d'entrée la construit) |
| `redis_host` défini, sans authentification | idem, plus `CACHE_REDIS_URI` = `redis://<host>:6379/6` en tant que valeur en clair |
| `redis_auth` défini | `REDIS_HOST`, `REDIS_PORT`, `REDIS_AUTH` en tant que référence de secret — **pas de `REDIS_URL` ni de `CACHE_REDIS_URI`** |

`REDIS_HOST` est égal à `NFS_SERVER_IP` lorsque `redis_host` est vide — vérifiez ces deux éléments dans la même sortie.
Le point d'entrée enregistre `Built CACHE_REDIS_URI from REDIS_HOST (…)` uniquement sur le chemin de référence.

#### Pour aller plus loin {#explore-further-13}

- Soumettez `enable_redis = false` : le plan échoue avec le message propre au module.
- Soumettez `redis_host = ""` avec `enable_nfs = false` : le plan échoue (*"either redis_host must be set or enable_nfs must be true"*).
- `redis_auth` est un mot de passe pour un serveur qui en exige un ; le Redis du serveur NFS partagé est configuré par Services_GCP, et non par ce champ. Définir un mot de passe que le serveur n'attend pas (ou un mauvais `redis_port`) empêche Evolution API d'atteindre son cache alors que le déploiement réussit — à ne faire que sur un serveur Redis que vous contrôlez. *Code présent uniquement sur ce module.*

#### Points de vigilance {#watch-out-for-13}

- Evolution API ne lit pas `REDIS_URL` ; son point d'entrée construit `CACHE_REDIS_URI` à partir de `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH`, ce qui explique pourquoi définir `redis_auth` ne suffit pas à l'isoler.
- `redis_port` et `redis_auth` décrivent le serveur ; ils ne le modifient pas. Les configurer de manière erronée génère une application qui ne peut pas se connecter tandis que le déploiement réussit.
- Avec `redis_host` fixé, l'adresse du partage devient une valeur fixe : si le serveur NFS de Services_GCP venait à changer deemplacement, le cache serait rompu. La valeur par défaut vide suit le serveur.

#### Rétablir {#revert-13}

```hcl
redis_host = ""
redis_port = "6379"
redis_auth = ""
```

Le paramètre `CACHE_REDIS_URI` du wrapper est supprimé et le point d'entrée le reconstruit à partir de `REDIS_HOST`.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer la journalisation d'audit détaillée et demander un périmètre VPC-SC tout en vérifiant honnêtement si un périmètre a été créé.

**Ce que vous allez faire :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si vrai, les violations VPC-SC sont consignées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la politique Access Context Manager de VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge. |

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_audit_logging = true
enable_vpc_sc        = true
vpc_sc_dry_run       = true              # observe, never enforce on first enable
vpc_cidr_ranges      = ["10.0.0.0/8"]
admin_ip_ranges      = ["<your-admin-cidr>"]   # Group 10 variable; VPC-SC skips when empty
# organization_id    = "<your-org-id>"   # required if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mise à jour (Update)** (~3–5 min). Dans un projet sans organisation, ou imbriqué dans un dossier sans `organization_id`, le journal affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; le déploiement (apply) réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **bien que vous ayez défini `enable_vpc_sc = true`** — le module rapporte ce qui s'est réellement passé, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, et non à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-14}

- Lisez un secret (`gcloud secrets versions access latest --secret="$API_SECRET" --project="$PROJECT"`) et recherchez l'entrée DATA_READ correspondante dans l'explorateur de journaux (Logs Explorer) — elle n'existe que si la journalisation d'audit est activée.
- Avec un périmètre appliqué, le trafic sortant WhatsApp et webhook d'Evolution API n'est pas affecté (VPC-SC protège les API Google, pas Internet) ; son accès à Secret Manager et Cloud SQL l'est. Non mesuré sur ce module.

#### Points de vigilance {#watch-out-for-14}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Si `admin_ip_ranges` est vide, VPC-SC est ignoré pour éviter de bloquer l'accès aux administrateurs.

#### Rétablir {#revert-14}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision
   immuable ; le trafic bascule vers la plus récente en bonne santé) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les valeurs de l'instance min/max et en cliquant sur **Update** (Mettre à jour) sur la page des détails du déploiement. Le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Voir le Lab 4.

3. **Mettre à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page des détails du déploiement ; une nouvelle image est construite ou mise en miroir et une nouvelle révision est déployée. Voir le Lab 3.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancer un job de base de données** lorsque les identifiants et la base de données se désynchronisent (par exemple après un changement de longueur de mot de passe) : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Les jobs d'initialisation avec `execute_on_apply = true` se relancent également à chaque **Update**.

6. **Effectuer une sauvegarde avant des modifications risquées** : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 7).

7. **Ouvrir une session de base de données** pour inspection ou maintenance. L'instance partagée disposant généralement uniquement d'une IP privée, utilisez **Cloud SQL Studio** dans la console (base de données et utilisateur `$SERVICE`, mot de passe depuis `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Si l'instance possède une IP publique, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="$SERVICE" --database="$SERVICE"` fonctionne également.

8. **Attention aux quotas régionaux.** Un service always-on retient le quota CPU de Cloud Run 24h/24 et 7j/7 — les valeurs par défaut de ce module retiennent 2 vCPU. Réduisez la voilure avec `min_instance_count = 0` via **Update** (cela déconnecte chaque session WhatsApp ; Lab 4) ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro réplica tout en continuant à signaler `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-init\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur / de la mémoire. Le module crée des règles d'alerte sur le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (Lab 14) ; vérifiez qu'il est au vert sous Surveillance (Monitoring) → Tests de disponibilité (Uptime checks), et examinez Alertes (Alerting) → Règles (Policies).

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Journaux → Explorateur de journaux (Logging → Logs Explorer)** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour détecter les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont été résolus. Un mauvais `container_port` ou une sonde de vivacité sur un chemin que l'application ne dessert pas empêche la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans journaux de conteneur :** lisez le titre de la page (Lab 5) — 404 de l'application, 404 de Google (`run.invoker` manquant ou chemin géré par le frontal comme `/healthz`), ou 404 du trafic entrant (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **200 mais l'API est cassée :** `/` ne nécessite aucune clé, il prouve donc seulement que le serveur est à l'écoute. Appelez un endpoint qui nécessite la clé et lit la base de données (`/instance/fetchInstances` avec l'en-tête `apikey`) ; un code 401 à cet endroit indique une clé erronée, un 500 pointe vers la base de données ou Redis.
- **Erreurs de connexion à la base de données :** vérifiez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply qui a touché `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. La ligne `pg_hba.conf … no encryption` qui suit est une nouvelle tentative sans SSL de psql, et non un problème TLS.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Si vous avez fourni `initialization_jobs` sans `db-init`, la configuration de la base de données ne s'exécute plus.
- **Erreurs de cache après une modification de Redis :** vérifiez ce qui est parvenu au conteneur (Lab 21) — un `redis_host` épinglé, un `redis_port` erroné ou un `redis_auth` que le serveur n'attend pas entraînent tous un déploiement réussi (green) mais cassent le cache.
- **Test de disponibilité en échec sur un service sain :** il sonde `/healthz` via le front-end ; utilisez `/` (Lab 14). Sans test de disponibilité : le service passe à zéro instance.
- **Données manquantes après un redémarrage :** prouvez où l'application écrit avec une opération écriture-redémarrage-lecture (Lab 11) — un point de montage sur le mauvais chemin a l'air sain et reste vide.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 10).
- **Le plan échoue sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces gard-fous se déclenchent avant qu'aucun changement ne soit effectué (Labs 5, 2, 10).
- **Échec de la construction ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour voir le journal du build en échec sous Cloud Build → Historique (History).
- **403 / Erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Si une barrière est active, toute identité extérieure à `fence_administrators` est rejetée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de processeur Cloud Run régional est saturé par les services toujours actifs (always-on) ; réduisez l'échelle des autres avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé : le service Cloud Run, la base de données et l'utilisateur de l'application, les secrets Secret Manager, les buckets GCS, les jobs Cloud Run et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le cluster Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 6 | Secret `evolutionapi-lab-marker` que vous avez créé | `gcloud secrets delete evolutionapi-lab-marker --project="$PROJECT"` |
| Lab 8 | L'attestateur Binary Authorization / la clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 9 | Fichiers locaux `01-create.sql` / `02-insert.sql` (les copies du bucket partent avec le bucket) | supprimer localement |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete**.

---

### Notes spécifiques à Evolution API pour les tâches 3 à 6 {#evolution-api-specific-notes-for-tasks-36}

- **Coût.** Par conception, les valeurs par défaut maintiennent une instance de 2 vCPU / 4 Gio allouée en permanence
  (Lab 4). Il n'existe aucun moyen pris en charge de la réduire à zéro sans interrompre chaque session WhatsApp.
- **Mises à jour.** Définissez `application_version` sur un tag `evoapicloud/evolution-api` plus récent (Lab 3).
  Exportez d'abord la base de données (Lab 7) — les migrations Prisma ne s'exécutent que vers l'avant, et elles s'exécutent dans le conteneur du service au démarrage.
- **La révision ne devient jamais prête (ready).** Lisez les lignes `cloud-entrypoint` dans les logs. Une révision qui
  consigne `waiting for Cloud SQL socket` puis `not present after ~120s; proceeding anyway` rencontre un
  problème de connexion Cloud SQL ; celle qui consigne `deploy_database.sh (Prisma migrate) failed;
  starting server anyway` puis s'arrête a un problème de base de données (identifiants ou
  permissions de schéma `public` — réexécutez `$SERVICE-db-init`). Le serveur ne sera pas à l'écoute sans la base de données.
- **`Ready=Unknown` pendant de nombreuses minutes sans aucune ligne de journal.** Il s'agit de la signature de « provisionnement bloqué » enregistrée le 15/07/2026 lors d'un test de montée en charge intensif ; elle ne s'est pas reproduite lors de la référence ultérieure. Cela signifie que Cloud Run n'a jamais démarré de conteneur, et non pas que l'application a échoué. Vérifiez le `creationTimestamp` (`gcloud run revisions describe <rev> --project="$PROJECT" --region="$REGION" --format="value(metadata.creationTimestamp)"`) de la révision actuelle : s'il est antérieur à votre dernière modification, vous examinez une ancienne révision qui ne récupérera jamais — forcez une nouvelle révision avec un **Update** (mise à jour, toute modification inoffensive) plutôt que d'attendre ou de basculer les paramètres de mise à l'échelle. Si le problème se reproduit, vérifiez le quota régional Cloud Run avant de suspecter le module.
- **Chaque appel renvoie 401.** L'en-tête `apikey` ne correspond pas à la version actuelle du secret de clé d'API. La clé est générée une seule fois et conservée ; elle ne change que si le secret est recréé (par exemple après un destroy et un redéploiement), ce qui rompt également toutes les intégrations utilisant l'ancienne clé.
- **Suppression (Tear-down).** La suppression du déploiement supprime la base de données d'Evolution API — chaque instance, session, contact et message stocké — ainsi que le secret de la clé d'API. Exportez d'abord la base de données si vous avez besoin de l'un de ces éléments (Lab 7). Les téléphones appariés affichent ensuite l'appareil associé comme déconnecté.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objet du module. Utilisé pour la documentation et l'affichage dans l'interface. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant vers la documentation externe de ce module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. |
| `credit_cost` | `300` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Détermine si ce module est visible par tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources. (ex. : 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour Binary Authorization. Non référencé dans ce module d'application. |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver. Non référencé dans ce module d'application. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**adresse IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `application_display_name` | `"App_CloudRun Application"` | Yes | Nom lisible par l'humain pour l'UI de la plateforme et les tableaux de bord. |
| `application_description` | voir `variables.tf` | Yes | Description enregistrée sur le service Cloud Run. |
| `container_build_config` | voir `variables.tf` | Oui | Configuration du build pour Cloud Build lorsque container_image_source est défini sur 'custom'. Spécifie l'emplacement du Dockerfile, le contexte de build, les arguments de build et le dépôt Artifact Registry cible. Définissez enabled = false pour ignorer l'étape de build. |
| `additional_services` | `[]` | Oui | Liste des services Cloud Run supplémentaires déployés aux côtés de l'application principale (modèle sidecar tel qu'un Redis, un worker ou un proxy dédié). L'URL de chacun peut être injectée dans l'application principale via output_env_var_name. |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR intégrés au pod, ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des additional_services (services séparés). Le conteneur principal (proxy d'entrée) démarre après chaque sidecar dont le paramètre startup_tcp_port est défini. |
| `module_writable_secret_ids` | `{}` | Oui | ID des secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Définis par les modules d'application dont les hooks de post-installation réécrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `network_name` | `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR du sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom de volume Cloud Run utilisé pour le montage NFS. À surcharger lorsqu'un déploiement nécessite un second partage NFS avec un nom de volume distinct. (ex. : 'nfs-data-volume', 'nfs-media-volume') |
| `sql_instance_name` | `""` | **Non** | Cible une instance spécifique au lieu d'effectuer une découverte. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `application_database_name` | `"crappdb"` | Yes | Nom de la base de données à créer au sein de l'instance Cloud SQL. Injecté dans l'application sous forme de variable d'environnement DB_NAME. Utilisé uniquement lorsque database_type n'est pas 'NONE'. (ex. : 'app_db') REMARQUE : cette valeur ne nomme PAS la base de données. Les deux modules socles (Foundations) déduisent le nom réel de la base de données du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservé par souci de compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"crappuser"` | Yes | Nom d'utilisateur de la base de données créé pour l'application. Injecté dans l'application sous forme de variable d'environnement DB_USER. Utilisé uniquement lorsque database_type n'est pas 'NONE'. (ex. : 'app_user') REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux modules socles (Foundations) déduisent l'utilisateur réel du NOM DE SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé par souci de compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_postgres_extensions` | `false` | Yes | Permet l'installation des extensions PostgreSQL listées dans postgres_extensions une fois la base de données provisionnée. S'applique uniquement lorsque database_type est une variante de PostgreSQL. La liste et l'indicateur d'activation sont normalement injectés à partir de la configuration du module d'application lors d'un appel depuis un wrapper. |
| `postgres_extensions` | `[]` | Yes | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type PostgreSQL. Extensions courantes : 'postgis', 'uuid-ossp', 'pg_trgm', 'pgcrypto'. |
| `enable_mysql_plugins` | `false` | Yes | Permet l'installation des plugins MySQL listés dans mysql_plugins une fois la base de données provisionnée. S'applique uniquement lorsque database_type est une variante de MySQL. Utilisé uniquement pour la validation des entrées. |
| `mysql_plugins` | `[]` | Yes | Liste des plugins MySQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_mysql_plugins = true et un database_type MySQL. Plugins courants : 'audit_log', 'validate_password'. |
| `job_execution_wait_timeout` | `900` | Yes | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant d'avorter. Borne les provisioners qui exécutent des jobs via `gcloud run jobs execute --wait`. Définissez cette valeur au moins sur le produit du temps d'attente du job par ses tentatives (max_retries + 1), plus une marge. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajoutez des destinataires d'alertes et des libellés de coûts, et exécutez Evolution API sous son propre compte de service au lieu de celui partagé par le locataire |
| Lab 3 — Identité de l'application | Renommer le nom d'affichage et la description de l'application, incrémenter `application_version` et tracer la nouvelle image et la révision qu'elle produit |
| Lab 4 — Exécution et scaling | Dimensionnez le processeur et la mémoire, comprenez pourquoi Evolution API reste toujours actif sur exactement une instance, et répartissez le trafic entre les révisions |
| Lab 5 — Ingress, VPC et IAP | Contrôlez qui peut accéder à l'URL `run.app` et ajoutez l'authentification Google en amont d'Evolution API |
| Lab 6 — Variables d'environnement et secrets | Injectez des variables d'environnement en clair et provenant de Secret Manager, et observez les valeurs nommées avec des identifiants migrées automatiquement vers Secret Manager |
| Lab 7 — Sauvegarde et maintenance | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et identifier le fichier réellement lu lors d'une restauration |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Préparer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données de l'application |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Placez un équilibreur de charge HTTPS global, un WAF et un CDN en amont d'Evolution API, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage et NFS | Ajoutez des buckets et un montage GCS Fuse, et découvrez à quoi sert réellement le partage NFS (Redis, et non des fichiers) |
| Lab 12 — Backend de base de données | Découvrez quels paramètres de base de données sont actifs, lisez la façon dont le point d'entrée se connecte, et exécutez une rotation automatique des mots de passe de bout en bout |
| Lab 13 — Jobs et tâches planifiées | Ajoutez votre propre job après le job intégré `db-init`, et ajoutez un job planifié qui appelle l'API |
| Lab 14 — Observabilité et santé | Ajustez les sondes d'Evolution API, créez un test de disponibilité et une règle d'alerte personnalisée |
| Lab 21 — Cache Redis | Découvrez quelles variables Redis parviennent à Evolution API, comment son point d'entrée les convertit en `CACHE_REDIS_URI`, et pourquoi Redis ne peut pas être désactivé |
| Lab 22 — VPC Service Controls et journaux d'audit | Activer les journaux d'audit détaillés, tenter de configurer un périmètre VPC-SC et vérifier s'il a réellement été créé |
