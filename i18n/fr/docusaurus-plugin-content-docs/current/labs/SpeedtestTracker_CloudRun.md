---
title: "Speedtest Tracker on Cloud Run — Guide de lab"
description: "Lab pratique : déployer Speedtest Tracker sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/SpeedtestTracker_CloudRun.md @ ce7fdd13 sha256:959b23b1e1a4 -->

# Speedtest Tracker sur Cloud Run — Guide de lab {#speedtest-tracker-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/SpeedtestTracker_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 30 à 45 minutes, dont une grande partie passée à attendre le premier
déploiement ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble des labs de bout en bout environ 7 à 8 heures.

Speedtest Tracker est un moniteur de vitesse Internet open source auto-hébergé : il exécute des tests de vitesse selon un
planning, stocke chaque résultat et trace les graphiques de téléchargement (download), de téléversement (upload), de ping et de gigue (jitter) au fil du temps. C'est une
application Laravel (PHP). Le module **Speedtest Tracker on Cloud Run** déploie l'image précompilée LinuxServer (`linuxserver/speedtest-tracker:<application_version>`, récupérée depuis Docker Hub —
il n'y a pas de build personnalisé) en tant que service Cloud Run v2 (gen2) écoutant sur le port 80, adossé
à une base de données MySQL 8.0 sur Cloud SQL accessible via l'IP privée de l'instance. C'est une fine surcouche :
les éléments spécifiques à Speedtest Tracker proviennent de la configuration partagée de l'application Speedtest Tracker —
l'image, le secret Laravel `APP_KEY` généré, le job `db-init` qui crée
la base de données et l'utilisateur, le job `secure-admin` qui attribue au premier administrateur un mot de passe
généré, `DB_CONNECTION = mysql`, les noms de bases de données Laravel `DB_USERNAME` /
`DB_PASSWORD` / `DB_DATABASE`, `APP_URL` défini sur l'adresse `run.app` prédite du service, et les
deux paramètres du planificateur `SPEEDTEST_SCHEDULE` et `PRUNE_RESULTS_OLDER_THAN`. Tout le reste —
mise en réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_CloudRun.
L'image exécute ses propres migrations Laravel au démarrage, il n'y a donc pas de job de migration séparé ;
sur un nouveau site, `secure-admin` crée d'abord les tables.

**Il s'agit d'une application à boucle d'arrière-plan (background-loop), et le module est configuré en conséquence.** Le produit est le
test de vitesse *planifié*, que le planificateur intégré de Laravel déclenche sans requête entrante pour
le lancer. Sur Cloud Run, cela ne fonctionne que tant qu'une instance existe et dispose d'un vCPU entre les requêtes, c'est pourquoi
ce module active par défaut `min_instance_count = 1` **et** `cpu_always_allocated = true` (une
instance, facturée en continu). Ces deux éléments remplissent des rôles différents : `min_instance_count >= 1` maintient une
instance active pour que le planificateur existe, tandis que `cpu_always_allocated` détermine la rapidité avec laquelle
le travail s'exécute entre les requêtes. `cpu_always_allocated = true` seul, avec `min_instance_count = 0`,
ne maintient **pas** le planning en cours d'exécution — l'instance est supprimée environ 15 minutes après la dernière
requête et rien ne se déclenche tant qu'un utilisateur n'ouvre pas la page. `max_instance_count` est défini par défaut sur 1 car
le planificateur n'a pas de verrou inter-instance ; une vérification au moment du plan refuse `max_instance_count > 1` lorsqu'un
planning est défini.

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur
les graphiques et notifications de Speedtest Tracker. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une
ligne de base, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 et 2).** Déployer une ligne de base avec les valeurs par défaut et la vérifier, y compris la
  première connexion à Speedtest Tracker. Tout le monde effectue cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par
  groupe (Lab 4 = Groupe 4). Après la ligne de base, ils sont indépendants les uns des autres et peuvent être exécutés
  dans n'importe quel ordre. Chacun indique son objectif, son temps, son coût et ses prérequis, puis vous guide à travers les étapes : configurer → apply → vérifier → explorer → annuler.
- **Partie 3 — Exploiter, observer, dépanner, supprimer (Tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code de socle partagé et de déploiements antérieurs de ce
catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *Vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de
  socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Speedtest Tracker avec les valeurs par défaut, se connecter et trouver toutes les ressources créées | 30–45 min | Ligne de base | Aucun |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter Speedtest Tracker sous son propre compte de service afin qu'aucune autre application ne puisse lire son `APP_KEY` ou son mot de passe de base de données | 20–25 min | Non | Cloisonnement uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer l'application, épingler `application_version` à un tag LinuxServer exact, et modifier la fréquence des tests de vitesse ainsi que la durée de conservation des résultats | 15–20 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le CPU/la mémoire, comprendre pourquoi le planning nécessite une instance active, tester les gardes-fous du planificateur et répartir le trafic entre les révisions | 30–40 min | Déjà actif en continu ; plus élevé si vous augmentez la taille | Aucun |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et placer la connexion Google en amont de la page de connexion de Speedtest Tracker | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et dans Secret Manager, observer une variable nommée d'après un identifiant être déplacée automatiquement dans Secret Manager, et libeller/annoter le service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande, examiner son contenu et suivre la procédure de restauration | 20–30 min | Faible | Un dump à restaurer (réalisé dans le lab) |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données de l'application | 20–30 min | Non | Importer deux fichiers `.sql` (illustré) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS global, un WAF et un CDN en amont de Speedtest Tracker, sur un domaine nip.io ou personnalisé | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS sous votre contrôle |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter des buckets et un point de montage GCS Fuse, et observer ce que l'activation du partage NFS à `/config` persiste (ou ne persiste pas) | 25 min | Faible | Options CMEK : un anneau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouver la base de données et les identifiants de l'application, leur ajouter des alias de variables d'environnement, et exécuter une rotation automatique des mots de passe de bout en bout | 30–40 min | Faible | Aucun |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Chaîner votre propre job après le job `db-init` du module, et ajouter un job planifié qui vérifie `/api/healthcheck` | 25 min | Faible | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Ajuster les sondes de Speedtest Tracker, créer un test de disponibilité sur `/api/healthcheck` et une politique d'alerte personnalisée | 20 min | Faible | Aucun |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Découvrir exactement quelles variables Redis le module injecte, et pourquoi Speedtest Tracker ne les utilise pas de lui-même | 15 min | Non | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée, et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de logs) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Speedtest Tracker depuis la plateforme RAD, vous connecter et localiser chaque ressource qu'il provisionne.
