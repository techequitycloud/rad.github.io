---
title: "GlitchTip sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez GlitchTip sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/GlitchTip_CloudRun.md @ ce7fdd13 sha256:7352c0664621 -->

# GlitchTip sur Cloud Run — Guide de lab {#glitchtip-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/GlitchTip_CloudRun)**

## Vue d’ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 40 à 50 minutes, dont la majeure partie à attendre le premier déploiement ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble du lab de bout en bout prend environ 7 à 8 heures.

GlitchTip est un backend de suivi des erreurs open source compatible Sentry, construit sur Django : vos applications lui envoient des erreurs à l'aide des SDK Sentry ordinaires. Le module **GlitchTip on Cloud Run** le déploie en tant que service Cloud Run v2 (gen2) à l'écoute sur le port 8080, adossé à Cloud SQL for PostgreSQL 15. C'est une fine surcouche : les éléments spécifiques à GlitchTip proviennent de la configuration d'application GlitchTip partagée — une image personnalisée construite à partir de `glitchtip/glitchtip:<application_version>` dont le point d'entrée compose `DATABASE_URL` au démarrage, définit `VALKEY_URL` sur vide afin que la file d'attente de tâches et le cache de GlitchTip s'exécutent sur PostgreSQL au lieu de Redis, dérive `GLITCHTIP_DOMAIN` à partir de l'URL du service, puis passe le relais au propre `./bin/start.sh` de l'image ; deux jobs d'initialisation, `db-init` (rôle et base de données) et `glitchtip-migrate` (migrations Django et premier superutilisateur) ; et deux secrets générés, le `SECRET_KEY` Django et le mot de passe du superutilisateur. Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_CloudRun.