- Expliquer pourquoi une application à exécution planifiée a besoin d'une instance active sur Cloud Run et lire les paramètres qui en maintiennent une.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a bien pris effet en relisant le service, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable : la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- La **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Toutes les autres saisies — y compris l'ensemble des éléments des labs de fonctionnalités — sont modifiées par la suite via **Update** (Mettre à jour) sur la page du déploiement après avoir coché **Enable advanced mode** (Activer le mode avancé), accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La Tâche 1 ajoute `SERVICE`, `SERVICE_URL`, `DB_SECRET` et `SQL_INSTANCE`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments** (Déploiements), ouvrez votre déploiement, cliquez sur **Update** (Mettre à jour), cochez **Enable advanced mode** (Activer le mode avancé) pour afficher tous les groupes, modifiez les saisies indiquées par le lab et validez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des logs en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. Modifier un champ **non signalé** déclenche un avertissement indiquant que la modification risque de détruire ou de remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Étape 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant qu'elle n'est pas désactivée.
- **Le rejet au moment du plan est attendu et instructif.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié : c'est le garde-fou qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis effectuez un **Revert** (Rétablir) avant de commencer le lab suivant — à moins qu'un lab n'indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent présents, sauf si vous donnez à une entrée le même nom.
- **Vérifier en relisant l'objet déployé.** Un apply réussi au vert prouve seulement que Terraform est arrivé à terme. Chaque étape de *vérification* (Verify) lit le service, le job, le bucket, le secret ou la politique en direct, ou teste l'point de terminaison. Des tests de groupe sur ce module ont révélé que plusieurs paramètres s'appliquaient proprement sans effet tangible ; la relecture est le seul signal fiable.
- **Les variables du Groupe 0 ne s'affichent jamais sur le formulaire** : elles sont définies par la plateforme ou par un module conteneur. Voir l'[Annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la base [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Speedtest Tracker (Cloud Run)** dans la liste **Platform Modules** (Modules de la plateforme) et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module** (Déployer le module). Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** (Confirmation du déploiement) et cliquez sur **Submit** (Soumettre) (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme crée le mot de passe de la base de données, les secrets `APP_KEY` et du mot de passe administrateur, exécute le job `db-init` (il crée la base de données MySQL ainsi que l'utilisateur et vérifie que ce dernier peut se connecter, en effectuant jusqu'à trois tentatives), puis le job `secure-admin` (sur un site neuf, il crée les tables et remplace le premier mot de passe bien connu de l'application par celui généré), et démarre le service à partir de `linuxserver/speedtest-tracker:v1.16.1-ls190`, la version testée que représente `latest`. Les premiers déploiements prennent environ **20 à 35 minutes** (Cloud SQL représente la majeure partie du temps ; cette étape est ignorée si `Services_GCP` fournit déjà l'instance).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~speedtesttracker" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   SQL_INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"; echo "SQL: $SQL_INSTANCE"
   ```

La base avec les valeurs par défaut : 1 vCPU / 1 Gio, **une instance toujours active** (`min_instance_count = 1`, `max_instance_count = 1`) avec un **processeur toujours alloué** (`cpu_always_allocated = true`), MySQL via l'IP privée (`enable_cloudsql_volume = false`), sans NFS ni Redis, un bucket `gcs-$SERVICE-data` (provenant de `storage_buckets` ; l'application ne l'utilise pas), un test de vitesse toutes les heures pile (`speedtest_schedule = "0 * * * *"`) et des résultats conservés indéfiniment (`prune_results_older_than = "0"`). Une instance étant constamment active, cette base coûte plus cher qu'un module à mise à l'échelle à zéro : environ un vCPU et 1 Gio facturés en continu.

Paramètres du Groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées. Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **Non** | Identifiant du tenant utilisé pour la nomenclature des ressources. Partagé par tous les modules déployés sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (par ex., prod, dev, t1) ; la limite est fixée par la contrainte de GCP limitant à 30 caractères l'ID du compte de service. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par ex., 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirm the service is up :

   ```bash
   curl -s -w "\nHTTP %{http_code}\n" "$SERVICE_URL/api/healthcheck"   # expect HTTP 200 and a small JSON message
   ```

   `/api/healthcheck` est le point de terminaison de santé non authentifié de Speedtest Tracker et le chemin appelé par la sonde de vivacité. La sonde de démarrage est une vérification TCP sur le port 80. `/` redirige ; c'est le comportement attendu.

2. Vérifiez ce que le câblage de démarrage a fourni à Speedtest Tracker :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'] in ('DB_CONNECTION','DB_HOST','DB_PORT','DB_USERNAME','DB_DATABASE','DB_PASSWORD','APP_KEY','APP_URL','SPEEDTEST_SCHEDULE','PRUNE_RESULTS_OLDER_THAN')})"
   ```

   Attendu : `DB_CONNECTION = mysql`, `DB_PORT = 3306`, `DB_HOST` = l'IP privée Cloud SQL,
   `DB_USERNAME` et `DB_DATABASE` = les noms préfixés par le locataire créés par le socle (pas 
   `speedtesttracker`), `DB_PASSWORD` et `APP_KEY` comme références de secret, `APP_URL` = l'adresse 
   `run.app` du service, `SPEEDTEST_SCHEDULE = 0 * * * *` et `PRUNE_RESULTS_OLDER_THAN = 0`.
   *La valeur `APP_URL` provient de l'enregistrement de test du 2026-09-14.*

3. Confirmez que le planificateur dispose d'une instance active et non bridée sur laquelle s'exécuter :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
     | grep -E "minScale|maxScale|cpu-throttling"
   # expect minScale: '1', maxScale: '1', cpu-throttling: 'false'
   ```

4. Ouvrez `$SERVICE_URL` dans un navigateur. L'enregistrement de test indique que `/` mène à une page **Getting
   Started** (Premiers pas). Connectez-vous sur `$SERVICE_URL/admin/login` en tant que **`admin@example.com`** avec le
   mot de passe généré par le déploiement. Il se trouve dans le secret
   `secret-<tenant><hash>-speedtesttracker-admin-password` (sortie `admin_password_secret`) ; le
   job `secure-admin` l'a défini avant le démarrage du service :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~speedtesttracker-admin-password" --format="value(name.basename())" --limit=1)"; echo
   ```

   Le job remplace uniquement le premier mot de passe bien connu de l'application. Un mot de passe que vous choisissez
   plus tard n'est jamais modifié, et le secret ne le suit pas.

5. **Prouvez que le produit fonctionne — l'étape que les tests n'ont pas faite.** Lancez un test de débit depuis le
   tableau de bord, attendez qu'il se termine et vérifiez qu'une ligne de résultat apparaît. Laissez ensuite le déploiement
   tranquille au-delà de l'heure suivante et vérifiez qu'un résultat planifié est apparu sans que vous
   n'ayez ouvert la page. Les logs de requêtes de Cloud Run ne montreront aucune requête entrante à ce moment-là,
   ce qui est le but recherché : le test s'est exécuté sur l'instance toujours active (always-on).

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100 \
     | grep -i -E "speedtest|schedul|ookla"
   ```

   Le test de débit mesure le chemin entre **le réseau de Google** et un serveur de test public, et non votre
   connexion domestique ou de bureau. Considérez ces chiffres comme une démonstration de planification et non comme une
   mesure de votre ligne Internet.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter
> Speedtest Tracker sous son propre compte de service à moindre privilège dans un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des étiquettes · basculer l'identité d'exécution vers un compte de service
dédié · découvrir comment fonctionne la barrière de refus IAM (IAM-deny) facultative et pourquoi elle nécessite un accès au niveau de
l'organisation.
**Temps :** 20–25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite
`roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être
accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire de projet (Owner) seul ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs auxquels un accès IAM est accordé au projet et qui sont ajoutés en tant que destinataires des alertes de surveillance et des notifications. (par ex., ['admin@example.com', 'ops@example.com']) |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module. À utiliser pour appliquer les politiques de marquage organisationnelles telles que le centre de coûts, l'environnement ou l'équipe propriétaire. (par ex., &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **Non** | Exécute cette application sous son PROPRE compte de service (cet ID de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé du locataire cloudrun-sa-&lt;tenant>. Le compte dédié obtient uniquement les rôles de réseau, de client Cloud SQL et de journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et celles-ci ne peuvent pas lire les siens. Utilisez-le pour toute application qui exécute des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Le changement d'un déploiement en cours d'exécution peut perturber une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **Non** | Isole cette application au sein d'un projet partagé : ses secrets, ses buckets, son service et ses jobs sont étiquetés, et une politique de refus IAM (deny policy) permet uniquement à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé du locataire perd son accès à l'échelle du projet à ces ressources. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **Non** | Adresses e-mail des personnes qui peuvent toujours accéder aux ressources cloisonnées (fenced) de cette application lorsque fence_enabled est activé : quiconque le déploie, et les administrateurs d'urgence (break-glass). (par ex., ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "erp" } # lowercase keys/values
dedicated_service_account_id = "speedtest-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles attributions IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification
et à trois politiques d'alerte, à des modifications d'étiquettes sur les ressources existantes, ainsi qu'à une **nouvelle révision**
(le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: speedtest-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~speedtest-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Speedtest Tracker still works under the new identity (APP_KEY, DB password and DB reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/healthcheck"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé du locataire : listez les rôles de `cloudrun-sa-*` de la même manière. Le
  compte partagé a un accès à l'échelle du projet à tous les secrets de toutes les applications du locataire ; le compte dédié
  est limité aux secrets de cette application, de sorte qu'il ne peut pas lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour voir l'attribution par secret :
  `gcloud secrets get-iam-policy "$DB_SECRET" --project="$PROJECT"`.
- **Barrière (procédure pas à pas en lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le
  plan commence par sonder les permissions de l'identité qui effectue le déploiement ; si `iam.denyAdmin` ou `tagAdmin` est
  absent, il **échoue au moment du plan** avec un message nommant la permission manquante, avant
  qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` liée aux
  ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de
  `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réoriente tous les jobs et le service ; effectuez
  cette opération pendant une période calme. Le vider ramène Speedtest Tracker sur le compte partagé.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (il est limité à l'application) ; le
  compte partagé du locataire ne l'est pas.
- `support_users` sont de véritables attributions IAM sur le projet, et non de simples destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

Rétablir le compte crée une nouvelle révision s'exécutant sous le compte partagé ; le compte dédié
est supprimé par l'apply.

---

*Vérifié le `App_CloudRun` ; non réexécuté sur Speedtest Tracker.*

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et la version de l'application, et suivre la montée en version jusqu'à une nouvelle image et un nouveau réplica.

**Vous allez :** définir un nom d'affichage et une description · incrémenter `application_version` et observer le déploiement d'un nouveau build et d'un nouveau réplica · confirmer quel nom ne doit jamais changer.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Modifiable en toute sécurité | What it does |
|---|---|---|---|
| `application_name` | `"speedtesttracker"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. Doit être en minuscules et ne contenir aucun espace. (ex. : 'speedtesttracker', 'speedtesttracker-prod') |
| `display_name` | `"Speedtest Tracker"` | Oui | Nom explicite de l'application. Affiché dans l'interface de la plateforme, la console Cloud Run et les tableaux de bord de surveillance. (ex. : 'Speedtest Tracker', 'Speedtest Tracker Production') |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. Remplit le champ de description du service Cloud Run et la documentation de la plateforme. (ex. : 'Speedtest Tracker sur Cloud Run') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; il n'apparaît nulle part. |
| `application_version` | `"latest"` | Oui | Tag d'image pour l'image officielle linuxserver/speedtest-tracker et la version de suivi du déploiement. À modifier pour déployer une autre version. (ex. : 'latest', 'version-v1.6.3') |
| `speedtest_schedule` | `"0 * * * *"` | Oui | Expression cron contrôlant la fréquence à laquelle le planificateur Laravel intégré déclenche un test de vitesse automatisé. Voir crontab.guru pour la syntaxe. Ce planificateur s'exécute indépendamment des requêtes HTTP entrantes — il ne se déclenche de manière fiable que parce que ce module définit par défaut cpu_always_allocated=true et min_instance_count=1 (voir le Groupe 4) ; un passage à l'échelle à zéro ou une facturation basée sur les requêtes l'arrêterait silencieusement. (ex. : '0 * * * *' = toutes les heures, '*/30 * * * *' = toutes les 30 minutes) |
| `prune_results_older_than` | `"0"` | Oui | Supprime automatiquement les résultats de test de vitesse datant de plus de ce nombre de jours. 0 désactive la purge (conserve tous les résultats indéfiniment). (ex. : '90', '365', '0') |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
display_name             = "Speedtest Tracker (lab)"   # free text, safe to change any time
application_version      = "<an exact tag>"            # e.g. a version-vX.Y.Z tag from the linuxserver/speedtest-tracker registry page
speedtest_schedule       = "*/30 * * * *"              # every 30 minutes instead of hourly
prune_results_older_than = "90"                        # delete results older than 90 days
```

Choisissez un tag existant sur la page `linuxserver/speedtest-tracker` de Docker Hub ; la valeur par défaut `latest`
correspond à la version testée `v1.16.1-ls190` et ne bouge pas lorsque LinuxServer en publie de nouvelles.

**Ce que font les champs spécifiques à Speedtest Tracker dans ce groupe** (analysés dans le code) :

- `speedtest_schedule` devient la variable d'environnement `SPEEDTEST_SCHEDULE`, une expression cron
  que le planificateur intégré de l'application lit. C'est dynamique : une modification déploie un nouveau réplica. La définir sur
  `""` désactive les tests planifiés et constitue le seul moyen pour que la formule accepte `max_instance_count > 1`
  (Lab 4).
- `prune_results_older_than` devient `PRUNE_RESULTS_OLDER_THAN` (en jours ; `0` conserve tout).
  La purge est effectuée par l'application elle-même.
- `display_name` est transmis au socle en tant que nom d'affichage de l'application.
- `description` est **inerte** sur cette variante. La configuration de l'application Speedtest Tracker
  ne comporte aucune description et ce wrapper n'en transmet aucune au service, de sorte que la description du service Cloud Run
  reste vide quel que soit le texte saisi.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mettez à jour** (update) en mode avancé. L'image est préconstruite, donc un changement de version ne lance
aucun build : le service est pointé vers le nouveau tag Docker Hub et un nouveau réplica est créé ; les modifications de planification et de purge
sont des variables d'environnement et déploient également un réplica. Rien n'est détruit. Au premier démarrage
d'une nouvelle image, l'application exécute ses migrations, de sorte qu'une version plus récente de Speedtest Tracker met à jour la base de données.
Effectuez d'abord une sauvegarde (Lab 7) — un retour arrière (rollback) de réplica n'annule pas une migration.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
# The image the revision runs, and the tag behind it
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"   # …/speedtest-tracker:<your tag> (or its digest)

# The scheduler settings reached the container
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "SPEEDTEST_SCHEDULE|PRUNE_RESULTS"
# expect */30 * * * * and 90

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
```

Attendez ensuite que la demi-heure suivante soit passée et vérifiez qu'un résultat planifié est apparu sur le
tableau de bord. Vos résultats précédents sont toujours là : ils se trouvent dans Cloud SQL et non dans le réplica.
*Montée en version et nouveau réplica vérifiés sur `App_CloudRun` ;
le chemin du miroir préconstruit vérifié sur la page d'accueil (exécution représentative du 18-11-2026). Le déclenchement
du planificateur au nouvel intervalle n'a pas été mesuré lors des tests — c'est ainsi que vous pouvez le mesurer.*

#### Pour aller plus loin {#explore-further-1}

- Lisez l'image exacte qu'exécute un réplica à partir de son empreinte (digest)
  (`gcloud run revisions describe <rev> --project="$PROJECT" --region="$REGION" --format="value(status.imageDigest)"`).
- Définissez `speedtest_schedule = ""` et confirmez sur le tableau de bord qu'aucun nouveau résultat planifié n'apparaît ;
  les tests à la demande fonctionnent toujours.

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ni `tenant_id`) après le premier déploiement**, même si le formulaire n'affiche aucun avertissement. Tous deux sont intégrés dans le nom de chaque ressource ; une modification crée un service, une base de données, des buckets et des secrets flambant neufs, et rend orphelins ou détruit les anciens. Un nouveau `APP_KEY` serait également généré, et les données chiffrées par Speedtest Tracker avec l'ancienne clé ne pourraient plus être lues.
- `application_name` plus `tenant_id` doivent respecter la limite de 63 caractères pour les noms — une vérification au moment du plan (plan-time) rejette les noms trop longs.
- Un planning très fréquent exécute un test de vitesse complet à chaque fois ; chaque test génère du trafic réel à travers
  l'instance. Restez mesuré.
- Le passage à un tag plus ancien que celui ayant migré la base de données n'est pas pris en charge en amont.

#### Rétablir {#revert-1}

```hcl
display_name             = "Speedtest Tracker"
speedtest_schedule       = "0 * * * *"
prune_results_older_than = "0"
```

Laissez `application_version` sur le tag épinglé (recommandé). Rétablissez-le à `latest` uniquement si le tag que vous avez choisi n'est pas plus récent que `v1.16.1-ls190`.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner correctement Speedtest Tracker, comprendre pourquoi son planning nécessite une instance
> active, et déployer en toute sécurité avec une répartition du trafic.

**Vous allez :** augmenter le CPU et la mémoire · lire les deux paramètres qui maintiennent le planificateur actif · déclencher les
règles de protection du planificateur au moment du plan · tagger et répartir le trafic entre les réplicas.
**Temps :** 30 à 40 min · **Coût :** la configuration de base fonctionne déjà en continu (une instance avec un CPU
toujours alloué facturée 24h/24) ; doubler le CPU et la mémoire double grossièrement ce coût ·
**Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Modifiable en toute sécurité | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Indique si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support (secrets, stockage, IAM) sans déployer le conteneur de l'application Speedtest Tracker. Utile pour les déploiements par étapes ou les workflows axés d'abord sur l'infrastructure. |
| `container_image_source` | `"prebuilt"` | **Non** | Détermine la source de l'image de conteneur. Utilisez 'prebuilt' pour déployer l'image officielle linuxserver/speedtest-tracker directement depuis Docker Hub, ou 'custom' pour compiler une image modifiée à partir des sources en utilisant Cloud Build. Par défaut à 'prebuilt' — Speedtest Tracker ne prend en charge que l'image officielle (ou son alternative à base d'Alpine ghcr.io/alexjustesen/speedtest-tracker, définie via container_image, au cas où l'image s6-overlay de LinuxServer s'avérerait incompatible avec le bac à sable gVisor de Cloud Run). (ex. : 'prebuilt' ou 'custom') |
| `container_image` | `""` | Oui | URI complète de l'image de conteneur à déployer. Laissez vide pour utiliser l'image officielle linuxserver/speedtest-tracker au tag application_version. Remplacez-la par 'ghcr.io/alexjustesen/speedtest-tracker:&lt;tag>' (basée sur Alpine, sans s6-overlay) si l'image de LinuxServer ne parvient pas à s'exécuter sous le bac à sable gVisor de Cloud Run, ou par l'URI de votre propre image personnalisée. (ex. : 'linuxserver/speedtest-tracker:latest') |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur. Spécifiée en millicores (ex. : '1000m' = 1 vCPU). Speedtest Tracker avec MySQL nécessite un minimum de 1 vCPU. (ex. : '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. Spécifiée en Mi ou Gi. Speedtest Tracker (PHP 8.x / Laravel) nécessite un minimum de 512Mi ; 1 à 2Gi offrent un confort appréciable pour le planificateur et les requêtes Web. (ex. : '1Gi', '2Gi') |
| `min_instance_count` | `1` | Oui | Nombre minimal d'instances de conteneur Cloud Run à maintenir en activité à tout moment. Par défaut à 1 — le planificateur cron SPEEDTEST_SCHEDULE de Speedtest Tracker s'exécute au sein du processus sans requête entrante pour le déclencher, de sorte qu'au moins une instance doit toujours être en cours d'exécution, sous peine que les tests de vitesse planifiés ne s'exécutent jamais silencieusement (même cas de figure que pour n8n/Kestra). Ne le définissez pas sur 0 sauf si vous désactivez entièrement le planning. (ex. : 1) |
| `max_instance_count` | `1` | Oui | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Maintenu à 1 par défaut — le planificateur Laravel ne dispose d'aucun mécanisme de coordination inter-instances, de sorte que plus d'une instance active risque de déclencher des tests de vitesse en double lors du même tic du planificateur. N'augmentez cette valeur que si vous désactivez SPEEDTEST_SCHEDULE et utilisez l'outil exclusivement comme tableau de bord Web multi-instances. (ex. : 1) |
| `container_port` | `80` | Oui | Port TCP sur lequel l'application Speedtest Tracker écoute à l'intérieur du conteneur. Cloud Run achemine le trafic HTTP entrant vers ce port. Le serveur nginx de l'image LinuxServer utilise le port 80 par défaut. (ex. : 80) |
| `cpu_always_allocated` | `true` | Oui | Lorsque défini sur true, le CPU est alloué en permanence (cpu_idle=false, facturation basée sur l'instance). Défini par défaut sur true et DOIT le rester : SPEEDTEST_SCHEDULE pilote un planificateur cron Laravel intégré qui déclenche des tests de vitesse sans requête entrante pour les initier — avec une facturation basée sur les requêtes (cpu_always_allocated=false), le CPU est bridé presque à zéro entre les requêtes et le planning n'aboutit silencieusement jamais, reproduisant la même défaillance que celle documentée pour n8n, Kestra et Listmonk. |
| `container_resources` | `null` | Oui | Limites structurées des ressources CPU et mémoire pour le conteneur. Lorsqu'il est défini, ce paramètre prime sur cpu_limit et memory_limit. Utile pour spécifier des demandes de ressources en plus des limites pour un dimensionnement plus précis. Laissez à null pour utiliser directement cpu_limit et memory_limit. Exemple : &#123; cpu_limit = "1000m", memory_limit = "2Gi" }. |
| `execution_environment` | `"gen2"` | Oui | `gen2` est requis pour NFS et GCS Fuse ; l'utilisation de `gen1` avec l'un ou l'autre est rejetée lors du plan. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes que Cloud Run autorise pour l'exécution d'une requête unique avant de renvoyer un délai d'attente (timeout) 504. À augmenter pour les opérations de longue durée telles que les grands imports CSV ou les mises à jour en masse de ressources. Plage valide : 0 à 3600. (ex. : 300) |
| `enable_cloudsql_volume` | `false` | Oui | Monte l'instance Cloud SQL sur le service Cloud Run en tant que volume exposant un socket de domaine Unix (au chemin cloudsql_volume_mount_path), permettant des connexions par socket sécurisées vers Cloud SQL MySQL. Requis lorsque Speedtest Tracker se connecte à Cloud SQL via un chemin de socket. À désactiver uniquement en cas de connexion via TCP avec une IP directe. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées de style Kubernetes appliquées à la ressource de service Cloud Run. À utiliser pour les configurations avancées de Cloud Run qui ne sont pas exposées en tant qu'attribut Terraform direct. (ex. &#123; "run.googleapis.com/cloudsql-instances" = "project:region:instance" }) |
| `service_labels` | `{}` | Oui | Libellés personnalisés appliqués spécifiquement à la ressource de service Cloud Run. Ils s'ajoutent à resource_labels et peuvent être utilisés pour l'attribution des coûts par service ou pour le regroupement opérationnel. (ex. &#123; category = "production", tier = "cms" }) |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix de Cloud SQL Auth Proxy est monté. La configuration de la base de données de l'application doit référencer ce chemin lors de l'utilisation de connexions par socket. Utilisé uniquement lorsque enable_cloudsql_volume est à true. (ex. : '/cloudsql') |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour le protocole standard HTTP/1.1 (valeur par défaut pour la plupart des applications) ou 'h2c' pour HTTP/2 cleartext lorsque l'application le prend en charge. (ex. : 'http1' ou 'h2c') |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image du conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limitations de taux (rate limits) de Docker Hub et améliorer la fiabilité des téléchargements dans les environnements de production. À désactiver uniquement si l'image est déjà disponible dans un registre privé. |
| `traffic_split` | `[]` | Oui | Définit la répartition du trafic entre les réplicas Cloud Run pour les déploiements labellisés (canary) ou bleu-vert. Chaque entrée affecte un pourcentage de trafic à un réplica spécifique ou au réplica le plus récent. La somme de toutes les entrées doit être exactement égale à 100. Laissez vide pour envoyer tout le trafic vers le réplica le plus récent. Exemple : [&#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 90 }, &#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "app-00002", percent = 10 }]. |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit            = "2000m"   # 2 vCPU: a speed test is CPU-heavy while it runs
memory_limit         = "2Gi"     # the form text calls 1-2Gi comfortable
cpu_always_allocated = true      # the default — keep it (see Explore further)
min_instance_count   = 1         # the default — the scheduler needs a live instance
max_instance_count   = 1         # the default — a plan-time check refuses more while a schedule is set
timeout_seconds      = 600       # long dashboard exports
service_labels       = { tier = "monitoring" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et à **un nouveau réplica**. Comptez environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 2Gi`, `minScale: '1'`, `maxScale: '1'`,
`cpu-throttling: 'false'` (toujours alloué), `timeoutSeconds: 600`, ainsi que votre libellé (label) et votre
annotation. L'instance reste active, que quelqu'un visite la page ou non :

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/healthcheck"
```

*Vérifié sur `App_CloudRun` ; non réexécuté sur Speedtest Tracker.*

#### Pour aller plus loin {#explore-further-2}

- **Répartition du trafic / canary.** Listez les réplicas, puis envoyez 10 % vers le plus récent et conservez 90 % sur
  le précédent, avec un tag stable pour chacun :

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
  chaque tag obtient sa propre URL (`https://canary---...run.app`). Les entrées dont la somme n'est pas égale à 100, ou une
  entrée REVISION sans `revision`, font échouer le plan.
- **Les règles de protection du planificateur.** Deux vérifications au moment du plan dans ce wrapper protègent le planning. Soumettez
  `max_instance_count = 2` avec le planning par défaut : le plan échoue, car une deuxième
  instance active déclencherait chaque test planifié deux fois (le planificateur de Laravel ne disposant d'aucun verrou inter-instances).
  Soumettez ensuite `cpu_always_allocated = true` avec `min_instance_count = 0` : le plan échoue également.
- **La combinaison que les règles de protection ne détectent pas.** `min_instance_count = 0` avec
  `cpu_always_allocated = false` valide le plan, et le service semble opérationnel, mais environ 15
  minutes après la dernière visite, Cloud Run supprime l'instance et **aucun test planifié ne s'exécute tant qu'un
  utilisateur n'ouvre pas à nouveau la page**. `min_instance_count` détermine si le planificateur *existe* ;
  `cpu_always_allocated` détermine la fréquence à laquelle il s'exécute entre les requêtes. N'essayez pas ceci sur un
  déploiement dont vous tenez à l'historique, et si vous le faites, mesurez-le depuis le tableau de bord (via une interruption dans
  les résultats horaires) et non depuis `/api/healthcheck`, qui réveille l'instance par lui-même.
- **Le CPU toujours alloué est-il réellement nécessaire ?** Le module le maintient à `true`. Un test mené sur
  une application de scrutation comparable (Changedetection) a mesuré qu'un travail léger par minuteur suivait le rythme même
  avec un CPU basé sur les requêtes tant qu'une instance existait, tandis que les traitements intensifs pour le CPU ralentissaient fortement. Un test de
  vitesse sollicite intensivement le réseau et le CPU pendant toute sa durée, et personne n'a testé cette application avec
  `cpu_always_allocated = false` — conservez la valeur par défaut à moins de le mesurer vous-même.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- `memory_limit` doit rester supérieur ou égal à 512Mi : Cloud Run de 2e génération refuse toute valeur inférieure.
- `container_port` doit rester à 80 — le serveur Web de l'image LinuxServer écoute sur ce port.
- `container_image_source = "custom"` ne comporte aucun Dockerfile dans la configuration de Speedtest Tracker,
  ce qui fait échouer le plan. Conservez `prebuilt`. `container_image` peut pointer vers l'image en amont
  `ghcr.io/alexjustesen/speedtest-tracker` à la place, mais cette alternative n'a été exécutée sur
  aucun test.
- `execution_environment = "gen1"` est refusé au moment du plan lorsque NFS (Lab 11) est activé ;
  l'initialiseur s6-overlay de l'image LinuxServer est également connu pour échouer sous le bac à sable de la 1re génération, donc conservez `gen2`.
- `min_instance_count = 1` est également ce qui rend le test de disponibilité (uptime check) possible dans le Lab 14.
- Conservez `max_instance_count = 1` sauf si vous désactivez `speedtest_schedule` et ne souhaitez qu'un tableau de bord.

#### Rétablir {#revert-2}

```hcl
cpu_limit            = "1000m"
memory_limit         = "1Gi"
cpu_always_allocated = true
min_instance_count   = 1
max_instance_count   = 1
timeout_seconds      = 300
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

Le retour arrière (revert) crée un réplica supplémentaire ; l'instance reste active en permanence, comme dans la configuration de base.

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent accéder à l'URL `run.app` de Speedtest Tracker et exiger une
> connexion Google avant que quiconque n'affiche la page de connexion de Speedtest Tracker.

**Vous allez :** restreindre l'ingress et observer le code 404 distinct · choisir un mode d'egress · lire (ou
appliquer) l'IAP et voir les garde-fous lors du plan.
**Durée :** 15 min (ingress/egress) ; +15 min pour l'IAP · **Coût :** nul · **Prérequis /
configuration externe :** l'IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans
la console Cloud (API et services → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les nouveaux
projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | `all`, `internal`, `internal-and-cloud-load-balancing`. Forcé sur la dernière valeur lorsque Cloud Armor/CDN est activé (Lab 17). |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | `PRIVATE_RANGES_ONLY` ou `ALL_TRAFFIC` via le VPC (et son Cloud NAT). |
| `enable_iap` | `false` | **No** | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google avant que les utilisateurs ne puissent accéder à l'application Speedtest Tracker. Utilise l'intégration IAP native de Cloud Run — aucun équilibreur de charge requis. Utile pour restreindre l'accès administrateur aux seuls utilisateurs autorisés. Lorsqu'il est activé, configurez iap_authorized_users et iap_authorized_groups pour accorder l'accès. |
| `iap_authorized_users` | `[]` | Yes | Utilisateurs individuels ou comptes de service autorisés à accéder à l'application via l'IAP. S'applique uniquement lorsque enable_iap est défini sur true. Utilisez le format 'user:email@example.com' ou 'serviceAccount:sa@project.iam.gserviceaccount.com'. Les utilisateurs doivent posséder un compte Google. (par ex., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Groupes Google autorisés à accéder à l'application via l'IAP. S'applique uniquement lorsque enable_iap est défini sur true. Utilisez le format 'group:name@example.com' par_exemple. Préféré aux utilisateurs individuels pour la gestion des accès au niveau de l'équipe. Au moins l'un des paramètres iap_authorized_users ou iap_authorized_groups doit être spécifié lorsque l'IAP est activé. (par ex., ['group:engineering@example.com']) |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'ingress (aucune configuration externe requise) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place, environ 2 minutes. Aucun changement de base de données ou de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/api/healthcheck" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/api/healthcheck` renvoie de nouveau 200. *Vérifié sur
`App_CloudRun` ; non réexécuté sur Speedtest Tracker.*

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : un appel non authentifié à `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion de Speedtest Tracker.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` affiche
  l'agent de service IAP comme invoker et aucun `allUsers`.
- **Garde-fous, sans marque :** définissez `enable_iap = true` sans utilisateurs, ou dans un projet sans
  écran de consentement. Le plan échoue avant toute modification. C'est voulu : l'activation de l'IAP
  supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Speedtest Tracker injoignable
  par quiconque.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de Speedtest Tracker (les tests de débit
  eux-mêmes ainsi que les webhooks de notification ou les e-mails) via le VPC et son Cloud NAT. Vérifiez
  que le service renvoie toujours 200, puis lancez un test de débit : le résultat reflète désormais le chemin NAT
  plutôt que l'egress direct de Cloud Run. *Non mesuré dans les tests.*

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = ingress interne ;
  la page `Error 404 (Not Found)!!1` de Google = autorisation d'invocation manquante ; la page 404
  de Speedtest Tracker = chemin incorrect.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec `enable_cdn` du Lab 10.
- L'IAP ajoute une étape de connexion en amont de Speedtest Tracker ; Speedtest Tracker nécessite toujours sa propre authentification derrière.
- L'IAP n'affecte pas les tests planifiés : ils s'exécutent à l'intérieur de l'instance et ne nécessitent aucune requête entrante.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

La désactivation de l'IAP rétablit la liaison d'invocation publique.

---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre correctement la configuration et les identifiants au conteneur, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en texte clair · référencer un secret Secret Manager existant · observer la conversion d'une variable en texte clair nommée comme un identifiant en un secret · ajouter une annotation de service personnalisée et des labels de service.
**Durée :** 20 à 30 min · **Coût :** nul · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Variables d'environnement en texte clair injectées dans la révision Cloud Run au moment de l'exécution. À utiliser pour les configurations de Speedtest Tracker non sensibles telles que les paramètres MAIL_*, DISPLAY_TIMEZONE ou SPEEDTEST_SERVERS. Pour les valeurs sensibles telles que les mots de passe de base de données ou les clés d'authentification, utilisez secret_environment_variables à la place. (par ex., &#123; DISPLAY_TIMEZONE = "UTC", SPEEDTEST_SERVERS = "12345" }) |
| `secret_environment_variables` | `{}` | Yes | Références de secrets Secret Manager injectées en tant que variables d'environnement dans la révision Cloud Run. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. La valeur du secret est résolue au moment de l'exécution ; le texte clair n'est jamais stocké dans l'état Terraform. (par ex., &#123; MAIL_PASSWORD = "mail-password-secret" }) |
| `protect_sensitive_environment_variables` | `true` | Yes | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Yes | Temps d'attente en secondes après la création ou la mise à jour d'un secret avant de procéder aux opérations dépendantes. Permet à la réplication globale de Secret Manager de se terminer avant que l'application n'essaie de lire la valeur du secret. Augmentez cette valeur si les déploiements échouent avec des erreurs de secret introuvable. Plage valide : 0–300. (par ex., 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de rotation pour les secrets gérés par Secret Manager. Configure une notification Pub/Sub pour alerter lorsqu'une rotation est requise. Spécifié sous forme de durée en secondes avec un suffixe 's'. Définissez sur null pour désactiver les notifications de rotation. (par ex., '2592000s' pour 30 jours, '7776000s' pour 90 jours) |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que le service référencera (un réplica géré par l'utilisateur dans votre région, ce qui satisfait les stratégies d'organisation restreignant l'emplacement) :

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

**Mise à jour**. Crée un nouveau secret pour `LAB_PASSWORD`, des attributions IAM sur les deux secrets et une nouvelle révision (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-4}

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

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence de secret y figure — et pourtant le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`. *Vérifié sur `App_CloudRun` ; non réexécuté sur Speedtest Tracker.*

Speedtest Tracker lit ses paramètres facultatifs — par exemple les paramètres de messagerie pour les notifications — à partir
de variables d'environnement ; ce groupe est donc la méthode pour les configurer. Placez tout mot de passe dans
`secret_environment_variables`, ou laissez ce groupe le déplacer pour vous.

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec — les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` en `"604800s"` (7 jours) et vérifiez `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans le suffixe `s` pour observer la vérification du format lors du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` programme uniquement une notification. Sans `enable_auto_password_rotation` (Lab 12), rien ne subit de rotation.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, puis appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier les sauvegardes de la base de données de Speedtest Tracker, en effectuer une à la demande, découvrir le contenu d'une sauvegarde et savoir comment en restaurer une.

**Vous allez :** modifier le planning et la durée de rétention des sauvegardes · exécuter une sauvegarde à la demande et ouvrir l'archive · suivre (ou exécuter) une restauration.
**Temps :** 20 à 30 min · **Coût :** faible (stockage Cloud Storage) · **Prérequis / configuration externe :** une restauration nécessite un fichier préparé dans `gs://gcs-$SERVICE-backups/`. Speedtest Tracker ne fournit aucun dump de validation, l'étape de restauration utilise donc une sauvegarde effectuée lors de ce lab et **restaure par-dessus la base de données active**.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Modifiable sans recréer | Ce qu'il fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron définissant l'exécution automatisée du job de sauvegarde de la base de données et de NFS. Utilise le format cron Unix standard en UTC. Laisser vide pour désactiver les sauvegardes planifiées. (ex. : '0 2 * * *' pour tous les jours à 02:00 UTC, '0 */6 * * *' toutes les 6 heures) |
| `backup_retention_days` | `7` | Oui | Nombre de jours pendant lesquels le job de sauvegarde conserve ses archives dans `gcs-$SERVICE-backups` : une fois qu'une nouvelle sauvegarde est terminée, les plus anciennes sont supprimées et les trois plus récentes sont conservées. Il ne s'agit pas d'une règle de cycle de vie du bucket. |
| `enable_backup_import` | `false` | **Non** | Exécute `$SERVICE-backup-import` pendant l'apply pour restaurer `backup_file`. Avec `database_type = "NONE"`, il exécute `$SERVICE-files-import` à la place, ce qui restaure les fichiers d'un site disposant d'un dossier sur le disque partagé ou d'un bucket dédié, et est rejeté lors du plan si le site ne possède ni l'un ni l'autre. |
| `backup_source` | `"gcs"` | **Non** | Système source à partir duquel le fichier de sauvegarde est récupéré pour l'importation. Utilisez 'gcs' pour importer depuis un chemin Cloud Storage, ou 'gdrive' depuis un ID de fichier Google Drive. GCS est recommandé en production pour de meilleures sécurité et performances. Utilisé uniquement lorsque enable_backup_import est à true. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde à importer. Utilisez 'auto' pour détecter automatiquement le format à partir de l'extension de fichier (GCS uniquement). Pour les sources Google Drive, utilisez 'sql', 'tar' ou 'zip'. Utilisé uniquement lorsque enable_backup_import est à true. (ex. : 'sql', 'gz', 'tar', 'auto') |
| `backup_file` | `"backup.sql"` | **Non** | Nom du fichier de sauvegarde à restaurer, situé dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier brut, et non un URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'importation. Utilisé uniquement lorsque enable_backup_import est à true. (ex. : 'backup.sql', '2024-01-15-dump.sql.gz') |

#### Étape 1 — Configurer {#step-1--configure-5}

Modifiez d'abord uniquement le planning et la rétention, puis effectuez une sauvegarde :

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Apply {#step-2--apply-5}

**Mise à jour**. Modifie en place le job Cloud Scheduler et le paramètre de rétention du job de sauvegarde (environ 1 minute) ; le service n'est pas touché.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
# Schedule and retention
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" \
  --format="table(name.basename(),schedule,state)" | grep "$SERVICE"     # …-backup-schedule  30 4 * * *  ENABLED
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file (list recursively)
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -r -l "gs://gcs-$SERVICE-backups/"

LATEST=$(gcloud storage ls -r "gs://gcs-$SERVICE-backups/backups/" | grep tar.gz | sort | tail -1)
gcloud storage cp "$LATEST" ./speedtest-backup.tar.gz
tar -tzf speedtest-backup.tar.gz | head -20
```

*Vérifié sur WordPress, la référence MySQL (consultez le [lab WordPress](Wordpress_CloudRun.md), Lab 7), qui exécute le même job d'exportation vers le même chemin Cloud SQL pour MySQL.* Là-bas, l'exportation consistait en un fichier `.tar.gz` contenant `database.sql` (un dump MySQL des tables de l'application) et `nfs_files/`, une copie du partage NFS, car WordPress a NFS activé. Speedtest Tracker a NFS désactivé par défaut, attendez-vous donc au dump de la base de données sans copie du partage — cela n'a pas été vérifié sur ce module. Pour Speedtest Tracker, `database.sql` contient tous les résultats de tests de vitesse, les utilisateurs et les paramètres : c'est l'état complet de l'application.

**Restauration (optionnel, déploiements de lab uniquement).** Copiez le nom du fichier archive (la partie après `backups/`) et appliquez une seconde mise à jour :

```hcl
enable_backup_import = true                          # restore once during this apply
backup_source        = "gcs"
backup_file          = "backups/<archive-name>.tar.gz"
backup_format        = "tar.gz"
```

Pour restaurer uniquement la base de données, préparez plutôt un fichier `.sql` brut et définissez `backup_format = "sql"`.
La restauration n'a pas été exécutée sur Speedtest Tracker ni sur la référence MySQL — considérez-la comme du *code uniquement*.

#### Pour aller plus loin {#explore-further-5}

- Déclenchez le chemin planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- Importez un historique : téléchargez un fichier `mysqldump` d'un autre Speedtest Tracker (MySQL) vers `gs://gcs-$SERVICE-backups/` et restaurez-le comme décrit ci-dessus. Apportez également le fichier `APP_KEY` de l'autre instance, sans quoi tout ce que Speedtest Tracker a chiffré avec ne pourra pas être lu ; définissez-le sous le même nom avec `secret_environment_variables` (Lab 6). L'image migre un schéma plus ancien lors de son prochain démarrage.
- *Code uniquement.*

#### Points de vigilance {#watch-out-for-5}

- Une importation ne remplace jamais d'elle-même les données d'un site en cours d'exécution : elle s'arrête avec le message *"already has … tables, so the backup was not restored"*, et l'apply échoue. Restaurez dans un nouveau site. Pour remplacer les données intentionnellement, activez l'autorisation ponctuelle mentionnée par l'erreur ; tout ce qui a été enregistré depuis la sauvegarde sera alors perdu. Le même fichier n'est pas restauré deux fois : une note dans le bucket de sauvegardes l'empêche. Définissez `enable_backup_import = false` une fois la restauration effectuée.
- `backup_file` est un chemin à l'intérieur du bucket de sauvegardes, et non un URI. Un nom incorrect fait échouer le job d'importation, et l'apply avec lui.
- Un test de vitesse planifié peut écrire un résultat pendant qu'une restauration s'exécute. Restaurez pendant une période creuse, ou effacez `speedtest_schedule` (Lab 3) pendant toute la durée.
- Le bucket de sauvegardes est supprimé avec le déploiement. Copiez les archives que vous souhaitez conserver ailleurs avant la tâche 6.
- Une importation qui échoue avec `Access denied for user` signifie généralement que le mot de passe de la base de données et le secret ont divergé (Lab 12, `database_password_length`) ; relancez `$SERVICE-db-create`.

#### Rétablir {#revert-5}

```hcl
enable_backup_import  = false
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer Binary Authorization pour le service, voir ce qu'il fait et ne fait pas, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre depuis le service et ses composants associés · observer une vérification au moment du plan sur les boutons bascule Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build sur un push · *(externe)* promouvoir une release de dev vers staging puis prod.
**Temps :** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Coût :** nul (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour CI/CD uniquement — un dépôt GitHub sous votre contrôle et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit un ID d'installation de l'application Cloud Build GitHub. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Modifiable sans recréer | Ce qu'il fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Crée une connexion Cloud Build v2 GitHub et un déclencheur (trigger) de push. Nécessite `github_repository_url` (vérification au moment du plan) et un jeton ou un jeton stocké existant. |
| `github_repository_url` | `""` | Oui | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Oui | Personal Access Token (PAT) GitHub utilisé pour authentifier Cloud Build auprès du dépôt GitHub. Requis lorsque enable_cicd_trigger est à true. Pour le générer : GitHub Settings → Developer settings → Personal access tokens → Generate new token (classic). Portées requises : repo, admin:repo_hook, workflow, read:user, user:email, read:org. Exclusif avec github_app_installation_id. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application Cloud Build GitHub, utilisé comme alternative à un Personal Access Token pour s'authentifier auprès de GitHub. Pour le trouver : GitHub Settings → Applications → Configure Google Cloud Build → copiez l'ID depuis l'URL (ex. : .../installations/12345678). Exclusif avec github_token. Recommandé pour les dépôts au niveau de l'organisation. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | `branch_pattern`, `included_files`, `ignored_files`, `trigger_name`, `description`, `substitutions`. |
| `enable_cloud_deploy` | `false` | **Non** | Bascule le pipeline CI/CD des déploiements Cloud Build directs vers un pipeline Google Cloud Deploy géré avec des étapes de promotion définies. Active une livraison progressive contrôlée avec des approbations facultatives entre les étapes. Lorsqu'il est activé, Cloud Build crée une release Cloud Deploy déployant automatiquement vers dev ; promouvez vers staging et prod via la console Google Cloud ou 'gcloud deploy releases promote'. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. Chaque étape crée une cible Cloud Deploy et un service Cloud Run associé. Les noms des étapes deviennent des profils Skaffold et doivent être uniques. Définissez require_approval = true pour imposer une validation manuelle avant la promotion. Utilisé uniquement lorsque enable_cloud_deploy est à true. Pipeline par défaut : dev → staging → prod (prod nécessite une approbation). Exemple : [&#123; name = "dev", require_approval = false, auto_promote = true }, &#123; name = "prod", require_approval = true }]. Supprimer une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Binary Authorization (aucune configuration externe) :

```hcl
enable_binary_authorization = true
```

CI/CD (externe — uniquement si vous possédez un dépôt et des identifiants) :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"        # or github_app_installation_id = "<installation-id>"
cicd_trigger_config   = { branch_pattern = "^main$", ignored_files = ["**.md"] }
```

#### Étape 2 — Apply {#step-2--apply-6}

**Mise à jour**. `enable_binary_authorization` n'est pas modifiable sans recréer : le service est mis à jour avec une référence de politique Binary Authorization et l'image est signée (~5 min). CI/CD ajoute la connexion, le lien vers le dépôt et le déclencheur (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-6}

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

Attendez-vous à un déclencheur dont le nom contient votre locataire et le nom de votre application, ainsi qu'à un nouveau build (et révision) pour chaque push vers la branche. *Binary Authorization vérifié sur `App_CloudRun` ; le pipeline GitHub constitue une configuration externe et ne fait pas partie de cet enregistrement.*

Speedtest Tracker est pré-construit, un déclencheur CI/CD n'a donc de sens que si vous maintenez votre propre dépôt d'images ; avec l'image par défaut, il n'y a rien à construire. L'image par défaut est un nom court Docker Hub (`linuxserver/speedtest-tracker`), ce qui correspond exactement au cas où Binary Authorization nécessite une référence entièrement qualifiée — les conventions du dépôt consignent ce bug et sa correction ; vérifiez que la révision se déploie après l'activation.

#### Pour aller plus loin {#explore-further-6}

- **Garde-fous.** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent au moment du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services des étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, toutes les images s'exécutent. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; cela se définit dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière compris.
- Cloud Deploy est un **deuxième chemin d'exécution** : chaque étape possède son propre service, sa propre base de données et ses propres jobs. L'image n'est pas non plus mise en miroir sur ce chemin.
- Le jeton GitHub n'est nécessaire que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false` et `cicd_enable_cloud_deploy = false` si vous les aviez définis). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données de Speedtest Tracker dans le cadre d'un déploiement.

**Vous allez :** préparer deux scripts MySQL interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils ont bien été exécutés dans l'ordre, en tant qu'utilisateur de l'application.
**Temps :** 20 à 30 min · **Coût :** nul · **Prérequis / configuration externe :** un bucket pour les scripts. Ce lab utilise le propre bucket de sauvegardes du module, qui existe toujours.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS sur la base de données de l'application après le provisionnement. Utile pour les migrations de bases de données de Speedtest Tracker, la création de tables personnalisées ou le chargement de données initiales. Configurez le bucket source et le chemin à l'aide de custom_sql_scripts_bucket et custom_sql_scripts_path. |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL à exécuter sur la base de données (sans le préfixe gs://). Le compte de service Cloud Run doit disposer d'un accès en lecture à ce bucket. Requis lorsque enable_custom_sql_scripts est true. (ex. : 'my-sql-scripts-bucket') |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS à partir duquel les scripts SQL sont synchronisés et exécutés. Tous les fichiers .sql trouvés sous ce préfixe sont exécutés dans l'ordre lexicographique. Nommez les scripts avec des préfixes numériques pour contrôler l'ordre d'exécution (ex. : '001_schema.sql', '002_data.sql'). Requis lorsque enable_custom_sql_scripts est true. (ex. : 'scripts/init/', 'migrations/v2/') |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur root de la base de données au lieu de l'utilisateur de la base de données de l'application. À activer uniquement lorsque les scripts nécessitent des privilèges élevés tels que la création d'utilisateurs, l'installation de plugins ou la modification du schéma système MySQL. Utilisé uniquement lorsque enable_custom_sql_scripts est true. |
| `nfs_instance_name` | `""` | **Non** | Cible une machine virtuelle NFS spécifique au lieu de la découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour une machine virtuelle NFS intégrée (inline) (mode autonome uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

#### Étape 1 — Configurer {#step-1--configure-7}

Préparez deux scripts où le second dépend du premier, afin qu'un mauvais ordre échoue clairement :

```bash
printf 'CREATE TABLE IF NOT EXISTS lab_order (id INT AUTO_INCREMENT PRIMARY KEY, note VARCHAR(100));\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\n" > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://gcs-$SERVICE-backups/sql/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "gcs-<service>-backups"   # paste the real bucket name ($SERVICE expanded)
custom_sql_scripts_path     = "sql/"
custom_sql_scripts_use_root = false                     # prove the app user has enough privilege
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Crée et exécute le job `$SERVICE-custom-sql` (environ 2 à 3 minutes) ; l'apply échoue si l'un des scripts échoue.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
gcloud run jobs executions list --job="$SERVICE-custom-sql" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,status.succeededCount,status.failedCount)"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-custom-sql\"" \
  --project="$PROJECT" --limit=40 --format="value(textPayload)" | grep -E "Found|Executing|✓|✗|ERROR"
```

Attendez-vous à voir `Found 2 SQL script(s)`, `Executing scripts as application user: …`, puis `01-create.sql`
avant `02-insert.sql`, chacun suivi de `✓ Script … executed successfully`. *Vérifié sur
WordPress, la référence MySQL (voir le [lab WordPress](Wordpress_CloudRun.md), Lab 9) ; non rejoué sur Speedtest Tracker.* Pour voir la ligne,
ouvrez **Cloud SQL Studio** sur `$SQL_INSTANCE`, connectez-vous à la base de données Speedtest Tracker avec l'utilisateur et
le mot de passe de la tâche 2 et exécutez `SELECT * FROM lab_order;`.

#### Pour aller plus loin {#explore-further-7}

- Ajoutez `03-user.sql` avec `CREATE USER IF NOT EXISTS 'labreader'@'%' IDENTIFIED BY '<pw>';` et
  exécutez-le avec `use_root = false`, puis `true`, pour voir quelles instructions nécessitent l'utilisateur root.
- Définissez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe
  vide ne lancerait rien silencieusement).

#### Points de vigilance {#watch-out-for-7}

- Chaque `.sql` sous le préfixe s'exécute à chaque apply où le job s'exécute. Écrivez des scripts
  idempotents (`IF NOT EXISTS`).
- Ne modifiez pas les tables internes de Speedtest Tracker à partir de SQL ; les migrations Laravel s'attendent à trouver son schéma. Utilisez plutôt les pages de paramètres de l'application. La lecture de la table de résultats est autorisée.
- `use_root = true` exécute du SQL arbitraire avec des privilèges globaux à l'instance sur une instance **partagée**.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket et le chemin ; faites un apply. Supprimez les fichiers
préparés avec `gcloud storage rm "gs://gcs-$SERVICE-backups/sql/**"`. La table `lab_order` reste dans
la base de données ; supprimez-la depuis Cloud SQL Studio si vous le souhaitez.

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Speedtest Tracker derrière un équilibreur de charge HTTPS mondial doté d'un pare-feu d'application Web,
> d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui déploie l'équilibreur de charge et bascule le trafic entrant) · accéder à
Speedtest Tracker sur un nom d'hôte automatique `nip.io` · prouver que les sondes XSS et d'injection SQL sont bloquées · activer
le CDN.
**Temps :** 30 à 45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de transfert mondiale, une IP statique et une politique Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS dont vous contrôlez la gestion.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_domains` | `[]` | Oui | Liste des noms de domaine personnalisés à associer à l'équilibreur de charge Cloud Armor. Le module provisionne des certificats SSL gérés par Google pour chaque domaine. Le DNS doit être configuré pour pointer vers l'IP de l'équilibreur de charge avant que les certificats ne puissent être provisionnés. Utilisé uniquement lorsque enable_cloud_armor est true. (ex. : ['app.example.com', 'www.example.com']) |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS mondial pour mettre en cache les ressources statiques et les réponses API sur les emplacements en périphérie (edge) de Google. Réduit la latence pour les utilisateurs finaux et déleste le service Cloud Run. Utilisé uniquement lorsque enable_cloud_armor est true. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry pour ce déploiement. Sert de filet de sécurité — les images dépassant ce nombre peuvent être supprimées par d'autres politiques de nettoyage, mais ne sont pas supprimées indépendamment. S'applique uniquement au référentiel créé en interne (inline) et est limité aux images de ce déploiement par nom de paquet. Définissez sur 0 pour désactiver la protection de rétention. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Si défini sur true, supprime automatiquement les images de conteneur sans tag (couches orphelines et artéfacts de build intermédiaires) du référentiel Artifact Registry créé en interne (inline). N'affecte que les images associées au nom d'application de ce déploiement — les autres images du même référentiel ne sont pas touchées. (ex. : true) REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé en interne. Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du référentiel à 30 comme défini dans Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées du référentiel Artifact Registry créé en interne (inline). Les images comprises dans la limite max_images_to_retain sont toujours conservées quel que soit leur âge. N'affecte que les images associées au nom d'application de ce déploiement — les autres images du même référentiel ne sont pas touchées. Définissez sur 0 pour désactiver la suppression basée sur l'âge. (ex. : 30) REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé en interne. Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du référentiel à 30 comme défini dans Services_GCP. |
| `enable_cloud_armor` | `false` | **Non** | Active une politique de sécurité de pare-feu d'application Web (WAF) Cloud Armor placée devant un équilibreur de charge HTTPS mondial. Offre une protection contre les menaces du Top 10 de l'OWASP, une atténuation des attaques par déni de service (DDoS) et des contrôles de liste blanche/noire d'adresses IP. Lorsqu'il est activé, configurez application_domains avec vos noms de domaine personnalisés. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages CIDR IP autorisées à contourner certaines restrictions réseau pour l'accès administratif. À utiliser pour mettre sur liste blanche les plages IP de bureau ou de VPN pour un accès direct au service Cloud Run ou à Cloud SQL. (ex. : ['203.0.113.0/24', '198.51.100.0/24']) |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à environ 15 à 17 nouvelles ressources (politique de sécurité, NEG, service backend, mappage d'URL, IP globale, certificat, proxy HTTPS, règles de transfert) et à une modification du trafic entrant sur le service. L'apply prend 5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre 15 à 60 minutes supplémentaires.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Speedtest Tracker through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/healthcheck"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/admin/login?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/admin/login?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE et un blocage basé sur le taux, et les deux URLs de sonde renvoient **403**. *Vérifié sur `Odoo_CloudRun` ; non rejoué sur Speedtest Tracker.*

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `speed.<your-domain>` pointant vers `LB_IP`, puis configurez
  `application_domains = ["speed.<your-domain>"]`. Surveillez le certificat avec
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 redirige vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/admin/login" | grep -i location`.
- Vérifiez les accès au CDN avec `curl -sI "https://$LB_HOST/favicon.ico" | grep -i -E "age|cache"`
  lors de requêtes répétées.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200 d'ici là. Patientez avant de conclure que la politique ne fonctionne pas.
- **`APP_URL` suit l'équilibreur de charge.** Lorsqu'il est activé, la plateforme définit `APP_URL` sur le nom d'hôte de l'équilibreur de charge (votre première entrée `application_domains`, ou l'hôte `nip.io`), car l'adresse `run.app` est fermée. Les liens dans les notifications planifiées l'utilisent. *Code uniquement* : non exécuté sur Speedtest Tracker.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est activé.
- Ne combinez pas le CDN avec l'IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

Le retour arrière supprime l'équilibreur de charge, la politique, le certificat et l'IP, et rétablit le trafic entrant à votre valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** ajouter des buckets et des montages GCS Fuse, et observer ce que l'activation du partage NFS persiste — ou non — pour Speedtest Tracker.

**Vous allez :** ajouter un bucket et un montage GCS Fuse · activer le NFS et relire le montage `/config` · confirmer où résident réellement les résultats.
**Temps :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent un anneau de clés KMS et des clés ; elles n'ont pas été testées lors du test de groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Commutateur principal pour `storage_buckets`. |
| `storage_buckets` | voir `variables.tf` | **Non** | Liste des buckets GCS à provisionner pour l'application. Chaque entrée définit un bucket avec un suffixe de nom (ajouté au nom du projet et de l'application), une classe de stockage, le versionnage, des règles de cycle de vie et des contrôles d'accès. Utilisé uniquement lorsque create_cloud_storage est défini sur true. Exemple : [&#123; name_suffix = "uploads", location = "US", storage_class = "STANDARD", force_destroy = true, versioning_enabled = false, public_access_prevention = "enforced" }]. |
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le service Cloud Run en tant que volume persistant partagé. Non requis par défaut — Speedtest Tracker stocke tous les résultats et la configuration dans Cloud SQL (MySQL), sans workflow de téléversement de fichiers par les utilisateurs. À activer uniquement si vous avez besoin de persister /config (par ex. des certificats SSL personnalisés) entre les redémarrages de conteneurs. Nécessite l'environnement d'exécution gen2. |
| `nfs_mount_path` | `"/config"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Utilisé uniquement lorsque enable_nfs est défini sur true. (ex. : '/config') |
| `gcs_volumes` | `[]` | **Non** | Liste des buckets GCS à monter en tant que volumes du système de fichiers à l'intérieur du conteneur via GCS Fuse. Chaque entrée spécifie le nom du bucket, le chemin de montage dans le conteneur et des options de montage facultatives. Nécessite l'environnement d'exécution gen2. Exemple : [&#123; name = "wp-uploads", bucket_name = "my-wp-uploads", mount_path = "/var/www/html/wp-content/uploads", readonly = false }]. |
| `manage_storage_kms_iam` | `false` | **Non** | Crée l'anneau de clés CMEK du projet / `storage-key` s'il est absent et accorde au compte de service les droits de chiffrement/déchiffrement sur celui-ci. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Crée une clé KMS Artifact Registry et l'accorde à l'identité de service du registre. **[Externe]** dans le sens où elle modifie l'état KMS du projet. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },                                   # keep the default bucket
  { name_suffix = "media", storage_class = "STANDARD" },      # a new bucket for the extra mount
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
enable_nfs     = true       # off by default: the app's state is in Cloud SQL
nfs_mount_path = "/config"  # the default: the LinuxServer image's own config directory
```

`storage_buckets` remplace la liste du module, vous devez donc redéfinir `data`. La configuration de Speedtest Tracker n'ajoute aucun bucket propre.

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-media` et déploie une nouvelle révision avec le volume GCS supplémentaire et le volume NFS à `/config`. En l'absence de serveur NFS dans le projet, le module en crée un au préalable. Environ 3 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="table(name,versioning_enabled)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|server:|path:"
# expect gcs-$SERVICE-media at /mnt/gcs-media and the NFS volume at /config
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/healthcheck"   # still 200
```

*Création des buckets et montages GCS Fuse vérifiés sur `Odoo_CloudRun` ; non réexécutés sur Speedtest Tracker.*

**Où résident les résultats.** Chaque résultat de test de vitesse, utilisateur et paramètre est écrit dans Cloud SQL, et non dans un fichier : la référence du 14-09-2026 a confirmé l'affirmation du module selon laquelle les résultats résident dans la base de données, et `/config` est le répertoire propre de l'image LinuxServer (sa configuration et ses journaux). Par conséquent, les règles de verrouillage SQLite et de stockage réseau de ce dépôt ne s'appliquent pas ici : rien de ce dont l'application dépend n'est un fichier de base de données sur un stockage réseau. Pour le constater par vous-même, notez le dernier résultat sur le tableau de bord, forcez une nouvelle révision et rechargez :

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

Les résultats sont toujours présents, que le NFS soit activé ou désactivé. (La **Mise à jour** suivante supprime `LAB_RESTART` ; c'est sans conséquence.) Ce qu'apporte le NFS, c'est que tout ce que l'image écrit sous `/config` — par exemple des certificats personnalisés, comme le mentionne la description de `enable_nfs` — survit à une nouvelle révision. *Non testé sur les autres environnements.*

#### Explorer plus loin {#explore-further-9}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.
- Comptez les résultats avant et après le redémarrage avec Cloud SQL Studio (le Lab 12 fournit les identifiants) — le nombre de lignes constitue l'enregistrement durable.

#### Points de vigilance {#watch-out-for-9}

- La suppression d'une entrée de `storage_buckets` (y compris le paramètre par défaut `data`) supprime ce bucket et son contenu (`force_destroy` est défini sur true par défaut).
- Le texte du formulaire de `enable_nfs` indique "Cloud Filestore". Sur un socle `Services_GCP`, le partage est la VM NFS partagée.
- Le montage de NFS par-dessus `/config` remplace tout ce que l'image y avait placé par le contenu du partage ; l'initialisation de LinuxServer recrée ses valeurs par défaut sur un partage vide.
- `execution_environment = "gen1"` avec NFS ou GCS Fuse est rejeté au stade du plan (Lab 4).

#### Revenir en arrière {#revert-9}

```hcl
storage_buckets = [{ name_suffix = "data" }]
gcs_volumes     = []
enable_nfs      = false
```

Ceci supprime `gcs-$SERVICE-media` et retire les deux montages supplémentaires. Le serveur NFS partagé, s'il a été créé par le module, est partagé entre les tenants et demeure présent.

---

### Lab 12 — Base de données sous-jacente (Group 12) {#lab-12--database-backend-group-12}

> **Objectif :** identifier l'identité MySQL de Speedtest Tracker, l'exposer sous des noms supplémentaires, automatiser la rotation de son mot de passe et observer le comportement d'un Speedtest Tracker en cours d'exécution lors de cette opération.

**Vous allez :** confirmer quelles variables nomment réellement la base de données · ajouter des alias de variables d'environnement · activer la rotation automatique du mot de passe et l'exécuter de bout en bout.
**Temps :** 30–40 min · **Coût :** faible (un job de rotation et un petit service de répartition) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"MYSQL_8_0"` | **Non** | Moteur de base de données Cloud SQL à provisionner. Speedtest Tracker prend en charge MySQL/MariaDB (ainsi que SQLite par défaut à l'intérieur du conteneur, que ce module n'utilise pas). Utilisez 'MYSQL' ou 'MYSQL_8_0' pour des déploiements à version épinglée, ou 'NONE' pour ignorer le provisionnement de la base de données. |
| `db_name` | `"speedtesttracker"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL MySQL. Injecté dans Speedtest Tracker en tant que variable d'environnement DB_DATABASE. (ex. : 'speedtesttracker', 'speedtesttracker_prod') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"speedtesttracker"` | Oui | Nom de l'utilisateur de base de données créé pour l'application Speedtest Tracker. Injecté dans l'application en tant que variable d'environnement DB_USERNAME. (ex. : 'speedtesttracker', 'speedtesttracker_svc') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe généré (16–64). Le modifier sur un déploiement en cours d'exécution rompt la connexion à la base de données — voir la section *Points de vigilance*. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données utilisant Cloud Run et Eventarc. Lorsqu'il est activé, le mot de passe de la base de données subit une rotation selon le calendrier défini par secret_rotation_period, et la nouvelle valeur est propagée à l'application via Secret Manager. Nécessite la définition de secret_rotation_period. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après un événement de rotation de mot de passe de base de données avant de redémarrer le service Cloud Run pour qu'il prenne en compte la nouvelle valeur du secret. Permet à la réplication de Secret Manager de se terminer avant que l'application ne se reconnecte. (ex. : 90) |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
db_host_env_var_name           = "MYAPP_DB_HOST"
db_port_env_var_name           = "MYAPP_DB_PORT"
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

Seuls les alias d'hôte et de port figurent sur ce formulaire ; les noms d'utilisateur, de nom de base de données et de mot de passe sont fixés aux noms Laravel de Speedtest Tracker (`DB_USERNAME`, `DB_DATABASE`, `DB_PASSWORD`) par le wrapper.

**`db_name` et `db_user` sont inopérants en tant que noms.** Le socle nomme la base de données et l'utilisateur d'après le service et injecte ces valeurs, de sorte que la modification de l'un ou l'autre champ ne renomme rien. L'étape de vérification ci-dessous indique les véritables noms.

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. Ajoute les alias (nouvelle révision), le job de rotation, le service de répartition, le déclencheur Eventarc et un compte de service dédié au rotateur (environ 4 minutes).

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
# The database and user the foundation really created
gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT" --format="value(name)" | grep -v _schema
gcloud sql users list --instance="$SQL_INSTANCE" --project="$PROJECT" --format="value(name)"

# Aliases next to the canonical variables
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "DB_HOST|DB_PORT|MYAPP_"
```

Attendez-vous à trouver une base de données et un utilisateur nommés d'après le service, et `MYAPP_DB_HOST` égal à `DB_HOST` : avec `enable_cloudsql_volume = false` (valeur par défaut de ce module), les deux portent l'adresse IP privée, car Speedtest Tracker communique avec MySQL sur TCP.

Effectuez maintenant une rotation complète du mot de passe :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
curl -s -w "\nHTTP %{http_code}\n" "$SERVICE_URL/api/healthcheck"
```

Attendez-vous à `=== Rotation complete. New=… Old=… ===` et à une nouvelle version `ENABLED`, la précédente étant `DISABLED`. *Vérifié sur WordPress, la référence MySQL (voir le [lab WordPress](Wordpress_CloudRun.md), Lab 12), et sur `Odoo_CloudRun` pour PostgreSQL ; non réexécuté sur Speedtest Tracker.* Sur WordPress, le rotateur a redémarré le service avec le nouveau mot de passe (ligne `Step 4b: Rolling a new revision`) et le site est redevenu accessible après environ 36 secondes. Speedtest Tracker lit également `DB_PASSWORD` au démarrage, attendez-vous donc au même comportement : si aucune ligne `Step 4b` n'apparaît, forcez vous-même une nouvelle révision avec `gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" --update-env-vars=ROTATION_CHECK="$(date +%s)"`, puis vérifiez `/api/healthcheck` et connectez-vous.

#### Explorer plus loin {#explore-further-10}

- Vérifiez qu'aucun autre élément n'utilise l'ancien mot de passe : `gcloud sql users list` affiche un seul utilisateur pour le service, et l'ancienne version du secret reste `DISABLED` (conservée pour un retour arrière, non utilisée).
- Après une rotation, confirmez également que le test de vitesse planifié suivant a généré un résultat : le planificateur est l'élément qui échoue silencieusement si la connexion à la base de données est rompue.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` rompt la connexion s'il est modifié sur un déploiement en cours d'exécution.** Il écrit un nouveau mot de passe dans Secret Manager alors que la base de données contient toujours l'ancien. Pour rétablir la situation, réexécutez le job de base de données idempotent : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Utilisez `enable_auto_password_rotation` pour modifier les mots de passe.
- **Ne modifiez pas `database_type`.** Le module définit `DB_CONNECTION = mysql` et le job `db-init` est réservé à MySQL, de sorte que `POSTGRES` ou `NONE` empêcherait Speedtest Tracker de démarrer.
- **La rotation ne touche jamais `APP_KEY`.** Ne faites pas pivoter ce secret manuellement : Laravel chiffre les valeurs stockées à l'aide de celui-ci.

#### Revenir en arrière {#revert-10}

Remettez les deux champs `*_env_var_name` à `""` et `enable_auto_password_rotation = false`, puis appliquez. Le job de rotation, le répartiteur, le déclencheur et le compte du rotateur sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret.

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs ponctuels et périodiques autour de Speedtest Tracker sans perdre
> les propres jobs `db-init` et `secure-admin` du module.

**Vous allez :** enchaîner un job après le `db-init` du module · ajouter un job planifié qui
vérifie le `/api/healthcheck` de Speedtest Tracker · exécuter le job planifié à la demande.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés une fois pendant ou après le déploiement pour initialiser l'application. Les usages courants incluent la configuration de la base de données et la configuration initiale. Chaque job s'exécute séquentiellement dans l'ordre indiqué, sauf si depends_on_jobs est spécifié. Définissez execute_on_apply = true pour exécuter le job à chaque apply Terraform. Exemple : [&#123; name = "db-init", image = "mysql:8.0-debian", command = [], execute_on_apply = true }]. |
| `cron_jobs` | `[]` | Oui | Liste des tâches planifiées récurrentes déployées en tant que jobs Cloud Run déclenchés par Cloud Scheduler. Chaque entrée définit le conteneur du job, le planning au format cron, les limites de ressources et les montages de volume NFS ou GCS optionnels. Définissez paused = true pour désactiver un job sans le supprimer. Remarque : Speedtest Tracker exécute déjà son propre planning de test de vitesse en interne via SPEEDTEST_SCHEDULE — utilisez cette variable uniquement pour des tâches de maintenance externe sans rapport (par exemple, un export de sauvegarde périodique). Exemple : [&#123; name = "db-backup", schedule = "0 2 * * *", image = "mysql:8.0-debian", command = ["mysqldump"] }]. |

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [
  { # your job, chained after db-init
    name = "lab-marker", description = "Print a marker after db-init"
    image = "alpine:3.19", depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"]
    args = ["echo 'lab init job ran at' $(date -u)"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "health-check", schedule = "*/30 * * * *", image = "curlimages/curl:8.10.1"
  # a literal URL: Cloud Run does not expand $(VAR); -f makes an HTTP error fail the job
  args = ["-fsS", "<your-service-url>/api/healthcheck"]
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

Ces jobs ne sont **pas** la façon dont Speedtest Tracker exécute ses tests de vitesse — ceux-ci s'exécutent dans le planificateur de l'application sur l'instance toujours active (always-on) (`speedtest_schedule`, Lab 3). Une entrée `cron_jobs` est un Cloud Run Job séparé qui démarre son propre conteneur.

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker`, `$SERVICE-health-check` et le déclencheur du planificateur, et exécute la chaîne d'initialisation dans l'ordre. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "lab init job ran at" + a timestamp

gcloud scheduler jobs describe "$SERVICE-health-check-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-health-check-trigger" --location="$REGION" --project="$PROJECT"
# after a minute: the latest execution succeeded (curl -f fails the job on any HTTP error)
gcloud run jobs executions list --job="$SERVICE-health-check" --project="$PROJECT" --region="$REGION" \
  --limit=1 --format="value(name,status.succeededCount,status.failedCount)"
```

Attendu : les jobs d'initialisation ont réussi, `lab-marker` après `db-init` ; le planificateur est `ENABLED`
avec votre cron ; et l'exécution manuelle a réussi. *Vérifié sur `Odoo_CloudRun` et sur WordPress (voir le [lab WordPress](Wordpress_CloudRun.md), Lab 13) ;
non réexécuté sur Speedtest Tracker.*

#### Pour aller plus loin {#explore-further-11}

- Définissez `paused = true` sur l'entrée cron et réappliquez : le job du planificateur devient `PAUSED`.
- Une requête vers `/api/healthcheck` constitue du trafic entrant. Ce module est déjà toujours actif, la
  vérification ne coûte donc rien de plus ici, mais sur une application à mise à l'échelle à zéro (scale-to-zero), un cron plus fréquent qu'environ
  toutes les 15 minutes la maintiendrait active et la facturerait comme si `min_instance_count = 1`.

#### Points de vigilance {#watch-out-for-11}

- Les propres jobs du module s'exécutent toujours ; votre liste s'ajoute à eux, vous n'avez donc pas à les redéfinir. Un job
  qui porte votre nom `db-init` ou `secure-admin` **remplace** celui intégré, utilisez donc d'autres noms.
- `script_path`, si vous l'utilisez, est relatif au répertoire du module.
- Les jobs d'initialisation contournent le point d'entrée (entrypoint) de l'image ; ce sont des conteneurs simples avec votre commande.
- Les Cloud Run Jobs nécessitent au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Les propres jobs du module restent ; vos jobs et le déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** ajuster les sondes de Speedtest Tracker à son temps de démarrage, obtenir un test de disponibilité (uptime check) qui vous alerte,
> et ajouter votre propre alerte de métrique.

**Vous allez :** inspecter et ajuster les sondes en direct · créer un test de disponibilité sur `/api/healthcheck` · ajouter une alerte sur le
volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité) · **Prérequis :** `min_instance_count >= 1`
pour le test de disponibilité (la base de référence l'inclut déjà), et `support_users` (Lab 2) si vous souhaitez
des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Cloud Run (startup probe), qui détermine quand le conteneur Speedtest Tracker est prêt à recevoir du trafic après son démarrage. Cloud Run ne dirigera pas de requêtes vers l'instance tant que cette sonde n'aura pas réussi. Un generous failure_threshold est utilisé en raison de la configuration de la connexion à la base de données et des migrations Laravel au premier démarrage. Exemple : &#123; enabled = true, type = "TCP", path = "/", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 15, failure_threshold = 20 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Cloud Run (liveness probe), qui vérifie périodiquement si le conteneur Speedtest Tracker en cours d'exécution est sain. Si la sonde échoue failure_threshold fois consécutives, Cloud Run redémarre le conteneur. Utilise l'endpoint de santé JSON non authentifié /api/healthcheck de Speedtest Tracker. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/healthcheck", initial_delay_seconds = 300, timeout_seconds = 60, period_seconds = 60, failure_threshold = 3 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité (uptime check) Google Cloud Monitoring qui envoie périodiquement des requêtes HTTP à l'application Speedtest Tracker à partir de plusieurs emplacements mondiaux. Déclenche une alerte si l'endpoint devient inaccessible. Les valeurs check_interval et timeout doivent être spécifiées en secondes avec un suffixe 's'. Exemple : &#123; enabled = true, path = "/api/healthcheck", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Politiques d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
uptime_check_config = { enabled = true, path = "/api/healthcheck", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "speedtest-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api/healthcheck"
  initial_delay_seconds = 300, timeout_seconds = 60, period_seconds = 120, failure_threshold = 3
}
```

Les sondes que ce module applique réellement sont `startup_probe` (TCP sur le port 80, délai de 30 s, jusqu'à
20 × 15 s) et `liveness_probe` (HTTP `/api/healthcheck`, première vérification après 300 s, afin que les migrations du
premier démarrage de l'image puissent se terminer). `startup_probe_config` et `health_check_config` sont déclarées
mais ne sont pas lues ici.

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (quand `support_users` est défini) et votre politique d'alerte,
et déploie une nouvelle révision pour la modification de la sonde. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|tcpSocket|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : la sonde de vivacité indique `path: /api/healthcheck` et `periodSeconds: 120` ; un test de disponibilité
`$SERVICE-uptime-check` sur `/api/healthcheck` par rapport à l'hôte du service (ou au nom d'hôte de l'équilibreur de charge si
le Lab 10 est appliqué) ; une politique `$SERVICE-speedtest-request-volume`. *Tests de disponibilité et politiques d'alerte vérifiés sur `Odoo_CloudRun` ; non
réexécutés sur Speedtest Tracker. `/api/healthcheck` renvoyant 200 provient de l'enregistrement du test Speedtest Tracker.*

#### Pour aller plus loin {#explore-further-12}

- **Un test de disponibilité ne prouve pas que le produit fonctionne.** `/api/healthcheck` répond 200 alors que le
  planificateur est bloqué, et le test de disponibilité lui-même constitue du trafic entrant qui maintient une instance
  active. Pour cette application, préférez une alerte sur l'*absence de nouveaux résultats* — par exemple un job `cron_jobs`
  (Lab 13) qui interroge l'horodatage du résultat le plus récent et échoue s'il est plus ancien que deux
  intervalles de planification. *Code uniquement : aucun test n'a construit ou exécuté un tel test.*
- Modifiez `startup_probe_config` et observez que rien ne change sur la révision — ce qui confirme quels champs
  sont pris en compte en direct.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal (front end) de Cloud Run répond lui-même à ce chemin, donc
  un test externe échouerait indéfiniment alors que le service est sain.
- Le test de disponibilité est supprimé si vous passez `min_instance_count` à 0 — de manière délibérée, car un test
  effectué sur un service à mise à l'échelle à zéro (scale-to-zero) le signale soit comme arrêté pendant qu'il dort, soit le maintient actif.
- Ne réduisez pas trop le paramètre `initial_delay_seconds` de la sonde de vivacité en dessous de 300 sur une nouvelle
  base de données : l'image effectue des migrations au premier démarrage, et une sonde qui échoue pendant les migrations redémarre
  le conteneur en plein milieu de la migration.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/api/healthcheck" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api/healthcheck"
  initial_delay_seconds = 300, timeout_seconds = 60, period_seconds = 60, failure_threshold = 3
}
```

---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** voir exactement ce que le module transmet à l'application concernant Redis et l'impact de la définition d'un mot de passe.

**Ce que vous allez faire :** lire les variables Redis injectées · modifier le port · définir `redis_auth` et observer ce qui est ajouté et ce qui est supprimé.
**Durée :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_redis` | `false` | **Non** | Active Redis comme backend de cache/session Laravel. Non requis par défaut — Speedtest Tracker fonctionne parfaitement avec le driver de cache fichier/sync pour un déploiement à instance unique. Lorsqu'il est défini sur true, configurez redis_host et redis_port pour pointer vers votre instance Redis. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis utilisé par Speedtest Tracker pour le cache. Requis lorsque enable_redis est défini sur true. Laissez vide pour utiliser la configuration Redis par défaut. Remplacez par un hôte Redis externe tel qu'une instance Memorystore (par ex. '10.0.0.5', 'redis.example.internal'). |
| `redis_port` | `"6379"` | Oui | Port TCP sur lequel le serveur Redis est à l'écoute. Doit correspondre au port configuré sur l'instance Redis. Speedtest Tracker l'utilise pour se connecter lors des opérations de cache (par ex. '6379'). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec l'authentification activée (AUTH), définissez cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie peut être stockée dans l'état Terraform ; restreignez donc l'accès à cet état. Définir une valeur MODIFIE également ce que le socle (Foundation) injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hôte:port) ; une fois défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que variable d'environnement simple et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se trouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true
redis_port   = "6380"                     # changes only what is injected; it does not reconfigure Redis
redis_auth   = "lab-redis-secret"         # injected as a SECRET; REDIS_URL is withdrawn
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Update**. Crée le secret d'authentification Redis et une nouvelle révision (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-13}

Lisez les variables avant et après :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 REDIS
```

| `redis_auth` | Injecté |
|---|---|
| `""` (référence) | `REDIS_HOST` = IP de la VM NFS, `REDIS_PORT` = 6379, `REDIS_URL` (cette adresse avec le numéro de base de données de ce site ; une référence de secret lorsque le Redis du tenant possède un mot de passe) |
| défini | `REDIS_HOST`, `REDIS_PORT` = 6380, `REDIS_AUTH` comme référence de secret — **pas de `REDIS_URL`** |

`REDIS_HOST` est égal à `NFS_SERVER_IP` lorsque `redis_host` est vide — vérifiez les deux dans la même sortie.

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = true`, `redis_host = ""` et `enable_nfs = false` dans un projet sans serveur NFS détectable : le plan échoue, car il n'y a aucun hôte vers lequel se replier.

#### Points de vigilance {#watch-out-for-13}

- Une application qui ne lit que `REDIS_URL` perd sa configuration Redis dès que vous définissez `redis_auth` ; une telle application doit construire l'URL elle-même à partir de `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH`.
- `redis_port` et `redis_auth` décrivent le serveur ; ils ne le modifient pas. Des valeurs erronées donnent une application qui ne peut pas se connecter tandis que le déploiement réussit.
- Définissez `enable_redis = false` pour les applications qui n'utilisent pas Redis.
- **Speedtest Tracker ne bascule pas automatiquement sur Redis.** Le texte explicatif de `enable_redis` indique qu'il
  « active Redis comme backend de cache/session Laravel », mais le module injecte uniquement les
  variables de connexion ci-dessus ; il ne définit aucun driver de cache, de session ou de file d'attente Laravel, de sorte que l'application conserve
  ses drivers par défaut. Pour qu'elle utilise Redis, vous devez également configurer le driver via
  `environment_variables` (Lab 6) — *code uniquement*, non exécuté dans les tests. Avec une seule instance et aucun
  besoin de cache partagé, laisser Redis désactivé constitue la valeur par défaut judicieuse.

#### Rétablir {#revert-13}

```hcl
redis_port = "6379"
redis_auth = ""
```

`REDIS_URL` revient et le secret d'authentification est supprimé.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer la journalisation d'audit détaillée et demander un périmètre VPC-SC tout en vérifiant honnêtement si un périmètre a été créé.

**Ce que vous allez faire :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet niché dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. Lorsqu'il est défini sur true, l'accès aux API GCP est restreint aux requêtes provenant de l'intérieur du périmètre VPC-SC configuré, empêchant ainsi l'exfiltration de données. Nécessite un périmètre VPC-SC existant dans le projet. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR pour le niveau d'accès réseau ; vide = découverte des sous-réseaux du VPC. |
| `vpc_sc_dry_run` | `true` | Oui | Journaliser les violations sans les bloquer. Conservez `true` tant que les journaux ne sont pas propres. |
| `organization_id` | `""` | Oui | ID d'organisation numérique ; requis pour les projets nichés dans des dossiers. |
| `enable_audit_logging` | `false` | **Non** | Active Cloud Audit Logs détaillés pour tous les services GCP pris en charge dans le projet. Capture les événements DATA_READ, DATA_WRITE et ADMIN_READ en plus de l'événement par défaut ADMIN_WRITE. Recommandé pour les environnements sensibles en matière de conformité. Augmente le volume des journaux et les coûts de stockage Cloud Logging associés. |

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_audit_logging = true
enable_vpc_sc        = true
vpc_sc_dry_run       = true              # observe, never enforce on first enable
vpc_cidr_ranges      = ["10.0.0.0/8"]
admin_ip_ranges      = ["<your-admin-cidr>"]   # Group 17 variable; VPC-SC skips when empty
# organization_id    = "<your-org-id>"   # required if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Update** (~3 à 5 min). Dans un projet sans organisation, ou niché dans un dossier sans `organization_id`, le journal affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **bien que vous ayez défini `enable_vpc_sc = true`** — le module rapporte ce qui s'est réellement produit, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, et non à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-14}

- Lisez un secret (`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) et trouvez l'entrée DATA_READ correspondante dans l'explorateur de journaux (Logs Explorer) — elle n'existe que si la journalisation d'audit est activée.

#### Points de vigilance {#watch-out-for-14}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Si `admin_ip_ranges` est vide, VPC-SC est ignoré pour éviter de bloquer l'accès aux administrateurs.

*La journalisation d'audit et le chemin d'évitement de VPC-SC ont été vérifiés sur `App_CloudRun` ; non réexécutés sur Speedtest Tracker.*

#### Rétablir {#revert-14}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Tâche 3 — Exploiter et maintenir en fonctionnement (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la nouvelle révision saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres de nombre min/max d'instances et en cliquant sur **Update** (mettre à jour) sur la page des détails du déploiement. Le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Voir le lab 4.

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version via **Update** (mettre à jour) sur la page des détails du déploiement ; le service pointe vers le nouveau tag Docker Hub (rien n'est buildé ou mis en miroir) et une nouvelle révision est déployée. Voir le lab 3.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancer un job de base de données** en cas de divergence entre les identifiants et la base de données (par exemple après une modification de la longueur du mot de passe) : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Les jobs d'initialisation avec `execute_on_apply = true` sont également réexécutés à chaque **Update** (mise à jour).

6. **Effectuer une sauvegarde avant des modifications risquées** : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (lab 7).

7. **Ouvrir une session de base de données** pour inspection ou maintenance. L'instance partagée utilise généralement uniquement une IP privée, utilisez donc **Cloud SQL Studio** dans la console (base de données et utilisateur `$SERVICE`, mot de passe provenant de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Si l'instance possède une IP publique, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="$SERVICE" --database="$SERVICE"` fonctionne également.

8. **Attention aux quotas régionaux.** Un service toujours actif (always-on) monopolise le quota de processeur Cloud Run 24h/24 et 7j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** (mettre à jour) ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro instance tout en continuant à comptabiliser `Ready`.

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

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

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur et de la mémoire. Le module crée des stratégies d'alerte sur le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** (uptime check) n'existe que si vous l'avez activé **et** que le service maintient au moins une instance active (lab 14) ; vérifiez qu'il est au vert sous Surveillance (Monitoring) → Tests de disponibilité (Uptime checks), et examinez Alertes (Alerting) → Stratégies (Policies).

3. **Piste d'audit** — avec `enable_audit_logging = true` (lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Journalisation (Logging) → Explorateur de journaux (Logs Explorer)** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance les plus fréquents. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas selon la charge de travail déployée dans le conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour détecter les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont bien été résolus. Un mauvais paramètre `container_port` ou une sonde de disponibilité (readiness) sur un chemin que l'application ne dessert pas empêche la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans journaux de conteneur :** lisez le titre de la page (lab 5) — 404 de l'application, 404 de Google (absence de `run.invoker` ou chemin géré par le frontal comme `/healthz`) ou 404 de l'entrée (ingress) (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **200 mais l'application est cassée :** `/api/healthcheck` renvoie 200 alors que le planificateur a cessé de produire des résultats — vérifiez l'heure du dernier résultat sur le tableau de bord et la tâche `minScale` du service (tâche 2).
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. La présence de `password authentication failed` après un apply ayant modifié `database_password_length` indique que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. Speedtest Tracker enregistre la connexion échouée en tant qu'erreur Laravel `SQLSTATE`.
- **Échec du job d'initialisation :** répertoriez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Un job personnalisé portant le nom d'un job intégré remplace ce dernier (lab 13). L'échec de `secure-admin` stoppe le déploiement ; son journal en indique la raison.
- **L'application a perdu son URL Redis :** le paramétrage de `redis_auth` supprime `REDIS_URL` (lab 21).
- **Échec du test de disponibilité sur un service sain :** il sonde `/healthz` via le frontal ; utilisez `/api/healthcheck` (lab 14). Aucun test de disponibilité : le service passe à zéro instance.
- **Données manquantes après un redémarrage :** vérifiez où l'application écrit avec un test d'écriture-redémarrage-lecture (lab 11) — un point de montage sur le mauvais chemin a l'air correct mais reste vide.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour être effectives après l'apply (lab 10).
- **Échec du plan sur IAP, la barrière de protection (fence) ou une combinaison de fonctionnalités :** lisez le message — ces contrôles s'exécutent avant toute modification (labs 2, 5, 10).
- **Échec du build ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour trouver le journal du build défectueux sous Cloud Build → Historique (History).
- **403 / erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Lorsqu'une barrière de protection (fence) est active, toute identité extérieure à `fence_administrators` est rejetée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de processeur Cloud Run régional est saturé par les services toujours actifs (always-on) ; réduisez la voilure des autres services avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du guide de configuration pour connaître les spécificités de chaque paramètre.

---

## Tâche 6 — Nettoyer (Tear down) [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments** (déploiements), ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple suite à des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD « oublie » le déploiement). Cela supprime tout ce que le module a créé : le service Cloud Run, la base de données et l'utilisateur de l'application, les secrets Secret Manager, les buckets GCS, les jobs Cloud Run et les images Artifact Registry. Les ressources gérées par **Services_GCP** (le VPC, Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs fonctionnels peuvent laisser des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 9 | Les fichiers locaux `01-create.sql` / `02-insert.sql` (les copies dans le bucket partent avec le bucket) | supprimer localement |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans conséquence |
| Lab 10 | L'enregistrement DNS A pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 8 | L'attestateur Binary Authorization / clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | gérée par l'organisation ; non supprimée |

Si la suppression échoue avec l'erreur `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — patientez 20 à 30 minutes et relancez **Delete**.

---

### Notes spécifiques à Speedtest Tracker pour les tâches 3 à 6 {#speedtest-tracker-specific-notes-for-tasks-36}

- **« Sain mais sans nouveaux résultats » est l'échec à surveiller.** `/api/healthcheck` et le statut
  de la révision restent au vert alors que le planificateur ne s'exécute pas. Vérifiez l'heure du résultat le plus récent sur le tableau de bord, puis le dimensionnement du service : `minScale` doit être à `1` (tâche 2, étape 3). Une modification de `--min-instances=0` effectuée en dehors de RAD, ou un **Update** avec `min_instance_count = 0`, interrompt les tests programmés.
- **N'utilisez jamais `gcloud run services update --scaling=0`** pour faire des économies sur ce service : cela fige
  le service à zéro instance de manière permanente alors qu'il continue de signaler `Ready`. Utilisez plutôt l'**Update** du déploiement avec les entrées d'instances.
- **Mise à niveau.** Définissez `application_version` sur un tag LinuxServer exact (lab 3). L'image est
  récupérée depuis Docker Hub et exécute ses migrations lors du premier démarrage de la nouvelle révision. Effectuez d'abord une sauvegarde (lab 7) : une migration ne peut pas être annulée par un retour arrière (rollback) de la révision.
- **Erreurs de base de données au démarrage.** Lisez la dernière exécution de `$SERVICE-db-init` ; le script se termine en
  se connectant en tant qu'utilisateur de l'application, une inéquation de mot de passe fait donc échouer le job plutôt que l'application. Relancez-le
  avec `gcloud run jobs execute "$SERVICE-db-init" --project="$PROJECT" --region="$REGION" --wait`.
- **Absence de sortie de conteneur avant « Application exec likely failed »** indiquerait que l'init s6-overlay de LinuxServer ne démarre pas. Il s'agit d'un problème de bac à sable de génération 1 ; le module s'exécute en génération 2, où la base a démarré. Vérifiez d'abord `execution_environment`.
- **Le teardown** supprime la base de données et tous les résultats avec elle. Exportez d'abord (lab 7) si vous souhaitez conserver
  l'historique.

---


## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'UI. Ne pas modifier sauf en cas de personnalisation du module. (par ex., « Speedtest Tracker : Déployez une surveillance automatisée des tests de vitesse Internet et de l'historique sur Google Cloud avec Cloud SQL géré (MySQL 8.0), un réseau sécurisé et une planification cron permanente. ») |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant vers la documentation externe de ce module. Affichée dans l'UI de la plateforme comme référence d'aide. Métadonnées uniquement. (par ex., 'https://docs.radmodules.dev/docs/modules/SpeedtestTracker_CloudRun') |
| `module_dependency` | `["Services_GCP"]` | **Non** | Répertorie les autres modules de la plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre de déploiement. Métadonnées uniquement. (par ex., ['Services_GCP']) |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'humain pour l'UI de confirmation de déploiement) pour décider quels indicateurs create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms de variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis gratuite de Compute Engine (create_network_filesystem) est ce que reçoit chaque déploiement automatisé ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, jamais quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Répertorie les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. (par ex., ["Cloud Run", "Cloud SQL (MySQL 8.0)", "Secret Manager"]) |
| `credit_cost` | `75` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. (par ex., 100) |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si vrai, les utilisateurs doivent disposer de suffisamment de crédits pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur vrai pour qu'il soit répertorié publiquement dans le catalogue ; faux le réserve aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. Lorsque vrai, le déploiement échoue au stade de la planification avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir un support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. Remplacez cette valeur par un compte de service propre au projet pour les déploiements en production. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | Adresse e-mail du compte de service à emprunter lors des appels aux API GCP depuis des scripts shell (scripts de découverte, mise en miroir des images, configuration NFS, etc.). Requis pour les déploiements inter-projets où l'exécuteur Terraform ne dispose pas de permissions directes sur le projet. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (par ex., 'deployer@my-project.iam.gserviceaccount.com') |
| `backup_uri` | `""` | **Non** | Non utilisé : l'importation lit backup_file, un nom de fichier brut dans le compartiment (bucket) de sauvegardes. Modifier ceci ne change rien ; il est conservé afin que les configurations existantes puissent toujours être analysées. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour la politique Binary Authorization. Utilisez 'ALWAYS_ALLOW' (par défaut) pour la configuration initiale, 'REQUIRE_ATTESTATION' pour imposer des images signées, ou 'ALWAYS_DENY' pour un verrouillage strict. Utilisé uniquement lorsque enable_binary_authorization est vrai et que Services_GCP n'a pas préconfiguré la politique. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver après chaque déploiement. Les révisions plus anciennes dépassant cette limite sont automatiquement supprimées. Les révisions servant activement du trafic ne sont jamais supprimées. Définissez sur 0 pour désactiver le nettoyage. (par ex., 7) Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**adresse IP privée** de l'instance, et non du chemin de socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR au sein du pod, ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des additional_services (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole autre que HTTP/boucle locale (loopback) que le service à service de Cloud Run ne peut pas acheminer, par ex. un MongoDB auquel l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (entrée) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) à nfs_mount_path, par ex. pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Oui | Services Cloud Run séparés nommés `$SERVICE-<name>`. Leur URL est injectée dans le conteneur principal sous forme de `<NAME>_URL` (ou `output_env_var_name`). L'entrée par défaut est réservée à l'interne. |
| `application_database_name` | `"crappdb"` | Oui | **Inerte.** La base de données est toujours nommée d'après `$SERVICE` (tirets → traits de soulignement). |
| `application_database_user` | `"crappuser"` | Oui | **Inerte.** L'utilisateur est toujours nommé d'après `$SERVICE`. |
| `application_description` | voir `variables.tf` | Oui | Description enregistrée sur le service Cloud Run. |
| `application_display_name` | `"App_CloudRun Application"` | Oui | Nom lisible par l'humain pour l'UI de la plateforme et les tableaux de bord. |
| `container_build_config` | voir `variables.tf` | Oui | Chemin/contenu du Dockerfile, contexte, `build_args`, dépôt cible, `base_image` pour le build personnalisé. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire pour exposer le secret du mot de passe de la base de données en plus du DB_PASSWORD standard. Défini par les modules enveloppes (wrappers) pour les applications qui attendent un nom non standard. Laissez vide pour n'injecter que DB_PASSWORD. (par ex., 'DB_PASSWORD') |
| `enable_mysql_plugins` | `false` | Oui | Identique à ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module enveloppe les fournit. |
| `health_check_config` | voir `variables.tf` | Oui | Sonde de vivacité ; redémarre le conteneur après `failure_threshold` (3) échecs toutes les `period_seconds` (30). |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant d'abandonner. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai global du build. Définissez-le au moins sur les multiples du propre délai d'attente de la tâche (task timeout) du job (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Oui | ID de secrets Secret Manager pour lesquels le SA de charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les hooks post-installation réécrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_mysql_plugins = true et un database_type de type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de la robustesse des mots de passe). Vérifiez la disponibilité du plugin pour votre version spécifique de MySQL dans Cloud SQL avant de l'activer. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) lors d'un appel depuis un module enveloppe, et non directement de cette variable. Définir cette variable lors du déploiement d'App_CloudRun en mode autonome n'a aucun effet sur le déploiement. |
| `network_name` | `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom de volume utilisé sur la révision. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type de type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche de texte par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) lors d'un appel depuis un module enveloppe, et non directement de cette variable. Définir cette variable lors du déploiement d'App_CloudRun en mode autonome n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR du sous-réseau principal du VPC **intégré** (en mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **Non** | Cible une instance spécifique au lieu de la découvrir. |
| `startup_probe_config` | voir `variables.tf` | Oui | Porte d'accès (gate) avant qu'une instance ne recoive du trafic. Champs : `type` (HTTP/TCP), `path`, `initial_delay_seconds` (10), `timeout_seconds` (5), `period_seconds` (10), `failure_threshold` (10). |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajout de destinataires d'alertes et de libellés de coûts, et exécution de Speedtest Tracker sous son propre compte de service afin qu'aucune autre application ne puisse lire ses `APP_KEY` ou son mot de passe de base de données |
| Lab 3 — Identité de l'application | Renommage de l'application, épinglage de `application_version` sur un tag LinuxServer exact, et modification de la fréquence des tests de débit et de la durée de conservation des résultats |
| Lab 4 — Runtime et mise à l'échelle | Dimensionnement du CPU et de la mémoire, explication de la nécessité d'une instance active pour le planificateur, test des garde-fous du planificateur, et répartition du trafic entre révisions |
| Lab 5 — Ingrès, VPC et IAP | Contrôle des accès à l'URL `run.app` et ajout d'une authentification Google devant la page de connexion de Speedtest Tracker |
| Lab 6 — Variables d'environnement et secrets | Injection de variables d'environnement en clair et via Secret Manager, observation du déplacement automatique d'une variable nommée avec des identifiants vers Secret Manager, et ajout de libellés et d'annotations sur le service |
| Lab 7 — Sauvegarde et maintenance | Reprogrammation de la sauvegarde de la base de données, réalisation d'une sauvegarde à la demande, analyse de son contenu et parcours de sa restauration |
| Lab 8 — CI/CD et intégration GitHub | Activation de la signature binaire et lecture de la politique associée ; parcours (ou exécution) du pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Mise en attente de scripts SQL ordonnés dans un bucket et exécution de ceux-ci par le module sur la base de données de l'application |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Protection de Speedtest Tracker par un équilibreur de charge HTTPS mondial, un WAF et un CDN, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage et NFS | Ajout de buckets et d'un point de montage GCS Fuse, et observation de ce que l'activation du partage NFS à l'emplacement `/config` persiste (ou ne persiste pas) |
| Lab 12 — Backend de base de données | Localisation de la base de données et des identifiants de l'application, ajout d'alias de variables d'environnement pour ceux-ci, et exécution de bout en bout d'une rotation automatique des mots de passe |
| Lab 13 — Jobs et tâches planifiées | Chaînage de votre propre job après le job `db-init` du module, et ajout d'un job planifié qui vérifie `/api/healthcheck` |
| Lab 14 — Observabilité et santé | Ajustement des sondes de Speedtest Tracker, création d'un test de disponibilité sur `/api/healthcheck` et d'une politique d'alerte personnalisée |
| Lab 21 — Cache Redis | Examen précis des variables Redis injectées par le module et explication de la raison pour laquelle Speedtest Tracker ne les utilise pas de lui-même |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activation d'une journalisation d'audit détaillée, tentative de mise en place d'un périmètre VPC-SC et vérification de sa création effective |