`SERVER_ROLE = all_in_one` exécute le serveur web, le worker de tâches et le planificateur de tâches **dans le même conteneur**, de sorte que le travail d'arrière-plan (traitement des événements ingérés, nettoyage planifié, notifications) ne s'effectue que lorsqu'une instance est active et dispose de CPU. C'est pourquoi ce module utilise par défaut une instance toujours active (always-on) avec un CPU toujours alloué. GlitchTip conserve son état dans PostgreSQL ; le socle monte également un partage NFS et crée deux buckets, mais aucun élément du module ne pointe GlitchTip vers eux (Lab 11).

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités de suivi des erreurs de GlitchTip. C'est plusieurs labs en un : tout le monde déploie et vérifie un socle, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (Tâches 1 et 2).** Déployez un socle avec les valeurs par défaut et vérifiez-le, y compris la première connexion en tant que superutilisateur initialisé. Tout le monde réalise cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer GlitchTip avec les valeurs par défaut, se connecter en tant que superutilisateur initialisé et retrouver chaque ressource créée | 30–40 min | Socle (une instance toujours active) | Aucun |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter GlitchTip sous son propre compte de service au lieu de celui partagé par le locataire | 20–25 min | Non | Isolation uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage/la description de l'application, incrémenter `application_version` et tracer la nouvelle image et révision produites | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le CPU et la mémoire, maintenir le worker de tâches intégré de GlitchTip en cours d'exécution et répartir le trafic entre les révisions | 30–40 min | Oui (le socle est déjà toujours actif) | Aucun |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et placer la connexion Google devant GlitchTip, et comprendre pourquoi cela bloque également les SDK Sentry | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et gérées par Secret Manager, surcharger l'un des paramètres propres de GlitchTip et observer le déplacement automatique des valeurs nommées d'après des identifiants vers Secret Manager | 20 min | Négligeable | Aucun |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et identifier le fichier réellement lu lors d'une restauration | 20–30 min | Faible | Un dump de votre choix à restaurer (facultatif) |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un bucket et faire exécuter ceux-ci par le module sur la base de données GlitchTip | 20–30 min | Non | Importer deux fichiers `.sql` (illustré) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS global, un WAF et un CDN devant GlitchTip, sur un domaine nip.io ou personnalisé, et maintenir son URL publique à jour | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : un DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter des buckets et un point de montage GCS Fuse, prouver qu'un fichier écrit à cet endroit survit à une nouvelle révision, et constater que GlitchTip lui-même ne pointe vers aucun de ses stockages | 25 min | Petit | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Identifier la base de données et les identifiants de GlitchTip, découvrir quels paramètres les nomment réellement et exécuter une rotation automatique des mots de passe de bout en bout | 30–40 min | Faible | Aucun |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter votre propre job d'initialisation enchaîné sans perdre `db-init` ni `glitchtip-migrate`, ainsi qu'un job planifié qui vérifie les réponses de GlitchTip | 25 min | Petit | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lire les sondes en direct de GlitchTip, créer un test de disponibilité sur `/_health/` et ajouter une règle d'alerte personnalisée | 20 min | Petit | Aucun |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Découvrir ce que le socle injecte lorsque Redis est activé, et pourquoi GlitchTip conserve de toute façon sa file d'attente sur PostgreSQL | 15 min | Non | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer GlitchTip depuis la plateforme RAD, se connecter en tant que superutilisateur initialisé et localiser chaque ressource provisionnée.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployés.
- Reconnaître les paramètres affichés par ce module mais non utilisés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes
  de service partagés dont dépend ce module). Vous n’avez pas besoin de le déployer
  vous-même au préalable — la plateforme détecte automatiquement s’il existe déjà
  dans le projet cible et, sinon, le provisionne avant ce module (voir la tâche
  1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Le rôle IAM **Project Owner** (ou équivalent) sur le projet.
- **Vous utilisez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de données (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Toutes les autres données — y compris tout ce qui concerne les labs de fonctionnalités — sont modifiées ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- Un **accès à la plateforme RAD** avec l’autorisation de déployer des modules dans le projet.

Définissez une fois ces variables shell ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La tâche 1 ajoute `SERVICE`, `SERVICE_URL` et `DB_SECRET`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les données indiquées par le lab et validez. La mise à jour exécute le même pipeline de plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan (plan-time) est attendu et instructif.** Plusieurs labs vous demandent de soumettre volontairement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis faites un **Revert** avant de commencer le lab suivant — sauf si un lab indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent, sauf si vous donnez à une entrée le même nom.
- **Vérification par relecture de l'objet déployé.** Un apply réussi prouve uniquement que Terraform s'est terminé. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste le point de terminaison. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'appliquaient proprement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **GlitchTip (Cloud Run)** dans la liste **Platform Modules**, et sélectionnez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous possédez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme compile l'image GlitchTip dans Cloud Build (`FROM glitchtip/glitchtip:7.0.3` plus
   le point d'entrée cloud), crée le mot de passe de la base de données et les deux secrets GlitchTip, exécute
   `db-init` (ce qui crée le rôle et la base de données) puis `glitchtip-migrate` (ce qui applique
   les migrations Django de GlitchTip et crée le premier superutilisateur), et démarre le service.
   Les premiers déploiements prennent environ **20 à 35 minutes** (Cloud SQL et la compilation de l'image monopolisent l'essentiel du temps ; ces deux étapes
   sont ignorées lorsque `Services_GCP` fournit déjà la base de données et que l'image est mise en cache).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~glitchtip" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

La configuration de référence par défaut : 2 vCPU / 4 Gio, **une instance toujours chaude** (`min_instance_count =
1`) avec **un processeur toujours alloué** (`cpu_always_allocated = true`), de sorte que la référence facture une
instance 24h/24 ; jamais plus d'une instance (`max_instance_count = 1`) ; sondes de démarrage et de vivacité HTTP sur `/` ; socket
Cloud SQL monté sur `/cloudsql` (GlitchTip ne l'utilise pas — voir la tâche 2) ; partage NFS
monté sur `/opt/glitchtip/storage` (`enable_nfs = true`) ; Redis désactivé ; et trois buckets :
`gcs-$SERVICE-data` (la liste `storage_buckets` par défaut du wrapper), `gcs-$SERVICE-storage` (provenant
de la configuration de GlitchTip) et le bucket `gcs-$SERVICE-backups` du socle.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées (par exemple, 'my-project-123'). |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que GlitchTip est opérationnel :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/_health/"   # expect 200
   ```

   La documentation de configuration de GlitchTip indique que `/_health/` est un point de terminaison sans authentification qui répond
   200 ; l'enregistrement du pendant GKE ci-dessus indique que le service répond 200. Les propres sondes
   de démarrage et de vivacité du module appellent `/`, et non ce chemin (Lab 14).

2. Découvrez comment GlitchTip a été câblé et où il se connecte à sa base de données :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'] in ('SERVER_ROLE','ENABLE_OPEN_USER_REGISTRATION','GLITCHTIP_MAX_EVENT_LIFE_DAYS','CLOUDRUN_SERVICE_URL','DB_HOST','DB_IP','DB_NAME','DB_USER','SECRET_KEY')})"
   gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$SERVICE\" AND textPayload:\"cloud-entrypoint\"" \
     --project="$PROJECT" --limit=10 --format="value(textPayload)"
   ```

   Attendu : `SERVER_ROLE = all_in_one` ; `ENABLE_OPEN_USER_REGISTRATION = false` ;
   `GLITCHTIP_MAX_EVENT_LIFE_DAYS = 90` ;
   `CLOUDRUN_SERVICE_URL = https://<service>-<project-number>.<region>.run.app` ; `DB_HOST` est le répertoire de sockets
   Cloud SQL `/cloudsql/<project>:<region>:<instance>` et `DB_IP` l'adresse IP privée de l'instance ;
   `DB_NAME` et `DB_USER` sont les noms préfixés par le tenant créés par le socle (et non
   `glitchtip`) ; `SECRET_KEY` est une référence de secret. `DATABASE_URL` et `GLITCHTIP_DOMAIN` ne se trouvent pas
   dans la révision : le point d'entrée les définit au démarrage, et ses lignes de journal l'indiquent —
   `DATABASE_URL: private-IP TCP with sslmode=require (<DB_IP>:5432)` et
   `GLITCHTIP_DOMAIN=<the CLOUDRUN_SERVICE_URL value>`. Le pilote de base de données de GlitchTip ne peut pas utiliser de
   socket Cloud SQL, de sorte que le point d'entrée ignore `DB_HOST` et se connecte à `DB_IP` via TLS.

3. Recherchez le superutilisateur initialisé et son mot de passe. L'adresse e-mail est définie par la
   configuration de GlitchTip et ne figure pas sur le formulaire ; lisez-la à partir du job de migration :

   ```bash
   gcloud run jobs describe "$SERVICE-glitchtip-migrate" --project="$PROJECT" --region="$REGION" \
     --format=export | grep -A1 "name: SUPERUSER_EMAIL"
   PW_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~glitchtip-superuser-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$PW_SECRET" --project="$PROJECT"
   ```

4. Ouvrez l'adresse `CLOUDRUN_SERVICE_URL` de l'étape 2 dans un navigateur (GlitchTip génère ses liens
   et ses DSN de projet à partir de celle-ci ; elle accède au même service que `$SERVICE_URL`) et connectez-vous avec cet
   e-mail et ce mot de passe. Créez une organisation et un projet, puis copiez le DSN du projet dans le
   SDK Sentry d'une application. L'inscription en libre-service est désactivée (`ENABLE_OPEN_USER_REGISTRATION =
   false`), de sorte que les autres personnes rejoignent l'organisation sur invitation.

   **Conservez l'e-mail initialisé sur ce compte.** `glitchtip-migrate` s'exécute à chaque **Update** et
   crée un superutilisateur pour cet e-mail lorsqu'aucun n'existe, avec le mot de passe provenant de Secret
   Manager. Si vous modifiez l'e-mail du compte dans GlitchTip, la mise à jour suivante créera discrètement un
   deuxième superutilisateur sous l'adresse d'origine.

5. Découvrez ce que la ligne de base a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~glitchtip" --format="value(name)"
   # the DB password plus …-glitchtip-secret-key and …-glitchtip-superuser-password
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   ```

   **Ne faites pas pivoter le secret `SECRET_KEY` à la légère.** Django signe les sessions et les jetons avec celui-ci ;
   le remplacer déconnectera tout le monde.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter
> GlitchTip en tant que compte de service dédié soumis au moindre privilège au sein d'un projet partagé.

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
resource_labels              = { environment = "lab", team = "observability" } # lowercase keys/values
dedicated_service_account_id = "glitchtip-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles liaisons IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois politiques d'alerte, à des modifications de libellés sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: glitchtip-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~glitchtip-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# GlitchTip still starts under the new identity (secrets, DB and NFS all reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/_health/"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application dans le tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour voir l'attribution par secret :
  `gcloud secrets get-iam-policy "$DB_SECRET" --project="$PROJECT"`.
- **Barrière (parcours de lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` a posteriori réaffecte tous les jobs ainsi que le service ; effectuez
  cette opération au cours d'une période calme. Le vider ramène GlitchTip sur le compte partagé. Le
  job `glitchtip-migrate` s'exécute avec le même compte, il est donc également réaffecté.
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

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et la version de GlitchTip, et suivre un changement de version jusqu'à une nouvelle image, l'exécution d'une migration et une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · déplacer `application_version` et observer une nouvelle compilation, une exécution `glitchtip-migrate` et une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Durée :** 15 à 20 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"glitchtip"` | **No** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run et les secrets Secret Manager. (par exemple, 'glitchtip') |
| `display_name` | `"GlitchTip Error Tracking"` | Yes | Nom lisible par l'humain pour l'application. Affiché dans l'interface utilisateur de la plateforme. (par exemple, 'GlitchTip Error Tracking') |
| `description` | voir `variables.tf` | Yes | Brève description de l'objectif de l'application. (par exemple, 'GlitchTip open-source error tracking on Cloud Run') |
| `application_version` | `"7.0.3"` | Yes | Tag de version de GlitchTip. À incrémenter pour déclencher une nouvelle compilation d'image et une révision. (par exemple, '6.4.1') |

**Ce que chaque paramètre fait réellement dans ce module.**

- `application_version` est le tag `glitchtip/glitchtip` à partir duquel l'image est compilée (l'argument de
  compilation `APP_VERSION` du Dockerfile de GlitchTip) et constitue également la variable `APP_VERSION` sur
  la révision. La valeur par défaut est fixée à `7.0.3`.
- `display_name` atteint le socle via la configuration de GlitchTip et nomme le
  tableau de bord de surveillance du service ; `description` est enregistré sur le service Cloud Run. Rien de tout cela
  ne modifie ce que GlitchTip affiche à ses utilisateurs.
- `application_name` fait partie de chaque nom de ressource — consultez la section *Attention*.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
display_name        = "GlitchTip (lab)"                      # free text, safe to change any time
description         = "GlitchTip lab walkthrough"
application_version = "<a newer GlitchTip release tag>"      # was 7.0.3 — forces a new build + revision
```

#### Étape 2 — Appliquer {#step-2--apply-1}

Effectuez un **Update** en mode avancé. Le changement de version exécute Cloud Build (environ 5 à 10 minutes) et
crée une nouvelle révision. `glitchtip-migrate` s'exécute à nouveau chaque fois que l'image change, de sorte que
les migrations de la nouvelle version sont appliquées par ce job. Les champs de nom mettent à jour le service sur
place. Rien n'est détruit.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Image tag and APP_VERSION follow application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect the new tag (or its @sha256 digest)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 APP_VERSION   # expect the new tag

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The build that produced it, and the migration run that followed
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
gcloud logging read "resource.labels.job_name=\"$SERVICE-glitchtip-migrate\"" --project="$PROJECT" \
  --limit=20 --format="value(textPayload)" | grep -E "Running database migrations|Migration complete|Applying"
```

Attendez-vous à une nouvelle référence d'image, à une nouvelle révision à 100 %, à une exécution de migration se terminant par
`Migration complete.` et à ce que `/_health/` réponde toujours 200. Vos organisations, projets et
événements stockés sont toujours présents : ils résident dans Cloud SQL, et non dans la révision.

#### Pour aller plus loin {#explore-further-1}

- Réappliquez (*re-apply*) avec la *même* version : aucune nouvelle compilation ni révision n'est créée — une recompilation nécessite un
  changement de version. `glitchtip-migrate` s'exécute toujours et indique qu'il n'y a rien à migrer.
- Lisez le **digest** de l'image de la révision plutôt que de vous fier au tag
  (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`). `latest` n'a pas
  été testé sur ce module ; conservez un tag épinglé.

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ni `tenant_id`) après le premier déploiement**, même si le formulaire n'affiche aucun avertissement. Toutes deux sont intégrées dans le nom de chaque ressource ; une modification crée un service, une base de données, des buckets et des secrets entièrement nouveaux — incluant un nouveau `SECRET_KEY` et un mot de passe superuser — et isole ou détruit les anciens.
- **Les migrations Django ne fonctionnent pas en sens inverse.** Remplacer `application_version` par un tag plus ancien après qu'un tag plus récent a migré la base de données n'est pas pris en charge ; effectuez une sauvegarde (Lab 7) avant tout changement de version.
- `application_name` plus `tenant_id` doivent respecter le budget de nommage de 63 caractères — une vérification au moment du plan rejette les noms trop longs.

#### Rétablir {#revert-1}

```hcl
display_name = "GlitchTip Error Tracking"
description  = "GlitchTip - Open-source Sentry-compatible error tracking platform"
```

Laissez `application_version` sur la nouvelle valeur : revenir en arrière exécuterait un GlitchTip plus ancien sur une base de données que le plus récent a déjà migrée. Pour revenir à l'ancienne version, restaurez une sauvegarde effectuée avant la modification (Lab 7).

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner correctement GlitchTip, maintenir son worker intégré en cours d'exécution et déployer
> en toute sécurité avec la répartition du trafic.

**Vous allez :** augmenter la mémoire et le plafond d'instances · relire les paramètres always-on déjà présents dans le socle · taguer et répartir le trafic entre les révisions · voir quels champs d'exécution sont actifs.
**Durée :** 30–40 min · **Coût :** le socle facture déjà une instance 2 vCPU 24h/24
(`min_instance_count = 1` avec un CPU toujours alloué) ; de la mémoire supplémentaire et une deuxième instance s'ajoutent à
cela · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `"custom"` | **No** | Détermine la source de l'image de conteneur. Utilisez 'prebuilt' pour déployer directement une image existante, ou 'custom' pour compiler une image modifiée à partir du code source à l'aide de Cloud Build. |
| `container_image` | `""` | Oui | URI complète de l'image de conteneur à déployer. Laissez vide pour utiliser l'image GlitchTip par défaut. |
| `cpu_limit` | `"2000m"` | Yes | Limite de processeur allouée à chaque instance de conteneur. (par ex., '2000m') |
| `memory_limit` | `"4Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. GlitchTip nécessite au moins 2Gi pour un fonctionnement fiable. (par ex., '4Gi') |
| `cpu_always_allocated` | `true` | Oui | Lorsque défini sur true, le CPU est alloué à tout moment (cpu_idle=false, facturation par instance). Défini par défaut à TRUE pour GlitchTip : le conteneur exécute SERVER_ROLE=all_in_one (web + worker de tâches + beat), et le worker/beat doit continuer à traiter les événements d'erreur ingérés, le nettoyage planifié et les notifications entre les requêtes. La facturation basée sur les requêtes briderait le worker à ~0 CPU en cas d'inactivité. Laissez à true avec min_instance_count>=1. |
| `container_resources` | `null` | Yes | Limites de ressources processeur et mémoire allouées à chaque instance de conteneur. cpu_limit est spécifié en millicores (par ex., '2000m'). memory_limit est spécifié en Mo ou Go (par ex., '4Gi'). Lorsqu'il est défini, remplace cpu_limit et memory_limit. |
| `min_instance_count` | `1` | Oui | Nombre minimal d'instances de conteneur Cloud Run à maintenir en cours d'exécution. GlitchTip utilise 1 par défaut afin que le worker/beat de tâches intégré (SERVER_ROLE=all_in_one) continue de fonctionner entre les requêtes ; l'échelle à zéro (0) arrêterait le traitement des événements en arrière-plan. |
| `max_instance_count` | `1` | Oui | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Sert de plafond de coût. Doit être >= min_instance_count. Par défaut 1 : chaque conteneur exécute le planificateur de tâches de GlitchTip (beat), donc avec plus d'un conteneur, chaque tâche périodique s'exécute une fois par conteneur. Ne l'augmentez que si vous l'acceptez. (par ex., 1) |
| `container_port` | `8080` | Oui | Port TCP sur lequel GlitchTip écoute à l'intérieur du conteneur. Par défaut à 3000 (railsserver). |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez « gen2 » (recommandé). |
| `timeout_seconds` | `300` | Yes | Durée maximale d'une requête en secondes avant que Cloud Run ne renvoie une erreur 504. (par ex., 300) |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un proxy d'authentification Cloud SQL en sidecar pour des connexions sécurisées via socket Unix à PostgreSQL. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run. |
| `service_labels` | `{}` | Oui | Étiquettes personnalisées appliquées à la ressource de service Cloud Run. |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image de conteneur dans Artifact Registry avant le déploiement. Toujours vrai pour GlitchTip (image Docker Hub). |
| `traffic_split` | `[]` | Yes | Allocation du trafic entre les réplicas Cloud Run pour les déploiements canaris. |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le service Cloud Run. (par ex., 'http1' ou 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers pour le socket Unix Cloud SQL Auth Proxy. (par ex., '/cloudsql') |

**Remarques spécifiques au module.**

- `cpu_always_allocated = true` et `min_instance_count = 1` sont les valeurs par défaut du module pour
  une bonne raison : `SERVER_ROLE = all_in_one` exécute le worker de tâches et le beat à l'intérieur du
  conteneur de service, de sorte qu'ils ne s'exécutent que tant qu'une instance existe et n'obtiennent du CPU entre les requêtes que lorsque
  le CPU est toujours alloué. Conservez les deux.
- `container_resources`, lorsqu'il est défini, remplace `cpu_limit` et `memory_limit` (le wrapper le fusionne
  par-dessus les valeurs de la configuration GlitchTip). Laissez-le à `null` et utilisez les deux champs simples.
- `container_image_source = "prebuilt"` déployerait une image sans le point d'entrée de ce module,
  qui est ce qui construit `DATABASE_URL` et maintient la file d'attente hors de Redis — conservez `custom`.
  De même, `container_image` n'a de sens que pour une image construite à partir du même Dockerfile.
- `container_port` doit rester `8080`. Sa description indique que GlitchTip utilise 3000 par défaut (un
  reste d'un autre module) ; la configuration GlitchTip et l'image servent sur le port 8080.
- `enable_cloudsql_volume` monte le socket Cloud SQL, que GlitchTip ignore (Tâche 2). L'enregistrement
  de test confirme que `true` fonctionne ; `false` n'a pas été testé sur ce module.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
memory_limit        = "6Gi"     # 2 vCPU allows up to 8 GiB; headroom for event bursts
max_instance_count  = 2         # opt-in, up from the default of 1 (see "Watch out for")
timeout_seconds     = 600
service_labels      = { tier = "observability" }
service_annotations = { "lab/owner" = "<your-email>" }
# cpu_limit = "2000m", cpu_always_allocated = true, min_instance_count = 1 stay at their defaults
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et à **une nouvelle révision**. Comptez environ 3 à 5 minutes, plus
le démarrage de GlitchTip.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 6Gi`, `minScale: '1'`, `maxScale: '2'`,
`cpu-throttling: 'false'` (toujours alloué), `timeoutSeconds: 600`, ainsi que votre label et
votre annotation. Confirmez ensuite qu'une instance reste chaude : attendez 20 minutes sans trafic et chronométrez une
requête — elle doit répondre rapidement au lieu de subir un démarrage à froid (cold start).

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/_health/"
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
- **CPU basé sur les requêtes avec une instance chaude.** Définissez `cpu_always_allocated = false` mais conservez
  `min_instance_count = 1` : l'instance reste active, mais le CPU est bridé entre les requêtes, de sorte que
  le worker et le beat intégrés n'en obtiennent presque aucun. L'impact de ce ralentissement sur le travail en arrière-plan de GlitchTip
  n'a **pas été mesuré** sur ce module ; si vous essayez, comparez la rapidité avec laquelle un événement de test
  envoyé depuis un SDK Sentry apparaît dans le projet, avec et sans la modification.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- `memory_limit` en deçà de 2 GiB : la description de la variable indique elle-même que GlitchTip requiert au moins 2 GiB. Conservez `4Gi` ou une valeur supérieure.
- `min_instance_count = 0` arrête le traitement en arrière-plan de GlitchTip chaque fois que le service est inactif,
  car le worker réside dans le conteneur de service. Cela supprime également le test de disponibilité du Lab 14.
- **Chaque instance exécute son propre worker et son propre beat.** Si `max_instance_count` est supérieur à 1, chaque instance supplémentaire
  démarre un autre planificateur de tâches, de sorte que chaque tâche périodique s'exécute une fois par instance. C'est
  pourquoi la valeur par défaut est 1. Ce lab l'augmente intentionnellement ; le retour arrière la rétablit.
- `container_port` doit rester 8080.
- `execution_environment = "gen1"` est refusé au moment du plan lorsque NFS est activé.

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

Le retour arrière crée une révision de plus. L'instance "always-on" (toujours active) est conservée : c'est la base de référence.

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent atteindre l'URL `run.app` de GlitchTip et exiger une
> connexion Google avant que quiconque n'affiche la page de connexion de GlitchTip.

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

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite `ingress_settings = "all"` à nouveau et confirmez que `/_health/` renvoie 200.

L'ingress interne refuse également les événements d'erreur : un SDK Sentry exécuté en dehors de votre VPC envoie les données vers la même URL, de sorte que ses événements sont rejetés tant que l'ingress est `internal`.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : un appel non authentifié à `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion de GlitchTip.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme demandeur (invoker) et aucun `allUsers`.
- **Filets de sécurité, sans marque :** configurez `enable_iap = true` sans aucun utilisateur, ou dans un projet dépourvu
  d'écran de consentement. Le plan échoue avant que quoi que ce soit ne soit modifié. C'est délibéré : l'activation d'IAP
  supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait GlitchTip accessible à
  personne.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de GlitchTip (e-mails, webhooks d'alerte)
  via Cloud NAT. Vérifiez que le service répond toujours avec un code 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois codes 404 se ressemblent mais ont des significations différentes : `404 Page not found` = ingress interne ;
  la page `Error 404 (Not Found)!!1` de Google = autorisation de l'invoker manquante ; page 404 propre à GlitchTip
  = chemin incorrect.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le `enable_cdn` du Lab 10.
- L'IAP ajoute une étape de connexion en amont de GlitchTip ; GlitchTip continue d'exiger sa propre authentification derrière lui.
- **L'IAP bloque également l'ingestion des erreurs.** Les SDK Sentry envoient des événements au même hôte et ne peuvent pas passer par une connexion Google. Par conséquent, avec l'IAP activé, seuls les clients disposant d'une identité IAP peuvent signaler des erreurs. L'IAP convient à une instance GlitchTip qui ne reçoit des événements que depuis l'intérieur du périmètre IAP de votre organisation.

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

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre des configurations et des identifiants à GlitchTip en toute sécurité, surcharger l'un
> des paramètres propres à GlitchTip et observer que le module évite d'afficher les valeurs sensibles en clair.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret Secret Manager existant · observer la conversion automatique d'une variable au nom d'identifiant en secret.
**Temps :** 20 min · **Coût :** négligeable (un ou deux secrets) · **Prérequis :** aucun.

**Comment vos valeurs se combinent avec celles du module.** La configuration de GlitchTip définit
`SERVER_ROLE`, `DEBUG`, `ENABLE_OPEN_USER_REGISTRATION`, `ENABLE_USER_REGISTRATION` et
`GLITCHTIP_MAX_EVENT_LIFE_DAYS`, puis fusionne vos `environment_variables` par-dessus, de sorte qu'une clé que
vous définissez l'emporte. C'est la seule façon de modifier ces paramètres de GlitchTip : les entrées
`enable_open_user_registration`, `max_event_life_days` et `superuser_email` de la configuration GlitchTip ne sont pas
exposées par ce wrapper. `explicit_secret_values` écrit les valeurs brutes que vous lui fournissez dans Secret
Manager lors du déploiement ; ce lab ne l'utilise pas.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en clair injectées dans la révision Cloud Run. À utiliser pour les configurations GlitchTip non sensibles (par ex. &#123; ZAMMAD_RAILSSERVER_HOST = "0.0.0.0" &#125;). |
| `secret_environment_variables` | `{}` | Yes | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `explicit_secret_values` | `{}` | Yes | Valeurs sensibles brutes écrites directement dans Secret Manager lors du déploiement. À utiliser lorsque la valeur du secret est connue au moment du plan et doit être injectée sans référencer un secret existant. Toutes les valeurs sont traitées comme sensibles. (ex. : &#123; MY_API_KEY = "secret-value" }) |
| `secret_propagation_delay` | `30` | Yes | Secondes à attendre après la création d'un secret avant de continuer. (ex. : 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de rotation des secrets dans Secret Manager. (ex. : '2592000s' pour 30 jours) |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que vous allez référencer (épinglé à votre région, ce qui est requis pour les projets gérés par RAD) :

```bash
printf 'lab-secret-value' | gcloud secrets create glitchtip-lab-marker --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
environment_variables = {
  GLITCHTIP_MAX_EVENT_LIFE_DAYS = "30"                    # overrides the module's 90-day retention
  GLITCHTIP_LAB_MARKER          = "group-6"
  SMTP_PASSWORD                 = "not-a-real-password"   # credential-named: will be moved to Secret Manager
}
secret_environment_variables            = { GLITCHTIP_LAB_SECRET = "glitchtip-lab-marker" }
protect_sensitive_environment_variables = true
secret_propagation_delay                = 60
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Attendez-vous à la création d'un nouveau secret (pour `SMTP_PASSWORD`), à l'attribution de rôles IAM sur les secrets et à une nouvelle révision. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "name: (GLITCHTIP_MAX_EVENT_LIFE_DAYS|GLITCHTIP_LAB_MARKER|GLITCHTIP_LAB_SECRET|SMTP_PASSWORD)" -A4
gcloud secrets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE-env-smtp-password"
```

Résultat attendu : `GLITCHTIP_MAX_EVENT_LIFE_DAYS` vaut `'30'` (votre valeur a remplacé le 90 du module) et
`GLITCHTIP_LAB_MARKER` comporte une ligne `value:` en clair ; `GLITCHTIP_LAB_SECRET` et `SMTP_PASSWORD` possèdent
des blocs `secretKeyRef` (pas de texte en clair) ; un secret nommé `secret-$SERVICE-env-smtp-password-...`
existe. GlitchTip ignore les deux variables `LAB` et `SMTP_PASSWORD` ; elles servent uniquement à illustrer
le mécanisme.

#### Pour aller plus loin {#explore-further-4}

- Définissez `protect_sensitive_environment_variables = false` et relancez apply : `SMTP_PASSWORD` s'affiche
  désormais en texte clair pour toute personne ayant un accès en lecture au service — c'est la raison pour laquelle la valeur par défaut est `true`.
- Référencez un secret qui n'existe pas : le plan affiche un avertissement le mentionnant (il n'échoue pas),
  et la révision échoue ensuite à démarrer car le secret ne peut pas être résolu.
- **E-mails sortants.** Le module ne configure aucun serveur de messagerie pour GlitchTip. Par conséquent, les invitations et les e-mails d'alerte ne peuvent pas être acheminés tant que vous n'avez pas ajouté les paramètres de messagerie propres à GlitchTip (consultez la documentation de GlitchTip) via ces deux maps — tout identifiant stocké dans Secret Manager, et non en tant que variable d'environnement en clair. Non testé sur ce module.
- **Inscription ouverte.** `ENABLE_OPEN_USER_REGISTRATION = "true"` (ainsi que
  `ENABLE_USER_REGISTRATION`) dans `environment_variables` permettrait à quiconque accédant à l'URL
  de créer un compte. Ne faites pas cela sur une URL `run.app` publique.

#### Points de vigilance {#watch-out-for-4}

- Les secrets sont lus au démarrage d'une instance. L'ajout d'une nouvelle version d'un secret référencé n'est pris en compte
  par GlitchTip qu'au moment de la révision suivante ou du redémarrage de l'instance.
- Dans un projet géré par RAD, les secrets doivent être épinglés à la région de déploiement ; un secret avec réplication automatique (globale) est refusé par la politique d'emplacement.

#### Rétablir {#revert-4}

```hcl
environment_variables                   = {}
secret_environment_variables            = {}
protect_sensitive_environment_variables = true
secret_propagation_delay                = 30
```

La rétention revient à 90 jours. Supprimez ensuite le secret que vous avez créé :
`gcloud secrets delete glitchtip-lab-marker --project="$PROJECT" --quiet`.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier les sauvegardes de base de données, en lancer une à la demande et comprendre ce que ce module vous permet de restaurer.

**Ce que vous allez faire :** modifier le planning et la durée de rétention des sauvegardes · exécuter une sauvegarde à la demande et en retrouver le fichier · identifier le fichier réellement lu lors d'une restauration.
**Durée :** 20 à 30 min · **Coût :** faible (stockage bucket) · **Prérequis / configuration externe :** aucun ;
une restauration nécessite votre propre dump PostgreSQL.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron pour la sauvegarde automatisée de la base de données. (ex. : '0 2 * * *') |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde. (ex. : 7) |
| `enable_backup_import` | `false` | **Non** | Déclenche un job d'import de base de données ponctuel lors du déploiement. |
| `backup_source` | `"gcs"` | **Non** | Source pour l'import de la sauvegarde : 'gcs' ou 'gdrive'. |
| `backup_file` | `"backup.sql"` | **Non** | Nom du fichier de sauvegarde à importer. Pour une source GCS, indiquez le nom du fichier dans le bucket de sauvegardes (ex. : 'backup.sql'). Pour une source Google Drive, indiquez l'ID du fichier. Utilisé uniquement lorsque enable_backup_import est défini sur true. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde. (ex. : 'sql', 'gz') |

**Ce qu'une restauration lit.** `backup_file` se trouve sur le formulaire ici et le wrapper le transmet : l'import
du socle lit `gs://gcs-$SERVICE-backups/<backup_file>`, un nom de fichier brut situé à l'intérieur
du bucket de sauvegardes du module. Contrairement à l'application d'exemple du socle, la configuration de GlitchTip n'inclut
aucun `backup.sql`, de sorte qu'aucun fichier n'est préparé pour vous ; activer `enable_backup_import` sans
mettre en ligne de dump sous ce nom produit un job d'import sans aucun fichier à lire.

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Met à jour le job Cloud Scheduler et le paramètre de rétention du job de sauvegarde (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Schedule and retention
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"
```

Attendez-vous au nouveau planning, à une règle de cycle de vie unique qui supprime uniquement `unfinished-backups/` après 2 jours (les 21 jours sont appliqués par le job de sauvegarde : dès sa prochaine exécution, il supprime les archives dans `backups/` plus anciennes que cette durée et conserve les trois plus récentes), ainsi qu'à un nouveau fichier de dump dans le bucket de sauvegardes après l'export.

#### Pour aller plus loin {#explore-further-5}

- Déclencher le chemin planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- **Restauration (lue dans le code, non exécutée sur ce module).** Une sauvegarde ne peut être injectée que dans une base de données **vide** ; sur un site contenant des données, l'import s'arrête et ne modifie rien. Par conséquent, effectuez un deuxième déploiement avec un autre `application_name` et `deploy_application = false`, puis copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom de fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis configurez `enable_backup_import = false`. `glitchtip-migrate` met à niveau le schéma restauré vers la version en cours d'exécution lors du prochain apply.

#### Points de vigilance {#watch-out-for-5}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour.
- Un dump restauré dans un déploiement GlitchTip *différent* conserve l'ancien superutilisateur et les anciens utilisateurs,
  mais les sessions signées avec l'ancien `SECRET_KEY` du déploiement ne sont plus valides ; tout le monde doit se
  reconnecter.
- `backup_file` est un nom de fichier, et non un URI. Un nom incorrect fait échouer le job d'importation, ainsi que l'apply.
- Un import qui échoue avec `password authentication failed` signifie généralement que le mot de passe de la base de données et le secret ont divergé (voir le Lab 12, `database_password_length`) ; réexécutez `$SERVICE-db-create`.

#### Rétablir {#revert-5}

```hcl
enable_backup_import  = false
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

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

Le mode d'évaluation ne figure pas sur le formulaire de ce module : `binauthz_evaluation_mode` est déclaré mais n'est pas
transmis (Annexe), de sorte que la valeur par défaut du socle, `ALWAYS_ALLOW`, s'applique.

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

- **Filet de sécurité.** Soumettre `enable_cicd_trigger` sans `enable_cloud_deploy = true` provoque l'échec de la phase de plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, configurez `enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services d'étape `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; cela se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière (rollbacks) compris.
- Cloud Deploy constitue un **second chemin d'exécution** : chaque étape possède son propre service, sa propre base de données et ses propres jobs. Chaque étape nécessite sa propre exécution de `glitchtip-migrate` et son propre superutilisateur ; ce parcours n'a pas été testé sur ce module.
- Le jeton GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false` et `enable_cloud_deploy = false` si vous les avez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données GlitchTip dans le cadre d'un déploiement.

**Vous allez :** préparer deux scripts interdépendants dans un bucket, les exécuter via le job du module et prouver qu'ils ont été exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** un bucket pour les scripts. Ce lab utilise le bucket par défaut du module `gcs-$SERVICE-data`, qui existe toujours.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL personnalisés. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur root de la base de données. |

#### Étape 1 — Configurer {#step-1--configure-7}

Planifiez deux scripts dont le deuxième dépend du premier, de sorte qu'un mauvais ordre provoque un échec explicite.
Ils utilisent leur propre table et ne touchent pas aux tables de GlitchTip :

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

**Update**. Crée et exécute le job `$SERVICE-custom-sql` (~2 à 3 min) ; l'apply échoue si un script échoue.

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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
- Ne modifiez pas les tables de GlitchTip de cette manière : leurs migrations Django gèrent ce schéma.
- `use_root = true` exécute du SQL arbitraire avec les privilèges globaux de l'instance sur une instance **partagée**.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket et le chemin ; appliquez. Supprimez les fichiers préparés : `gcloud storage rm "gs://gcs-$SERVICE-data/sqlscripts/**"`. La table `lab_order` reste dans la base de données ; supprimez-la depuis Cloud SQL Studio si vous le souhaitez.

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer GlitchTip derrière un équilibreur de charge HTTPS global doté d'un pare-feu
> d'applications Web, d'un CDN optionnel et d'un nom d'hôte avec un certificat géré, tout en maintenant
> l'URL publique initiale de GlitchTip synchronisée.

**Vous allez :** activer Cloud Armor (qui déploie l'équilibreur de charge et commute le trafic entrant) · accéder
à GlitchTip sur un nom d'hôte automatique `nip.io` · vérifier que les sondes d'attaques XSS et d'injection SQL sont bloquées ·
pointer `GLITCHTIP_DOMAIN` vers le nouveau nom d'hôte · activer le CDN.
**Durée :** 30 à 45 min (le provisionnement du certificat prend le plus clair du temps) · **Coût :** oui — une règle de transfert globale,
une IP statique et une politique Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :**
aucun pour `nip.io` ; un domaine personnalisé requiert un DNS que vous contrôlez.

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
enable_cdn          = true                  # static assets cached at the edge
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

# GlitchTip through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/_health/"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/_health/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/_health/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles
comprennent votre plage administrative, les règles préconfigurées SQLi/XSS/LFI/RCE et un blocage basé sur le taux, et les deux URL de sonde renvoient **403**.

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `errors.<your-domain>` pointant vers `LB_IP`, puis définissez
  `application_domains = ["errors.<your-domain>"]`. Surveillez le certificat avec
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 est redirigé vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/_health/" | grep -i location`.
- Vérifiez les accès au CDN sur l'un des assets statiques de GlitchTip (récupérez un chemin depuis le code source de la page) à l'aide de
  `curl -sI "https://$LB_HOST/<static-asset-path>" | grep -i -E "age|cache"` lors de
  requêtes répétées.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- **GlitchTip se croit toujours à l'URL `run.app`.** Le point d'entrée définit
  `GLITCHTIP_DOMAIN` à partir de `CLOUDRUN_SERVICE_URL` sauf si vous le définissez vous-même, et GlitchTip construit
  ses liens et DSN de projets à partir de celle-ci — mais les requêtes entrantes ne passent désormais que par l'équilibreur de charge, cette URL renvoie donc une erreur 404. Définissez
  `environment_variables = { GLITCHTIP_DOMAIN = "https://<lb-host-or-your-domain>" }` (Lab 6) lors
  d'une mise à jour identique ou ultérieure ; le point d'entrée conserve une valeur explicite. **Mettez à jour le DSN de chaque SDK**
  ensuite : un DSN pointant toujours vers l'hôte `run.app` ne peut plus acheminer les événements.
  Non testé sur ce module.
- Le blocage basé sur le taux de la politique compte les requêtes par IP client. Une application intensive envoyant
  des événements d'erreur depuis une seule adresse pourrait être soumise à une limitation de débit (rate limiting) ; surveillez les logs de la politique après avoir basculé vos SDK.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est actif.
- Ne combinez pas le CDN avec IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

Supprimez tout `GLITCHTIP_DOMAIN` que vous avez configuré. Le retour arrière (rollback) supprime l'équilibreur de charge, la politique, le certificat
et l'adresse IP, et rétablit les requêtes entrantes à votre valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous
avez créé.

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** ajouter des buckets et un point de montage GCS Fuse, prouver qu'un fichier écrit dans le montage survit à une nouvelle révision, et constater quel stockage du socle GlitchTip utilise réellement.

**Vous allez :** ajouter un bucket et un point de montage GCS Fuse · écrire un fichier via le bucket · forcer une nouvelle
revision et le relire · vérifier ce que contiennent le partage NFS et les buckets du socle.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK
créent un anneau de clés KMS et des clés ; elles n'ont pas été testées lors du test de référence.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | voir `variables.tf` | **Non** | Liste des buckets GCS à provisionner pour l'application. |
| `enable_nfs` | `true` | **Non** | Provisions a shared network folder (NFS) for GlitchTip attachment storage. |
| `nfs_mount_path` | `"/opt/glitchtip/storage"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté (par ex. '/opt/glitchtip/storage'). |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |
| `gcs_volumes` | `[]` | **Non** | Liste des buckets GCS à monter en tant que volumes du système de fichiers à l'aide de GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés CMEK KMS et active le chiffrement CMEK sur les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK sur le dépôt Artifact Registry. |

**Où GlitchTip stocke ses données.** Dans PostgreSQL : les organisations, les projets, les utilisateurs et les événements d'erreur
eux-mêmes. Le socle monte également le partage NFS sur `/opt/glitchtip/storage` qui héberge
les source maps et fichiers de débogage importés (le module y définit `MEDIA_ROOT`), et crée
`gcs-$SERVICE-storage` (à partir de la configuration GlitchTip) et `gcs-$SERVICE-data` (la liste
`storage_buckets` par défaut). GlitchTip n'utilise aucun de ces deux buckets de lui-même : ils sont à votre disposition.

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

Crée `gcs-$SERVICE-media` et déploie une nouvelle révision dotée du volume supplémentaire. Comptez environ 3 à 5 minutes.
`gcs-$SERVICE-storage` n'est pas modifié : il provient de la configuration de GlitchTip et non de cette liste.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
# expect gcs-$SERVICE-data, gcs-$SERVICE-storage, gcs-$SERVICE-media and gcs-$SERVICE-backups
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-media at /mnt/gcs-media, the NFS volume at /opt/glitchtip/storage, and /cloudsql
```

**Écrire, redémarrer, relire.** Écrivez un objet dans le bucket, forcez une nouvelle révision et confirmez que l'objet est toujours présent et visible par le point de montage de la nouvelle révision :

```bash
echo "lab file $(date -u)" | gcloud storage cp - "gs://gcs-$SERVICE-media/lab.txt"
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud storage cat "gs://gcs-$SERVICE-media/lab.txt"     # the same text
```

Le point de montage est le bucket, de sorte que le contenu survit à chaque révision. (La **Update** suivante supprime à nouveau la variable `LAB_RESTART` ; cela est sans conséquence.)

#### Pour aller plus loin {#explore-further-9}

- **Est-ce que GlitchTip écrit dans son partage ?** Après avoir utilisé GlitchTip pendant quelque temps (téléchargez une source map
  depuis une release, par exemple), listez les deux buckets du socle :
  `gcloud storage ls -r "gs://gcs-$SERVICE-storage/" "gs://gcs-$SERVICE-data/"`. Des buckets vides
  signifient que GlitchTip n'y écrit pas. Le partage NFS ne peut pas être listé de l'extérieur ; un
  job avec `mount_nfs = true` (les jobs montent le partage au même `nfs_mount_path`) exécutant
  `ls -la /opt/glitchtip/storage` permet de l'afficher (Lab 13).
- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- Supprimer une entrée de `storage_buckets` (y compris le `data` par défaut) supprime ce bucket et
  son contenu (`force_destroy` a pour valeur par défaut true). Transmettre la liste **remplace** la valeur par défaut, veillez donc à
  réitérer `data` (le Lab 9 l'utilise).
- `enable_nfs` n'est pas sécurisé pour les mises à jour et sa désactivation n'a pas été testée sur ce module. Notez
  que `enable_redis = true` avec un `redis_host` vide requiert `enable_nfs = true` (le wrapper
  provoque sinon un échec du plan Terraform), car le serveur NFS héberge également Redis.

#### Rétablir {#revert-9}

```hcl
storage_buckets = [{ name_suffix = "data", location = "" }]
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-media` et le montage supplémentaire.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** trouver l'identité de la base de données de GlitchTip, identifier les paramètres qui la nomment réellement et faire pivoter son mot de passe automatiquement sans perturber GlitchTip.

**Vous allez :** lire le nom de la base de données, l'utilisateur et l'hôte à partir de la révision · confirmer les variables qui sont inertes · activer la rotation automatique du mot de passe et l'exécuter de bout en bout.
**Durée :** 30–40 min · **Coût :** faible (un job de rotation et un petit service répartiteur) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL. GlitchTip requiert PostgreSQL. (par ex. 'POSTGRES_15') |
| `db_name` | `"glitchtip"` | Oui | Nom de la base de données PostgreSQL pour GlitchTip. (par ex. 'glitchtip') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsqu'une application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"glitchtip"` | Oui | Nom d'utilisateur de la base de données PostgreSQL pour GlitchTip. (par ex. 'glitchtip') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsqu'une application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe généré aléatoirement pour l'utilisateur de la base de données. Plage valide : 16-64. (par ex., 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS d'exécution interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc aucun retour arrière possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez cette valeur une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après la rotation du mot de passe avant de redémarrer le service Cloud Run. (par ex., 90) |

**`db_name` et `db_user` ne nomment rien.** Le socle crée toujours la base de données et
l'utilisateur avec des noms dérivés du nom du service (`$SERVICE`, les tirets devenant des underscores) et
les injecte en tant que `DB_NAME` et `DB_USER` ; le point d'entrée de GlitchTip et ses deux jobs construisent leur
connexion à partir de ceux-ci. Le wrapper transmet `db_name` et `db_user` uniquement à la
configuration de GlitchTip, qui les enregistre sans effet. Laissez ces deux variables à leurs valeurs par défaut. Les variables d'alias `DB_*`
(`db_host_env_var_name` et les autres) sont des variables de câblage de la plateforme dans ce module
(Annexe), et non du formulaire ; GlitchTip n'en a pas besoin.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update**. Ajoute le job de rotation, un service répartiteur, un déclencheur Eventarc et un compte de service dédié au rotateur (~4 min).

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The database identity the revision uses
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_IP|DB_NAME|DB_USER|DB_PASSWORD"
```

Attendez-vous à `DB_HOST = /cloudsql/<project>:<region>:<instance>` (monté, mais non utilisé par GlitchTip),
`DB_IP` = l'IP privée de l'instance (à laquelle GlitchTip se connecte, avec `sslmode=require`),
`DB_NAME` et `DB_USER` égaux au nom du service avec des underscores, et `DB_PASSWORD` en tant que référence
de secret.

À présent, effectuez une rotation du mot de passe de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Attendez-vous à une ligne de fin de rotation, une nouvelle version `ENABLED` et la précédente `DISABLED` (conservée
pour le retour arrière). Le point d'entrée de GlitchTip place le mot de passe dans `DATABASE_URL` une seule fois, au démarrage, de sorte que
seule une nouvelle instance prouve que le mot de passe fonctionne. La rotation redémarre le service après
`rotation_propagation_delay_sec` ; une fois la nouvelle révision en service, connectez-vous à GlitchTip, ouvrez
les incidents d'un projet (cette page lit la base de données) et vérifiez les journaux pour détecter d'éventuelles erreurs de connexion :

```bash
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100 \
  | grep -i -E "password authentication|OperationalError|could not connect"
```

La rotation s'exécute également selon sa propre planification : `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Pour aller plus loin {#explore-further-10}

- Définissez `db_name = "labdb"` et appliquez : aucune base de données `labdb` n'apparaît (`gcloud sql databases list --instance=<instance> --project="$PROJECT"`) et `DB_NAME` reste inchangé.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` rompt la connexion en cas de modification sur un déploiement en cours d'exécution.** Cela écrit un nouveau mot de passe dans Secret Manager alors que la base de données détient toujours l'ancien. Pour rétablir la situation, réexécutez le job de base de données idempotent : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Utilisez `enable_auto_password_rotation` pour modifier les mots de passe.
- **Ne modifiez pas `database_type`.** GlitchTip fonctionne uniquement sur PostgreSQL ; le wrapper refuse MySQL
  au moment du plan, et `NONE` laisserait GlitchTip sans aucune base de données.
- `glitchtip-migrate` lit également le mot de passe au démarrage, mais il s'exécute à chaque **Update**, de sorte qu'il
  utilise toujours la version actuelle.

#### Rétablir {#revert-10}

Définissez `enable_auto_password_rotation = false` et appliquez. Le job de rotation, le répartiteur, le déclencheur et le compte du rotateur sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret.

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs ponctuels et récurrents autour de GlitchTip sans perdre les
> jobs essentiels `db-init` et `glitchtip-migrate` du module.

**Vous allez :** enchaîner votre propre job après les deux jobs intégrés · ajouter un job planifié
qui vérifie les réponses de GlitchTip · exécuter le job planifié à la demande.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés lors du déploiement pour initialiser GlitchTip. |
| `cron_jobs` | `[]` | Oui | Liste des tâches planifiées récurrentes pour la maintenance de GlitchTip. |

Les propres jobs du module. Les vôtres s'exécutent en parallèle ; un job portant le même nom en remplace un autre :

| Job | Image | Ce qu'il fait |
|---|---|---|
| `db-init` | `postgres:15-alpine` | Crée le rôle et la base de données GlitchTip, lui accorde le schéma `public` (idempotent) |
| `glitchtip-migrate` | l'image GlitchTip générée | Exécute `./manage.py migrate`, puis crée le superutilisateur pour `SUPERUSER_EMAIL` à partir du secret du mot de passe du superutilisateur ; s'exécute après `db-init`, et à nouveau chaque fois qu'un job ou son image change |

#### Étape 1 — Configurer {#step-1--configure-11}

Lisez d'abord les deux valeurs dont le job de migration a besoin — l'e-mail du superutilisateur (Tâche 2, étape 3) et les
deux noms de secrets :

```bash
gcloud secrets list --project="$PROJECT" --filter="name~glitchtip" --format="value(name)"
# note the …-glitchtip-secret-key and …-glitchtip-superuser-password names
```

```hcl
initialization_jobs = [
  { # your job, chained after the migration
    name = "lab-marker", description = "Prove a chained init job runs"
    image = "alpine:3.19", depends_on_jobs = ["glitchtip-migrate"], execute_on_apply = true
    command = ["/bin/sh", "-c"], args = ["echo 'lab init job ran' && date -u"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "glitchtip-ping", schedule = "17 * * * *", image = "curlimages/curl:8.10.1"
  command = ["/bin/sh", "-c"]
  args = ["curl -fsS -o /dev/null <service-url>/_health/ && echo glitchtip-ok"]   # paste $SERVICE_URL
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker`, `$SERVICE-glitchtip-ping` et son déclencheur de planificateur, et exécute
la chaîne d'initialisation dans l'ordre. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
for J in db-init glitchtip-migrate lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "lab init job ran" + a timestamp

gcloud scheduler jobs describe "$SERVICE-glitchtip-ping-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-glitchtip-ping-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-glitchtip-ping\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # glitchtip-ok
```

Attendu : chaque job d'initialisation a réussi dans l'ordre de la chaîne (`lab-marker` se termine après
`glitchtip-migrate`), le planificateur est `ENABLED` avec votre expression cron, et l'exécution manuelle enregistre
`glitchtip-ok`.

#### Pour aller plus loin {#explore-further-11}

- Définissez `paused = true` sur l'entrée cron et relancez un apply : le job du planificateur devient `PAUSED`.
- Le travail périodique propre à GlitchTip (nettoyage des événements après `GLITCHTIP_MAX_EVENT_LIFE_DAYS`, par
  exemple) s'exécute dans le planificateur de tâches du conteneur, et non en tant que job Cloud Run, il n'apparaît donc pas dans
  cette liste. Il nécessite l'instance toujours active du Lab 4.

#### Points de vigilance {#watch-out-for-11}

- Les jobs que vous listez dans `initialization_jobs` s'exécutent **en parallèle** des jobs intégrés `db-init` et `glitchtip-migrate`. Un job portant le même nom **remplace** le job intégré, il doit donc effectuer le même travail.
- Le `glitchtip-migrate` redéfini doit porter le **même** `SUPERUSER_EMAIL` qu'auparavant. Une
  adresse différente amènerait la prochaine exécution à créer un deuxième superutilisateur.
- `script_path` est relatif au répertoire du module, tel qu'indiqué.
- Les jobs d'initialisation contournent le point d'entrée du conteneur de GlitchTip ; c'est pourquoi `glitchtip-migrate.sh` construit
  son propre `DATABASE_URL`.
- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Les jobs par défaut du module reviennent ; vos jobs et le déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** lire les sondes en direct de GlitchTip, obtenir un test de disponibilité qui vous envoie des alertes et ajouter votre
> propre alerte de métrique.

**Vous allez :** lire les sondes en direct et voir quelles variables de sonde sont actives · créer un test de
disponibilité sur `/_health/` · ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité ; une instance toujours active est requise — voir
ci-dessous) · **Prérequis :** `min_instance_count >= 1` (Lab 4) pour le test de disponibilité, et
`support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Cloud Run. GlitchTip connaît un démarrage lent en raison de la migration du schéma. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration pour la sonde de vivacité Cloud Run. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage au niveau du service Cloud Run. Détermine le moment où le conteneur est prêt à recevoir du trafic après le démarrage. GlitchTip connaît un démarrage lent en raison de la migration du schéma au premier démarrage. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité au niveau du service Cloud Run. Vérifie périodiquement si le conteneur en cours d'exécution est sain. En cas d'échec pendant failure_threshold fois consécutives, Cloud Run redémarre le conteneur. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration pour un test de disponibilité Google Cloud Monitoring. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

**Quels paramétrages de sonde sont actifs.** `startup_probe` et `liveness_probe` atteignent le service.
`startup_probe_config` et `health_check_config` ne sont **pas utilisés** : le socle récupère ses
sondes à partir de la configuration de GlitchTip, qui intègre les deux premières. Leurs valeurs par défaut sont toutes les deux
**HTTP sur `/`** — la sonde de démarrage attend 60 secondes, puis autorise 30 échecs espacés de 15 secondes
(environ huit minutes au total), la sonde de vivacité vérifie toutes les 30 secondes et redémarre le
conteneur après trois échecs. La valeur par défaut de la configuration de GlitchTip pour les deux est
`/_health/`, le point de terminaison de santé dédié de GlitchTip ; les valeurs par défaut du wrapper le remplacent par `/`,
de sorte que les sondes en direct testent la page que GlitchTip sert à sa racine plutôt que ce point de terminaison. La
ligne de base s'est déployée sainement avec ces éléments.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # Group 4 (already the default): a scale-to-zero service gets no uptime check
uptime_check_config = { enabled = true, path = "/_health/", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "glitchtip-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (quand `support_users` est défini) et votre politique d'alerte.
Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|tcpSocket|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : `startupProbe` et `livenessProbe`, tous deux `httpGet` sur `path: /` ; un test de disponibilité
`$SERVICE-uptime-check` sur `/_health/` ciblant l'hôte du service (ou le nom d'hôte de l'équilibreur de charge si
le Lab 10 est appliqué) ; une règle `$SERVICE-glitchtip-request-volume`. Dans la console,
**Monitoring → Uptime checks** (Tests de disponibilité) indique que le test réussit depuis plusieurs régions en
quelques minutes.

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et réappliquez : le test de disponibilité est supprimé. C'est voulu — un
  test ciblant un service passant à zéro instance signalera soit qu'il est hors service pendant son sommeil, soit le maintiendra chaud
  et le facturera discrètement comme toujours actif.
- Modifiez `startup_probe_config` et observez l'absence de modification sur la révision — ce qui confirme quels champs
  sont actifs.
- Pointez les deux sondes actives vers l'endpoint de santé de GlitchTip, en conservant tous les autres champs à leur valeur par défaut, puis relisez la révision ensuite pour confirmer qu'elle devient prête. Non testé sur ce module :

  ```hcl
  startup_probe  = { enabled = true, type = "HTTP", path = "/_health/", initial_delay_seconds = 60, timeout_seconds = 10, period_seconds = 15, failure_threshold = 30 }
  liveness_probe = { enabled = true, type = "HTTP", path = "/_health/", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }
  ```

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte
  qu'un test externe échouerait indéfiniment alors que le service est sain.
- Ne raccourcissez pas le budget de la sonde de démarrage. Tous les processus GlitchTip démarrent dans un seul conteneur (web, worker et beat), et le socle n'a été validé qu'avec le budget par défaut.
- Un test de disponibilité sur `/` réussit tant que le front-end de GlitchTip est servi, même si un problème plus profond survient ; `/_health/` constitue une meilleure cible.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

Rétablissez les valeurs par défaut `startup_probe`/`liveness_probe` si vous les avez modifiées. Conservez
`min_instance_count = 1` — il s'agit de la valeur par défaut du module et le worker de GlitchTip en a besoin (Lab 4).

---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** observer ce que le socle injecte lorsque Redis est activé, et comprendre pourquoi GlitchTip conserve dans tous les cas sa file d'attente et son cache sur PostgreSQL.

**Ce que vous allez faire :** lire les variables Redis injectées · modifier le port · définir `redis_auth` et observer ce qui est ajouté et ce qui est supprimé · confirmer qu'il est toujours indiqué à GlitchTip de ne pas utiliser Redis.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis, et `enable_nfs` est déjà activé).

**Ce que fait GlitchTip avec ces éléments.** Le point d'entrée de GlitchTip définit `VALKEY_URL` comme vide à chaque démarrage, ce qui indique à GlitchTip d'exécuter sa file d'attente de tâches, son cache et ses sessions sur PostgreSQL. Le wrapper transmet bien `enable_redis` au socle, son activation injecte donc les variables `REDIS_*`
ci-dessous — mais la question de savoir si cette version de GlitchTip lirait l'une d'entre elles en présence d'un `VALKEY_URL` vide
n'a **pas été mesurée**. Considérez ce lab comme un examen du comportement du socle, et non comme un moyen de basculer GlitchTip sur Redis.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | **No** | Conserver false : GlitchTip conserve sa file d'attente et son cache dans PostgreSQL et ne lit pas ce paramètre. Pour utiliser un serveur Redis, définissez VALKEY_URL dans environment_variables. |
| `redis_host` | `""` | Oui | Nom d'hôte ou IP du serveur Redis. Laissez vide pour utiliser l'IP du serveur NFS lorsque enable_redis est true. |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis. (par ex., '6379') |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si non requis. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se trouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true
redis_port   = "6380"                     # changes only what is injected; it does not reconfigure Redis
redis_auth   = "lab-redis-secret"         # injected as a SECRET; REDIS_URL is withdrawn
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour (Update)**. Crée le secret d'authentification Redis et une nouvelle révision (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-13}

Lisez les variables avant et après :

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 REDIS
```

| `redis_auth` | Injecté |
|---|---|
| `""` (référence) | `REDIS_HOST` = IP de la VM NFS, `REDIS_PORT` = 6379, `REDIS_URL` = `redis://<ip>:6379` |
| défini | `REDIS_HOST`, `REDIS_PORT` = 6380, `REDIS_AUTH` en tant que référence de secret — **pas de `REDIS_URL`** |

`REDIS_HOST` est égal à `NFS_SERVER_IP` lorsque `redis_host` est vide — vérifiez les deux dans la même sortie.
Le journal de démarrage du point d'entrée indique toujours que `VALKEY_URL` est vide :

```bash
gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$SERVICE\" AND textPayload:\"VALKEY=\"" \
  --project="$PROJECT" --limit=5 --format="value(textPayload)"
```

Attendez-vous à voir `VALKEY=` suivi de rien sur la ligne `[cloud-entrypoint] GLITCHTIP_DOMAIN=…` : le
point d'entrée n'y affiche `<set>` que lorsque `VALKEY_URL` possède une valeur.

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = true`, `redis_host = ""` et `enable_nfs = false` dans un projet sans serveur NFS détectable : le plan échoue, car il n'y a pas d'hôte sur lequel se replier.

#### Points de vigilance {#watch-out-for-13}

- Une application qui ne lit que `REDIS_URL` perd sa configuration Redis dès que vous définissez `redis_auth` ; une telle application doit construire l'URL elle-même à partir de `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH`.
- `redis_port` et `redis_auth` décrivent le serveur ; ils ne le modifient pas. Les configurer de manière erronée génère une application qui ne peut pas se connecter tandis que le déploiement réussit.
- `enable_redis = true` avec un `redis_host` vide nécessite `enable_nfs = true` ; le wrapper fait
  échouer le plan dans le cas contraire.
- N'augmentez pas `max_instance_count` en partant du principe que Redis coordonne désormais les instances de GlitchTip ; sur ce module, GlitchTip est configuré pour n'en utiliser aucun.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
redis_port   = "6379"
redis_auth   = ""
```

Les variables `REDIS_*` disparaissent et le secret d'authentification est supprimé.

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

- Lisez un secret (`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) et trouvez l'entrée DATA_READ correspondante dans l'explorateur de journaux (Logs Explorer) — elle n'existe que si la journalisation d'audit est activée.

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

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle** (Scale) en modifiant les entrées d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement —
   le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration, pas une
   modification manuelle de `gcloud` (une modification manuelle serait annulée lors du prochain apply). Le maximum est de 1 par
   défaut : chaque instance exécute le planificateur de tâches de GlitchTip, donc avec plus d'une instance, chaque tâche périodique
   s'exécute une fois par instance. Voir le Lab 4.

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

8. **Attention aux quotas régionaux.** Un service "always-on" (toujours actif) mobilise le quota de processeur Cloud Run 24h/24 et 7j/7. Réduisez l'échelle avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro instance tout en continuant à rapporter `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l’explorateur de journaux (Logs Explorer) :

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
- **Erreurs de connexion à la base de données :** vérifiez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply qui a touché `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. La ligne `pg_hba.conf … no encryption` qui suit est une nouvelle tentative sans SSL de psql, et non un problème TLS.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Si vous avez fourni `initialization_jobs` sans `db-init`, la configuration de la base de données ne s'exécute plus.
- **Test de disponibilité (uptime check) en échec sur un service sain :** il sonde `/healthz` via le front-end ; utilisez `/_health/` (Lab 14). Aucun test de disponibilité : le service passe à zéro instance.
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
| Lab 6 | Secret `glitchtip-lab-marker` you created | `gcloud secrets delete glitchtip-lab-marker --project="$PROJECT"` |
| Lab 8 | L'attestateur Binary Authorization / la clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 9 | Fichiers locaux `01-create.sql` / `02-insert.sql` (les copies du bucket partent avec le bucket) | supprimer localement |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete**.

---

### Notes propres à GlitchTip pour les tâches 3 à 6 {#glitchtip-specific-notes-for-tasks-36}

- **Mise à niveau de GlitchTip.** Modifiez `application_version` par un tag de release (Lab 3). L'image est
  reconstruite à partir de ce tag et `glitchtip-migrate` applique les nouvelles migrations lors du
  même apply. Effectuez d'abord une sauvegarde (Lab 7) : une migration ne peut pas être annulée par un retour arrière de la révision.
- **Les deux secrets de GlitchTip.** `SECRET_KEY` signe les sessions et les jetons — le remplacer déconnecte
  tout le monde. Le secret du mot de mot de passe du superutilisateur est lu par `glitchtip-migrate` uniquement lors de
  la création du compte ; modifier le secret par la suite ne change pas le mot de passe d'un compte existant
  (changez-le plutôt dans GlitchTip).
- **La révision ne devient jamais prête.** Lisez d'abord les logs de révision pour les lignes `[cloud-entrypoint]`
  (Tâche 2, étape 2). Une erreur de connexion à la base de données à cet endroit indique un problème d'accessibilité en IP privée
  ou de TLS, et non un problème de socket : GlitchTip se connecte à `DB_IP` avec `sslmode=require` et n'utilise jamais
  le socket monté. Une sortie pour dépassement de mémoire (out-of-memory) signifie que `memory_limit` est inférieur aux 2 Gio nécessaires à GlitchTip.
- **`glitchtip-migrate` a échoué.** Lisez son journal (filtre Task 4, job `$SERVICE-glitchtip-migrate`).
  Il s'exécute à chaque **Update**, donc un échec à cet endroit bloque toutes les mises à jour ultérieures jusqu'à correction. « There is
  an administrator already » est un comportement attendu.
- **Des liens ou des DSN pointent vers le mauvais hôte.** `GLITCHTIP_DOMAIN` correspond à l'URL `run.app` sauf si vous
  la définissez (Lab 10). Après l'avoir modifiée, mettez à jour le DSN de chaque SDK.
- **Les événements arrivent mais sont traités avec du retard ou jamais.** Le traitement en arrière-plan s'exécute à l'intérieur du
  conteneur de service ; vérifiez `min_instance_count = 1` et `cpu_always_allocated = true` (Lab 4).
- **Suppression (Tear-down).** La suppression du déploiement supprime la base de données GlitchTip — l'ensemble des organisations,
  projets, utilisateurs et événements stockés. Effectuez d'abord un export (Lab 7) si vous prévoyez de les réutiliser ultérieurement.


## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

Plusieurs d'entre elles ne sont déclarées que pour refléter le socle et ne sont **pas transmises** par ce wrapper, de sorte que
leur modification ne change rien : `elasticsearch_url`, `elasticsearch_username` et
`elasticsearch_password_secret` (GlitchTip ne peut pas utiliser Elasticsearch), `application_display_name` et `application_description`
(le wrapper utilise `display_name` et `description` à la place, Lab 3), `binauthz_evaluation_mode`,
`max_revisions_to_retain`, `service_url_env_var_name`, `container_build_config`,
`additional_services`, `additional_containers`, `application_database_name`,
`application_database_user`, `sql_instance_name`, `nfs_volume_name`, `network_name`, ainsi que
les paramètres d'extension Postgres et de plugin MySQL. Les alias `db_*_env_var_name` et
`db_password_env_var_name` sont transmis.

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
| `elasticsearch_url` | `""` | Yes | Non utilisé : GlitchTip recherche dans sa propre base de données PostgreSQL et ne peut pas utiliser Elasticsearch. Ce paramètre ne change rien ; il est conservé pour que les configurations existantes puissent toujours être analysées. |
| `elasticsearch_username` | `""` | Yes | Non utilisé : GlitchTip recherche dans sa propre base de données PostgreSQL et ne peut pas utiliser Elasticsearch. Ce paramètre ne change rien ; il est conservé pour que les configurations existantes puissent toujours être analysées. |
| `elasticsearch_password_secret` | `""` | Yes | Non utilisé : GlitchTip recherche dans sa propre base de données PostgreSQL et ne peut pas utiliser Elasticsearch. Ce paramètre ne change rien ; il est conservé pour que les configurations existantes puissent toujours être analysées. |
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
| Lab 2 — Deployment Environment & Isolation | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter GlitchTip sous son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Identité de l'application | Renommer le nom d'affichage et la description de l'application, incrémenter `application_version` et tracer la nouvelle image et la révision qu'elle produit |
| Lab 4 — Runtime & Scaling | Dimensionner le processeur et la mémoire, maintenir le worker de tâches intégré au conteneur de GlitchTip en cours d'exécution, et répartir le trafic entre les révisions |
| Lab 5 — Ingress, VPC & IAP | Contrôler qui peut accéder à l'URL `run.app` et placer une authentification Google devant GlitchTip, tout en comprenant pourquoi cela bloque également les SDK Sentry |
| Lab 6 — Environment Variables & Secrets | Injecter des variables d'environnement en clair et gérées par Secret Manager, surcharger l'un des paramètres propres à GlitchTip, et voir les valeurs nommées comme des identifiants déplacées automatiquement vers Secret Manager |
| Lab 7 — Sauvegarde et maintenance | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et identifier le fichier réellement lu lors d'une restauration |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Custom Initialisation & SQL | Stocker des scripts SQL ordonnés dans un bucket et faire exécuter ceux-ci par le module sur la base de données de GlitchTip |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Placer un équilibreur de charge HTTPS global, un WAF et un CDN devant GlitchTip, sur un domaine nip.io ou personnalisé, et maintenir son URL publique synchronisée |
| Lab 11 — Cloud Storage & NFS | Ajouter des buckets et un point de montage GCS Fuse, prouver qu'un fichier qui y est écrit survit à une nouvelle révision, et constater que GlitchTip lui-même ne pointe vers aucun de ses stockages |
| Lab 12 — Database Backend | Trouver la base de données et les identifiants de GlitchTip, identifier les paramètres qui les nomment réellement, et exécuter une rotation automatique des mots de passe de bout en bout |
| Lab 13 — Jobs & Scheduled Tasks | Ajouter votre propre job d'initialisation enchaîné sans perdre `db-init` et `glitchtip-migrate`, ainsi qu'un job planifié qui vérifie les réponses de GlitchTip |
| Lab 14 — Observability & Health | Lire les sondes en direct de GlitchTip, créer un test de disponibilité sur `/_health/` et ajouter une règle d'alerte personnalisée |
| Lab 21 — Redis Cache | Voir ce que le socle injecte lorsque Redis est activé, et pourquoi GlitchTip conserve de toute façon sa file d'attente sur PostgreSQL |
| Lab 22 — VPC Service Controls et journaux d'audit | Activer les journaux d'audit détaillés, tenter de configurer un périmètre VPC-SC et vérifier s'il a réellement été créé |
