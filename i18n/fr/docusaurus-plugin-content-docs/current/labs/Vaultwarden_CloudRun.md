---
title: "Vaultwarden sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez Vaultwarden sur Cloud Run dans votre propre projet Google Cloud — mise en place guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/Vaultwarden_CloudRun.md @ ce7fdd13 sha256:6187a08b0642 -->

# Vaultwarden sur Cloud Run — Guide de lab {#vaultwarden-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Vaultwarden_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 et 2) environ 40 à 50 minutes, la majeure partie consistant à attendre le premier déploiement ; chaque lab de fonctionnalité 10 à 45 minutes ; l'ensemble du lab de bout en bout environ 7 à 8 heures.

Vaultwarden est une implémentation légère en Rust de l'API du serveur Bitwarden : le coffre-fort web officiel Bitwarden, les extensions de navigateur, ainsi que les applications de bureau et mobiles s'y connectent toutes. Le module **Vaultwarden on Cloud Run** le déploie en tant que service Cloud Run v2 (gen2) écoutant sur le port 80, adossé à Cloud SQL pour PostgreSQL 15. Il s'agit d'un wrapper léger : les éléments spécifiques à Vaultwarden proviennent de la configuration d'application Vaultwarden partagée — une image personnalisée construite à partir de `vaultwarden/server` (épinglée à `1.38.0`) dont le point d'entrée (entrypoint) assemble le fichier `DATABASE_URL` de Vaultwarden à partir des variables `DB_*` de la plateforme (au format socket Cloud SQL) et définit `DOMAIN` sur l'adresse propre du site, ou ajoute un schéma à la vôtre si elle n'en a pas, avant de passer le relais au fichier `/start.sh` propre de l'image ; ainsi qu'un job `db-init` qui crée le rôle et la base de données. Le wrapper lui-même configure `ROCKET_PORT`, `SIGNUPS_ALLOWED` (désactivé par défaut), `WEB_VAULT_ENABLED` et `DATA_FOLDER=/data`, et `DOMAIN` uniquement lorsque vous en fournissez un (sinon le point d'entrée le complète). Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_CloudRun.

**Où Vaultwarden conserve son état.** Le coffre-fort lui-même (utilisateurs, chiffrements, organisations) se trouve dans PostgreSQL. `/data` détient la clé RSA qui signe chaque session de connexion (`rsa_key.pem`), les pièces jointes, les envois (Sends), le cache d'icônes et tous les paramètres enregistrés depuis la page d'administration. Sur Cloud Run, rien ne prend en charge `/data` si ce n'est le partage NFS commun, que le module y monte par défaut (`enable_nfs = true`, `nfs_mount_path = "/data"`). Le module crée également deux buckets, `gcs-$SERVICE-data` et `gcs-$SERVICE-vaultwarden-attachments` ; **aucun n'est monté**, et Vaultwarden n'écrit dans aucun d'eux (voir le Lab 11).

Ce lab porte sur l'utilisation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités de gestion des mots de passe de Vaultwarden. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 à 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris la façon dont le premier compte est créé lorsque l'inscription est fermée. Tout le monde réalise cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Vaultwarden avec les valeurs par défaut, créer le premier compte alors que l'inscription reste fermée et trouver chaque ressource créée | 35-45 min | Base de référence | Aucun (le chemin de l'admin-token crée un secret, indiqué) |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter Vaultwarden sous son propre compte de service au lieu de celui partagé par le locataire | 20-25 min | Non | Restriction uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Fixer `application_version`, donner à Vaultwarden son `domain` public et contrôler l'inscription ainsi que le coffre-fort web | 15-20 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le processeur et la mémoire, conserver la clé de session partagée entre les instances et répartir le trafic entre les révisions | 30-40 min | Faible (instances supplémentaires en cas de charge, uniquement si vous augmentez le maximum) | Aucun |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et ajouter la connexion Google en amont du coffre-fort et de sa page d'administration | 15-30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en texte clair et provenant de Secret Manager (y compris `ADMIN_TOKEN` de Vaultwarden), observer le déplacement d'une variable nommée à partir d'un identifiant vers Secret Manager, et attribuer des libellés et des annotations au service | 20-30 min | Non | Créer un secret (indiqué) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et voir quel fichier une restauration lit réellement | 20–30 min | Faible | Aucune |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un bucket et faire exécuter ceux-ci par le module sur la base de données de l'application | 20–30 min | Non | Importer deux fichiers `.sql` (illustré) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS mondial, un WAF et un CDN en amont de Vaultwarden, sur un domaine nip.io ou personnalisé | 30-45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : un DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Voir où résident la clé de session et les pièces jointes de Vaultwarden, ajouter un bucket et un point de montage GCS Fuse, et prouver que la clé de session survit à une nouvelle révision | 25 min | Faible | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouver la base de données et les identifiants de Vaultwarden, voir quels paramètres les nomment réellement et exécuter une rotation automatique des mots de passe de bout en bout | 30-40 min | Faible | Aucun |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter votre propre job d'initialisation enchaîné et un job planifié qui vérifie les réponses de Vaultwarden | 25 min | Faible | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lire les sondes `/alive` de Vaultwarden, créer un test de disponibilité et une règle d'alerte personnalisée | 20 min | Faible | Aucun |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Prouver que Redis est désactivé pour Vaultwarden et voir ce que son activation injecterait (Vaultwarden n'a pas de client Redis) | 10 min | Non | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Vaultwarden à partir de la plateforme RAD, créer son premier compte sans ouvrir l'inscription à Internet et localiser chaque ressource qu'il provisionne.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployés.
- Reconnaître les paramètres affichés par ce module mais non utilisés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes
  de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer
  vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà
  dans le projet cible et, sinon, le provisionne avant ce module (voir la tâche
  1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Le rôle IAM **Project Owner** (ou équivalent) sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de données (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Toutes les autres données — y compris tout ce qui concerne les labs de fonctionnalités — sont modifiées ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- Un **accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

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

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Vaultwarden (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme compile l'image Vaultwarden dans Cloud Build (une fine couche au-dessus de `vaultwarden/server:1.38.0`), crée le secret du mot de passe de la base de données, exécute le job `db-init` (il crée le rôle et la base de données) et démarre le service avec le partage NFS monté sur `/data`. Vaultwarden crée ses tables lors du premier démarrage. Les premiers déploiements prennent environ **20 à 35 minutes** (Cloud SQL et le serveur NFS dominent ; les deux sont ignorés lorsque `Services_GCP` les fournit déjà).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~vaultwarden" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

La base de référence avec les valeurs par défaut : 1 vCPU / 512 Mio, **une instance toujours chaude** (`min_instance_count = 1`) et jamais plus d'une (`max_instance_count = 1`), une facturation du processeur basée sur les requêtes, des sondes de démarrage et de vivacité HTTP sur `/alive`, la socket Cloud SQL montée sur `/cloudsql`, le partage NFS monté sur `/data`, l'inscription fermée (`SIGNUPS_ALLOWED=false`), le coffre-fort web activé, **aucun jeton d'administration** (de sorte que la page `/admin` est désactivée), aucun `DOMAIN`, ainsi que deux buckets (`gcs-$SERVICE-data`, `gcs-$SERVICE-vaultwarden-attachments`) et le bucket de sauvegardes du socle.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées (par exemple, 'my-project-123'). |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources. (ex. : 'us-central1') |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que Vaultwarden est opérationnel :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/alive"   # expect 200
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"        # the web vault; expect 200
   ```

   `/alive` est le chemin utilisé par les deux sondes. Il prouve que le serveur Rust est à l'écoute ; il ne prouve pas que la base de données est accessible, ce que fera la première connexion ci-dessous.

2. Lisez ce que le wrapper a transmis à Vaultwarden et l'emplacement de `/data` :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; c=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]; \
   print({x['name']: x.get('value', '<secret>') for x in c['env'] if x['name'] in ('ROCKET_PORT','SIGNUPS_ALLOWED','WEB_VAULT_ENABLED','DATA_FOLDER','DOMAIN','ADMIN_TOKEN','DB_HOST','DB_NAME','DB_USER')}); \
   print([m['mountPath'] for m in c.get('volumeMounts',[])])"
   ```

   Attendez-vous à voir `ROCKET_PORT=80`, `SIGNUPS_ALLOWED=false`, `WEB_VAULT_ENABLED=true`, `DATA_FOLDER=/data`, pas de `DOMAIN` ni de `ADMIN_TOKEN`, `DB_HOST` défini sur le répertoire de sockets `/cloudsql/<project>:<region>:<instance>`, et des points de montage sur `/data` (NFS) et `/cloudsql`. `DATABASE_URL` ne figure pas sur la liste : le point d'entrée le construit à l'intérieur du conteneur.

3. **Créer le premier compte — les inscriptions sont fermées.** Avec `SIGNUPS_ALLOWED=false` et sans jeton
   d'administrateur, personne ne peut créer de compte sur un déploiement neuf. Le service est public (`ingress =
   all`, `allUsers` peuvent l'invoquer), choisissez donc délibérément la méthode d'ouverture :

   - **Page d'administration et invitation (maintient les inscriptions fermées).** Créez un jeton d'administrateur en tant que secret
     — `tr -d` a son importance, un saut de ligne final fait partie intégrante du jeton —, puis référencez-le :

     ```bash
     openssl rand -base64 48 | tr -d '\n' | gcloud secrets create vaultwarden-admin-token \
       --project="$PROJECT" --replication-policy=user-managed --locations="$REGION" --data-file=-
     ```

     ```hcl
     secret_environment_variables = { ADMIN_TOKEN = "vaultwarden-admin-token" }   # Group 6
     ```

     Après la mise à jour (**Update**), ouvrez `$SERVICE_URL/admin`, connectez-vous avec le jeton
     (`gcloud secrets versions access latest --secret=vaultwarden-admin-token --project="$PROJECT"`)
     et invitez votre propre adresse dans la section **Users**. Créez ensuite le compte avec cette adresse
     depuis le coffre-fort web. En amont, Vaultwarden permet à une adresse invitée de s'enregistrer alors que les inscriptions sont
     fermées, et accepte les invitations sans e-mail lorsqu'aucun serveur SMTP n'est configuré ; aucune de ces deux options n'a été
     utilisée sur ce module.
   - **Ouvrir brièvement les inscriptions.** Définissez `signups_allowed = true` (Groupe 3), enregistrez-vous, puis remettez le paramètre
   à `false` lors de la prochaine mise à jour (**Update**). Tant qu'il est sur `true`, **quiconque trouve l'URL peut créer
     un compte** sur votre gestionnaire de mots de passe. Gardez cette fenêtre courte, ou fermez d'abord l'URL avec un ingress ou IAP (Lab 5).

   L'enregistrement du 10-09-2026 indique qu'un compte a été créé sur ce module, mais ne précise pas quelle méthode a été
   utilisée.

4. **Connectez-vous et prouvez que la session survit à une nouvelle révision.** Connectez-vous au coffre-fort web, créez
   un élément, puis forcez une nouvelle révision et rechargez la page :

   ```bash
   gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --update-env-vars=LAB_RESTART="$(date +%s)"
   ```

   Vous restez connecté et l'élément est toujours présent : il se trouve dans PostgreSQL et la clé qui
   a signé votre session réside sur le partage NFS, et non dans la révision. C'est la vérification qu'a utilisée le
   journal du 10-09-2026 pour identifier, puis confirmer la résolution du défaut de clé de session (voir
   *What was tested*). La mise à jour (**Update**) suivante supprime à nouveau `LAB_RESTART` ; cela est sans conséquence.

**Ce déploiement peut-il être revendiqué par un tiers ?** Pas avec les valeurs par défaut : les inscriptions sont fermées et la
page d'administration est désactivée. Il devient revendiquable lorsque `signups_allowed = true`, et la page d'administration est
accessible par n'importe qui sur Internet dès que `ADMIN_TOKEN` est défini — protégez-la avec un long jeton aléatoire,
ainsi qu'avec IAP ou un ingress restreint (Lab 5) si vous la laissez active.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts, et exécuter
> Vaultwarden sous son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des libellés · basculer l'identité d'exécution vers un compte de service dédié · découvrir comment fonctionne la barrière optionnelle IAM-deny et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire de projet (Owner) seul ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès IAM et destinataires des alertes de surveillance. |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module. (ex. &#123; env = "prod", team = "security" }) |
| `dedicated_service_account_id` | `""` | **No** | Exécute cette application sous son PROPRE compte de service (cet identifiant de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié n'obtient que les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et vice-versa. À utiliser pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer un déploiement en cours peut casser une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **No** | Isole cette application au sein d'un projet partagé : ses secrets, buckets, services et jobs sont étiquetés, et une politique de refus IAM (deny) permet uniquement à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Adresses e-mail des personnes autorisées à accéder aux ressources cloisonnées de cette application lorsque fence_enabled est actif : quiconque déploie l'application et les administrateurs de secours (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "security" } # lowercase keys/values
dedicated_service_account_id = "vaultwarden-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: vaultwarden-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~vaultwarden-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-vaultwarden-attachments" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Vaultwarden still works under the new identity (DB secret, Cloud SQL and NFS all reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/alive"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application dans le tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour voir l'attribution par secret :
  `gcloud secrets get-iam-policy "$DB_SECRET" --project="$PROJECT"`.
- **Barrière (parcours de lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réoriente chaque job ainsi que le service ; effectuez
  cette opération lors d'une période creuse. Le réinitialiser ramène Vaultwarden sur le compte partagé.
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

> **Objectif :** versionner Vaultwarden de manière délibérée, lui attribuer l'URL publique à partir de laquelle il génère ses liens,
> et décider qui peut s'inscrire et si le coffre-fort web est servi.

**Vous allez :** épingler `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · définir
`domain` et relire `DOMAIN` · basculer `signups_allowed` et `web_vault_enabled` et constater la modification de leurs
variables d'environnement.
**Durée :** 15–20 min · **Coût :** nul · **Prérequis / configuration externe :** un paramètre `domain` personnalisé
nécessite un hôte qui accède déjà à ce service (Lab 10).

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"vaultwarden"` | **Non** | Identifiant interne de l'application. Doit être en minuscules et sans espaces. (ex. 'vaultwarden') |
| `display_name` | `"Vaultwarden Password Manager"` | Oui | Nom explicite affiché dans l'interface utilisateur de la plateforme. (ex. 'Vaultwarden Password Manager') |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. (ex. 'Gestionnaire de mots de passe auto-hébergé compatible Bitwarden') |
| `application_version` | `"1.38.0"` | Oui | Tag de version pour l'image conteneur Vaultwarden. (ex. '1.38.0', 'latest') |
| `domain` | `""` | Oui | URL publique de l'instance Vaultwarden, utilisée pour les pièces jointes, les passkeys, les invitations et les liens dans les e-mails. Laissez vide pour utiliser l'adresse propre du site ; sinon, indiquez une URL complète incluant le protocole. (ex. 'https://vault.example.com') |
| `signups_allowed` | `false` | Oui | Autoriser les nouveaux utilisateurs à créer un compte. Définissez sur false après la configuration initiale pour empêcher les inscriptions non autorisées. Peut être réactivé lors de l'invitation de nouveaux utilisateurs. |
| `web_vault_enabled` | `true` | Oui | Servir l'interface utilisateur du coffre-fort web Vaultwarden. À désactiver si tous les utilisateurs accèdent au service exclusivement via les clients de bureau ou mobiles Bitwarden. |

**Ce que chaque paramètre fait réellement dans ce module.**

- `application_version` est le tag `vaultwarden/server` à partir duquel l'image est construite (l'argument de build
  `APP_VERSION` du Dockerfile ; valeur par défaut `1.38.0`).
- `display_name` s'affiche dans l'interface de la plateforme et dans les noms de surveillance, et `description` devient la
  description du service Cloud Run. Ces deux éléments sont dynamiques et ne modifient en rien le comportement de Vaultwarden.
- `domain` devient `DOMAIN` ; lorsqu'il est vide, le point d'entrée utilise l'adresse propre du site. Vaultwarden l'utilise pour les liens qu'il génère
  (pièces jointes, invitations, e-mails). Indiquez l'URL complète avec le protocole ; si vous indiquez un nom d'hôte nu,
  le point d'entrée le préfixera par `https://`.
- `signups_allowed` devient `SIGNUPS_ALLOWED` ; `web_vault_enabled` devient `WEB_VAULT_ENABLED`.
  Tous deux sont lus au démarrage, de sorte que chaque modification génère une nouvelle révision. La description de `signups_allowed`
  indique de le définir sur false « après la configuration initiale » ; la valeur par défaut est déjà `false` (Tâche 2, étape 3).

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_version = "<a newer vaultwarden/server tag>"   # was "1.38.0"
domain              = "<your $SERVICE_URL value>"          # e.g. https://vaultwarden...run.app
web_vault_enabled   = true                                  # false = API-only (apps and extensions)
signups_allowed     = false                                 # keep closed (Task 2, step 3)
```

#### Étape 2 — Appliquer {#step-2--apply-1}

Mise à jour (**Update**) avec le mode avancé. Le changement de version lance Cloud Build (quelques minutes pour cette image légère)
et crée une nouvelle révision ; les autres champs modifient uniquement des variables d'environnement, ce qui déploie une révision
sans nécessiter de build. Rien n'est détruit.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The image the revision runs, and the build that produced it
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# What Vaultwarden was told
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "DOMAIN|SIGNUPS_ALLOWED|WEB_VAULT_ENABLED"
```

Attendez-vous à une nouvelle référence d'image, à une nouvelle révision à 100 %, à ce que `DOMAIN` soit égal à votre URL et à ce que `/alive` soit toujours `200`. Votre compte et vos éléments sont toujours là et vous restez connecté : ils résident dans Cloud SQL et sur le partage NFS, et non dans la révision.

#### Pour aller plus loin {#explore-further-1}

- Définissez `web_vault_enabled = false` : `$SERVICE_URL/` cesse de diffuser le coffre-fort web tandis que les applications Bitwarden et les extensions de navigateur continuent de fonctionner avec la même URL.
- Réappliquez avec la *même* version : aucun nouveau build ni aucune nouvelle révision n'est créé — une reconstruction nécessite un changement de version.

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ni `tenant_id`) après le premier apply**, même si le formulaire n'affiche aucun avertissement. Tous deux sont intégrés dans chaque nom de ressource ; une modification crée un nouveau service, une nouvelle base de données et un nouveau répertoire NFS, et isole les anciens — y compris le coffre-fort.
- Définissez `domain` uniquement sur une URL qui accède à ce service. Une fois que Cloud Armor ferme l'URL `run.app` (Lab 10), définissez-la sur le nom d'hôte de l'équilibreur de charge.
- Vaultwarden met à jour son schéma au démarrage ; effectuez une sauvegarde (Lab 7) avant de déplacer `application_version` et ne le rétrogradez pas.

#### Rétablir {#revert-1}

```hcl
application_version = "1.38.0"
domain              = ""
signups_allowed     = false
web_vault_enabled   = true
```

Le retour à `1.38.0` déclenche un autre build.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner correctement Vaultwarden, comprendre pourquoi il exécute une seule instance par défaut et ce qui change lorsque vous en autorisez davantage, et procéder au déploiement avec répartition du trafic.

**Vous allez :** augmenter le processeur et la mémoire · autoriser davantage d'instances et confirmer qu'elles partagent une clé de session unique · taguer le trafic et le répartir entre les révisions · voir quels champs d'exécution sont actifs.
**Durée :** 30 à 40 min · **Coût :** faible — la configuration par défaut maintient déjà une instance chaude ; les instances supplémentaires ne sont facturées que lorsqu'elles s'exécutent · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `"custom"` | Yes | Détermine l'origine de l'image de conteneur. Utilisez 'custom' pour compiler à partir du code source, ou '' pour l'image précompilée. |
| `container_image` | `""` | Yes | URI complet de l'image de conteneur. Laissez vide pour utiliser l'image Vaultwarden par défaut. |
| `cpu_limit` | `"1000m"` | Yes | Limite de processeur par instance de conteneur. Doit être d'au moins 1000m sur Cloud Run gen2 avec un processeur toujours alloué. (par ex., '1000m', '2000m') |
| `memory_limit` | `"512Mi"` | Yes | Limite de mémoire par instance de conteneur. Vaultwarden utilise généralement moins de 100Mi au repos. (par ex., '256Mi', '512Mi') |
| `cpu_always_allocated` | `false` | Yes | Si défini sur true, le processeur est alloué à tout moment (cpu_idle=false, facturation basée sur les instances). Par défaut à false : Vaultwarden répond à la demande ; ne le définissez sur true que si vous activez son serveur de notifications push WebSocket (les clients font sinon du interrogation). |
| `container_resources` | `null` | Yes | Limites structurées des ressources de processeur et de mémoire pour le conteneur. Lorsqu'il est défini, a priorité sur cpu_limit et memory_limit. Utile pour spécifier des demandes de ressources en plus des limites pour une planification plus précise. Laissez null pour utiliser directement cpu_limit et memory_limit. |
| `container_port` | `80` | Yes | Port TCP sur lequel Vaultwarden écoute. Doit correspondre à ROCKET_PORT. Par défaut : 80. |
| `execution_environment` | `"gen2"` | Yes | Environnement d'exécution Cloud Run. Utilisez 'gen2' pour NFS et un réseau amélioré. |
| `timeout_seconds` | `300` | Yes | Durée maximale d'une requête en secondes. Plage valide : 0–3600. (par ex., 300) |
| `enable_cloudsql_volume` | `true` | Yes | Injecte le sidecar Cloud SQL Auth Proxy pour permettre les connexions par socket Unix à Cloud SQL. Requis lorsque database_type n'est pas 'NONE'. |
| `service_annotations` | `{}` | Yes | Annotations personnalisées appliquées au service Cloud Run. |
| `service_labels` | `{}` | Yes | Libellés personnalisés appliqués au service Cloud Run. |
| `min_instance_count` | `1` | Yes | Nombre minimal d'instances Cloud Run. Définissez sur 1 pour éviter les démarrages à froid pour un gestionnaire de mots de passe. (par ex., 1) |
| `max_instance_count` | `1` | Yes | Nombre maximal d'instances Cloud Run. Par défaut 1 : chaque conteneur exécute le planificateur de jobs de Vaultwarden, donc avec plus d'un conteneur, les jobs programmés tels que les e-mails de rappel s'exécutent une fois par conteneur. Augmentez cette valeur uniquement si vous l'acceptez. (par ex., 1) |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP pour le service Cloud Run. (par ex., 'http1' ou 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers à l'intérieur du conteneur pour le socket Unix Cloud SQL Auth Proxy. (par ex., '/cloudsql') |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image du conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub. |
| `traffic_split` | `[]` | Yes | Définit la répartition du trafic entre les révisions Cloud Run. Laissez vide pour envoyer tout le trafic vers la dernière révision. |

**Valeurs par défaut utiles à connaître.** `min_instance_count = 1` maintient une instance chaude afin que le coffre-fort réponde sans démarrage à froid, et `cpu_always_allocated = false` signifie que vous payez pour le processeur uniquement lors des requêtes. `max_instance_count = 1` est la valeur par défaut car chaque conteneur exécute le planificateur de jobs de Vaultwarden : avec plusieurs conteneurs, les jobs programmés tels que les e-mails de rappel s'exécutent une fois par conteneur. Vous pouvez l'augmenter si vous l'acceptez. La connexion continue de fonctionner entre les instances car `/data` est partagé sur NFS : chaque instance lit le même `rsa_key.pem`, de sorte qu'une session ouverte par une instance est acceptée par les autres (Lab 11). `container_port` doit rester `80` : le wrapper définit `ROCKET_PORT` à partir de celui-ci, de sorte que les deux sont toujours synchronisés. |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit           = "2000m"   # 2 vCPU
memory_limit        = "1Gi"     # Vaultwarden itself needs far less; headroom for attachments
min_instance_count  = 1         # the module default: no cold starts
max_instance_count  = 3         # opt-in for this lab; the default is 1 (see "Watch out for")
timeout_seconds     = 600       # long attachment uploads
service_labels      = { tier = "security" }
service_annotations = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et **d'une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 1Gi`, `minScale: '1'`, `maxScale: '3'`, `timeoutSeconds: 600`, ainsi que votre libellé et votre annotation. Confirmez que l'instance chaude répond rapidement :

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/alive"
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

  Vérifiez avec `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"` ; chaque tag obtient sa propre URL (`https://canary---...run.app`). Les entrées dont la somme n'est pas égale à 100, ou une entrée REVISION sans `revision`, invalident le plan. Les deux révisions lisent le même `/data`, de sorte qu'un utilisateur basculant de l'une à l'autre reste connecté.
- `cpu_always_allocated = true` ne vaut le coup que si vous activez les notifications WebSocket de Vaultwarden et souhaitez qu'elles soient envoyées entre les requêtes (sa description l'indique) ; la facturation par défaut basée sur les requêtes dessert le coffre et l'API.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- **Plus d'un réplica duplique les jobs planifiés.** Chaque conteneur exécute le planificateur de jobs de Vaultwarden. Par conséquent, avec `max_instance_count` supérieur à 1, les jobs planifiés tels que les e-mails de rappel s'exécutent une fois par conteneur. La valeur par défaut est 1 ; ce lab l'augmente intentionnellement et le retour arrière la rétablit.
- **Ne combinez pas `max_instance_count > 1` avec `enable_nfs = false`.** Chaque instance générerait sa propre clé de session et rejetterait les jetons émis par ses homologues — le défaut mesuré lors du test du 2026-09-10 (Lab 11).
- `min_instance_count = 1` est ce qui rend le test de disponibilité du Lab 14 possible ; `0` le supprime et ramène les démarrages à froid.
- `execution_environment = "gen1"` est refusé au moment du plan lorsque NFS est activé.

#### Rétablir {#revert-2}

```hcl
cpu_limit           = "1000m"
memory_limit        = "512Mi"
min_instance_count  = 1
max_instance_count  = 1
timeout_seconds     = 300
traffic_split       = []
service_labels      = {}
service_annotations = {}
```

Le retour arrière (revert) crée une révision supplémentaire.

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quelles réseaux peuvent atteindre l'URL `run.app` de Vaultwarden et exiger une
> connexion Google avant quiconque n'accède au coffre ou à sa page d'administration.

**Vous allez :** restreindre l'ingress et observer le code 404 distinct · choisir un mode d'egress · lire (ou appliquer) l'IAP et voir les barrières de sécurité (guardrails) au moment du plan.
**Temps :** 15 min (ingress/egress) ; +15 min pour l'IAP · **Coût :** aucun · **Prérequis / configuration externe :** l'IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs & Services (API et services) → OAuth consent screen (Écran de consentement OAuth)) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Contrôle quelles sources de trafic peuvent atteindre le service Cloud Run. Utilisez 'all' pour l'internet public, 'internal' pour le VPC uniquement. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle le routage du trafic sortant via le VPC. Utilisez 'ALL_TRAFFIC' ou 'PRIVATE_RANGES_ONLY'. |
| `enable_iap` | `false` | **Non** | Active l'Identity-Aware Proxy pour exiger une authentification par identité Google. Utile pour restreindre l'accès au panneau d'administration. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs auxquels l'accès est accordé via l'IAP. (par ex., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google auxquels l'accès est accordé via l'IAP. (par ex., ['group:security@example.com']) |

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
curl -s "$SERVICE_URL/alive" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite de nouveau `ingress_settings = "all"` et confirmez que `/alive` renvoie 200.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : un `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/alive"` non authentifié
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède au coffre web.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme invocateur et aucun `allUsers`.
- **Filets de sécurité, sans marque :** configurez `enable_iap = true` sans utilisateur, ou dans un projet sans écran de consentement. Le plan échoue avant que quoi que ce soit ne change. C'est délibéré : activer l'IAP supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Vaultwarden inaccessible à tout le monde.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de Vaultwarden (SMTP, téléchargements d'icônes de sites web) via Cloud NAT. Vérifiez que le service répond toujours par 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais signifient des choses différentes : `404 Page not found` = entrée interne ;
  la page `Error 404 (Not Found)!!1` de Google = permission d'invocation manquante ; la propre erreur 404 de Vaultwarden =
  chemin erroné.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le `enable_cdn` du Lab 10.
- L'IAP ajoute une connexion en amont de Vaultwarden ; le coffre nécessite toujours son mot de passe maître derrière. **Les applications de bureau et mobiles Bitwarden ainsi que les extensions de navigateur ne peuvent pas finaliser une connexion IAP**, l'IAP convient donc à un déploiement exclusivement via le coffre web ou l'administration, et non à un déploiement que vos utilisateurs synchronisent depuis leurs appareils. Restreindre l'entrée produit le même effet sur les appareils situés en dehors de votre réseau.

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

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant que vous auriez placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret Secret Manager existant · observer la conversion d'une variable en clair nommée comme un identifiant en secret · ajouter une annotation de service personnalisée et des labels de service.
**Temps :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | voir `variables.tf` | Oui | Variables d'environnement en texte clair injectées à l'exécution. À utiliser pour la configuration non sensible de Vaultwarden. (par ex., &#123; LOG_LEVEL = "warn", SHOW_PASSWORD_HINT = "false" }) |
| `secret_environment_variables` | `{}` | Oui | Références de secret Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. (par ex., &#123; ADMIN_TOKEN = "vaultwarden-admin-token" }) |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création du secret avant de continuer. Plage valide : 0–300. (par ex., 30) |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation des secrets. (par ex., '2592000s' pour 30 jours) |

**Le secret propre à Vaultwarden.** L'exemple dans `secret_environment_variables` ci-dessus est celui que
Vaultwarden utilise réellement : `ADMIN_TOKEN` active la page `/admin` (Tâche 2, étape 3). Le module
ne crée aucun secret Vaultwarden propre — le seul secret généré est le mot de passe de la base de données.
Placez plutôt `ADMIN_TOKEN` dans `environment_variables` et `protect_sensitive_environment_variables`
le déplace dans Secret Manager, car son nom se termine par `TOKEN`. Les autres valeurs d'exemple
(`LOG_LEVEL`, `SHOW_PASSWORD_HINT`) sont de véritables paramètres Vaultwarden.

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que le service référencera (un réplica géré par l'utilisateur dans votre région, ce qui satisfait les règles d'organisation limitant l'emplacement) :

```bash
printf 'lab-demo-value' | gcloud secrets create lab-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Définissez ensuite :

```hcl
environment_variables = {
  LOG_LEVEL    = "info"                 # plain configuration (a real Vaultwarden setting)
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

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec — les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` en `"604800s"` (7 jours) et vérifiez `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` planifie uniquement une notification. Sans `enable_auto_password_rotation` (Lab 12), rien n'est soumis à rotation.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, et appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier des sauvegardes de base de données, en effectuer une à la demande et comprendre ce que ce module vous permet de restaurer.

**Vous allez :** modifier le planning et la durée de rétention des sauvegardes · exécuter une sauvegarde à la demande et trouver le fichier · voir quel fichier une restauration lit réellement.
**Durée :** 20 à 30 min · **Coût :** faible (stockage Cloud Storage) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron pour la sauvegarde automatisée de la base de données. (par ex., '0 2 * * *' pour tous les jours à 02:00 UTC) |
| `backup_retention_days` | `30` | Oui | Nombre de jours pendant lesquels conserver les fichiers de sauvegarde. (par ex., 30) |
| `enable_backup_import` | `false` | **Non** | Déclenche une restauration de base de données unique lors du déploiement. Configurez backup_source, backup_file et backup_format avant l'activation. |
| `backup_source` | `"gcs"` | **Non** | Source pour l'importation de sauvegarde. Utilisez 'gcs' pour Cloud Storage ou 'gdrive' pour Google Drive. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde (ex. 'sql', 'gz', 'tar'). |
| `backup_file` | `"backup.sql"` | **Non** | Nom du fichier de sauvegarde à restaurer, dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, pas une URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'import. Utilisé uniquement lorsque enable_backup_import est à true (ex. : 'backup.sql', '2024-01-15-dump.sql.gz'). |

**Ce qu'une sauvegarde couvre.** Le job d'exportation extrait la base de données PostgreSQL (utilisateurs, éléments du coffre et
organisations). Il ne copie **pas** `/data` sur le partage NFS, de sorte que les pièces jointes, les envois (Sends) et la
clé de session (`rsa_key.pem`) sont exclus. Perdre uniquement la clé déconnecte tout le monde ; perdre le
partage fait perdre les pièces jointes. **Restauration :** `enable_backup_import = true` restaure
`gs://gcs-$SERVICE-backups/<backup_file>` (par défaut `backup.sql`) ; ce module ne fournit aucun exemple
de dump, le fichier doit donc être un fichier que vous avez téléchargé.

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
- **Restauration (lue à partir du code, non exécutée sur ce module).** Une sauvegarde ne s'applique qu'à une base de données **vide** ; sur un site contenant des données, l'import s'arrête et ne modifie rien. Effectuez donc un second déploiement avec d'autres `application_name` et `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom du fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis définissez `enable_backup_import = false`.

#### Points de vigilance {#watch-out-for-5}

- Les éléments du coffre sont chiffrés côté client avec la clé maîtresse de chaque utilisateur, de sorte qu'un dump restauré est
  lisible par les mêmes utilisateurs avec les mêmes mots de passe maîtres, mais une restauration dans un déploiement différent
  déconnecte tout le monde, car ce déploiement possède son propre `rsa_key.pem`.
- Activer `enable_backup_import` sans avoir importé le fichier au préalable crée un job d'import
  sans rien à lire, ce qui provoque l'échec de l'apply.
- Sauvegardez vous-même `/data` si les pièces jointes importent : un job cron qui monte le partage (Lab 13) peut
  copier `/data/attachments` vers un bucket.

#### Rétablir {#revert-5}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 30
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer Binary Authorization pour le service, observer ce qu'il fait et ne fait pas, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre depuis le service et ses dépendances associées · observer une vérification au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build lors d'un push · *(externe)* promouvoir une release à travers dev → staging → prod.
**Durée :** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Coût :** nul (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour CI/CD uniquement — un dépôt GitHub que vous contrôlez et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit une installation de l'application Cloud Build GitHub. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur Cloud Build pour des déploiements automatisés lors d'un push sur GitHub. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub pour la CI/CD (ex. 'https://github.com/my-org/my-repo'). |
| `github_token` | `""` | Yes | Jeton d'accès personnel (PAT) GitHub pour la connexion Cloud Build à GitHub. Requis lors du premier apply lorsque enable_cicd_trigger est à true. |
| `github_app_installation_id` | `""` | Yes | Identifiant d'installation (Installation ID) de l'application GitHub Cloud Build. Alternative au PAT pour les dépôts d'organisation. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Configuration avancée du trigger Cloud Build. |
| `enable_cloud_deploy` | `false` | **No** | Bascule la CI/CD vers un pipeline Google Cloud Deploy géré avec des phases de promotion. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Phases de promotion ordonnées pour le pipeline Cloud Deploy. Supprimer une phase de la liste supprime la base de données et les buckets de cette phase. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images sont refusées uniquement lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Binary Authorization (pas de configuration externe) :

```hcl
enable_binary_authorization = true
```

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

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; cela se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière (rollbacks) compris.
- Cloud Deploy constitue un **second chemin de code** : chaque étape possède son propre service, sa propre base de données et ses propres jobs. Un déploiement préconstruit Cloud Deploy met en miroir son image à la manière du chemin direct.
- Le jeton GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données de l'application dans le cadre d'un déploiement.

**Vous allez :** préparer deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils ont s'exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Temps :** 20–30 min · **Coût :** aucun · **Prérequis / configuration externe :** un bucket contenant vos fichiers `.sql` — ce lab utilise le propre bucket `gcs-$SERVICE-data` du module, que Vaultwarden n'utilise pas.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Yes | Nom du bucket GCS contenant les scripts SQL à exécuter. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur root de la base de données. |
| `nfs_instance_name` | `""` | **No** | Nom d'une instance NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base de la VM GCE NFS intégrée (inline) lorsqu'aucun serveur NFS existant n'est trouvé. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**Les deux paramètres NFS de ce groupe** choisissent le serveur NFS dont le partage est monté sur `/data` :
`nfs_instance_name` nomme un serveur existant (vide = découvrir celui que `Services_GCP` a créé),
et `nfs_instance_base_name` est le nom de base du serveur que le module crée en mode intégré (inline) lorsqu'aucun n'est trouvé.
Ne modifiez ni l'un ni l'autre sur un déploiement en cours d'exécution — un serveur différent représente un
`/data` différent et vide, ce qui déconnecte tous les utilisateurs et fait perdre les pièces jointes. Les étapes SQL ci-dessous s'exécutent sur la base de données de Vaultwarden ; gardez vos tables hors du propre schéma de Vaultwarden, qu'il migre lui-même.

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
- `use_root = true` exécute du SQL arbitraire avec les privilèges globaux de l'instance sur une instance **partagée**.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket/chemin ; faites un apply. Supprimez les fichiers préparés : `gcloud storage rm "gs://gcs-$SERVICE-data/sqlscripts/**"`. La table `lab_order` reste dans la base de données.

---


---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Vaultwarden derrière un équilibreur de charge HTTPS global avec un pare-feu
> d'application web, un CDN optionnel et un nom d'hôte doté d'un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et redirige le trafic entrant) · atteindre
Vaultwarden sur un nom d'hôte `nip.io` automatique · prouver que les sondes XSS et d'injection SQL sont bloquées ·
activer le CDN.
**Temps :** 30–45 min (le provisionnement du certificat prend la plus grande part) · **Coût :** oui — une règle de transfert
global, une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration
externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Active le WAF Cloud Armor devant un équilibreur de charge HTTPS global. Recommandé pour Vaultwarden afin de prévenir les attaques par force brute. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR IP autorisées pour l'accès administratif. |
| `application_domains` | `[]` | Yes | Noms de domaine personnalisés pour l'équilibreur de charge Cloud Armor. Requis pour que la variable DOMAIN soit correctement définie (par ex., ['vault.example.com']). |
| `enable_cdn` | `false` | Yes | Active Cloud CDN sur l'équilibreur de charge HTTPS global. Remarque : ne mettez PAS en cache les réponses d'API authentifiées. Uniquement sûr pour les ressources statiques du coffre. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneur sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de 30 fixée par Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneurs peuvent être supprimées. Définissez sur 0 pour désactiver. (ex. : 30) REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage. Cette valeur n'a donc aucun effet dans ce cas — vérifié en conditions réelles : définir 7 jours laisse la politique du dépôt à la valeur de 30 jours de Services_GCP. |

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

# Vaultwarden through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/alive"                          # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/alive?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/alive?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/alive"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles
comprennent votre plage administrative, les règles préconfigurées SQLi/XSS/LFI/RCE et un blocage basé sur le taux, et les deux URL de sonde renvoient **403**.

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `vault.<your-domain>` pointant vers `LB_IP`, puis définissez
  `application_domains = ["vault.<your-domain>"]` et `domain = "https://vault.<your-domain>"`
  (Lab 3). Surveillez le certificat avec
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 est redirigé vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/alive" | grep -i location`.
- Vérifiez les accès au CDN avec `curl -sI "https://$LB_HOST/images/favicon-32x32.png" | grep -i -E "age|cache"` (une ressource web-vault ; le chemin peut varier selon la version de web-vault)
  lors de requêtes répétées.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- Une fois Cloud Armor activé, l'URL `run.app` est fermée : pointez chaque client Bitwarden vers le nom d'hôte de l'équilibreur
  de charge et définissez `domain` sur celui-ci (Lab 3) pour que les propres liens de Vaultwarden correspondent.
- Les règles WAF préconfigurées inspectent les corps de requêtes et les chaînes de requête. Les clients Bitwarden envoient
  des données chiffrées, et la possibilité qu'une règle se déclenche à tort sur du trafic client réel **n'a pas été testée sur
  ce module** — synchronisez un appareil via l'équilibreur de charge et surveillez l'apparition d'erreurs 403 avant de vous y fier.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est actif.
- Ne combinez pas le CDN avec IAP (Lab 5).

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

> **Objectif :** voir où Vaultwarden conserve les fichiers qu'il ne peut pas placer dans la base de données, ajouter un bucket
> et un montage GCS Fuse, et prouver que la clé de session survit à une nouvelle révision.

**Vous allez :** lire le point de montage `/data` et son contenu · ajouter un bucket et un montage GCS Fuse · effectuer un
test d'écriture-redémarrage-lecture sur le point de montage et une vérification de connexion-redémarrage sur `/data`.
**Temps :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK
créent un trousseau de clés KMS et des clés ; elles n'ont pas été testées lors du test de référence.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Détermine si les buckets GCS sont provisionnés. Définissez à false pour ignorer la création de buckets. |
| `storage_buckets` | see `variables.tf` | **No** | Liste des buckets GCS à provisionner. Le bucket 'data' par défaut stocke l'état Terraform et les sauvegardes. |
| `enable_nfs` | `true` | **No** | Monte le volume NFS partagé sur nfs_mount_path. Sa valeur par défaut est TRUE, car DATA_FOLDER correspond à /data et que Vaultwarden y conserve sa clé de signature de session RSA (rsa_key.pem), son jeton administrateur et toutes les PIÈCES JOINTES de fichiers. Sur Cloud Run, rien d'autre ne sauvegarde /data. Par conséquent, si cette option est définie sur false, la clé est régénérée à chaque nouvelle révision et CHAQUE SESSION EXISTANTE EST INVALIDÉE (mesure à l'appui : un jeton renvoyant 200 sur /api/sync renvoyait 401 après un changement de révision). De plus, avec max_instance_count > 1, chaque instance génère sa propre clé, si bien qu'un jeton émis par l'une est rejeté par une autre. Le coffre-fort lui-même se trouve dans Cloud SQL et n'est pas affecté ; ce qui est altéré, c'est la continuité des sessions et la durabilité des pièces jointes. Le NFS constitue ici le stockage d'appoint adéquat (contrairement à Qdrant lors d'un test précédent) : le coffre-fort utilise Postgres, /data ne contient donc aucun fichier de base de données et le verrouillage moins strict de NFS n'a pas d'incidence, tandis qu'un dossier /data PARTAGÉ attribue également la même clé de signature à chaque instance. |
| `nfs_mount_path` | `"/data"` | **No** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Doit être '/data' — c'est-à-dire DATA_FOLDER, l'emplacement où Vaultwarden écrit rsa_key.pem, son jeton administrateur et les pièces jointes. Monter le partage ailleurs laisse ces éléments sur le système de fichiers éphémère du conteneur. (p. ex., '/data') |
| `gcs_volumes` | `[]` | **No** | Buckets GCS montés en tant que volumes de conteneur via GCS Fuse. Utile pour servir les pièces jointes de Vaultwarden à partir de GCS. |
| `manage_storage_kms_iam` | `false` | **No** | Crée et gère des clés CMEK KMS pour le chiffrement des buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **No** | Active le chiffrement CMEK pour les images de conteneur Artifact Registry. |

**Où Vaultwarden conserve ses fichiers.** `DATA_FOLDER` est `/data`, et sur Cloud Run, seul le partage NFS le prend en charge (`enable_nfs = true`, `nfs_mount_path = "/data"`). Il contient `rsa_key.pem` (qui signe chaque session), `attachments/`, `sends/`, `icon_cache/` et `config.json` lorsque vous enregistrez des paramètres depuis la page d'administration. Les deux buckets créés par le module — `gcs-$SERVICE-data` issu de `storage_buckets` et `gcs-$SERVICE-vaultwarden-attachments` issu de la configuration de Vaultwarden — **ne sont pas montés** et Vaultwarden ne dispose d'aucun stockage de bucket propre ; par conséquent, les pièces jointes n'atteignent jamais l'un ou l'autre bucket malgré leur nom. Les buckets et points de montage que vous ajoutez ici sont destinés à votre propre usage, par exemple pour un emplacement d'exportation.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data", location = "" },                    # keep the default bucket
  { name_suffix = "media", storage_class = "STANDARD" },      # a new bucket for the mount
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-media` et déploie une nouvelle révision avec le volume supplémentaire. Comptez environ 3 à 5 minutes. `gcs-$SERVICE-vaultwarden-attachments` provient de la configuration de Vaultwarden, et non de cette liste, il n'est donc pas affecté.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
# expect gcs-$SERVICE-data, gcs-$SERVICE-media, gcs-$SERVICE-vaultwarden-attachments, gcs-$SERVICE-backups
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|server:|path:"
# expect gcs-$SERVICE-media at /mnt/gcs-media, the NFS volume at /data, and /cloudsql
```

**Écriture, redémarrage et lecture sur le point de montage.** Écrivez un objet dans le bucket, forcez une nouvelle révision et confirmez qu'il s'y trouve toujours :

```bash
echo "lab file $(date -u)" | gcloud storage cp - "gs://gcs-$SERVICE-media/lab.txt"
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud storage cat "gs://gcs-$SERVICE-media/lab.txt"     # the same text
```

**Connexion et redémarrage sur `/data`.** Le même changement de révision constitue le véritable test de `/data` : si vous étiez connecté au coffre-fort web avant cette modification, vous l'êtes toujours après, et une pièce jointe que vous avez importée peut toujours être téléchargée. C'est la preuve sur laquelle s'appuie l'enregistrement du 10-09-2026 (un jeton répondant à `200` sur `/api/sync` avant et après une nouvelle révision). La commande **Update** suivante supprime à nouveau `LAB_RESTART` ; cela est sans conséquence.

#### Pour aller plus loin {#explore-further-9}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.
- N'essayez **pas** de déplacer les pièces jointes vers un bucket en en montant un à l'adresse `/data/attachments` : ce chemin n'a jamais été testé, et Cloud Storage FUSE ne procure aucune des sémantiques de fichiers offertes par NFS.

#### Points de vigilance {#watch-out-for-9}

- **Conservez `enable_nfs = true` et `nfs_mount_path = "/data"`.** Si le partage est désactivé ou monté ailleurs, `/data` correspond au propre disque du conteneur : chaque nouvelle révision génère un nouveau `rsa_key.pem` et déconnecte tous les utilisateurs, les pièces jointes disparaissent au redémarrage, et si plusieurs instances sont actives, chacune rejette les sessions des autres. Le coffre-fort lui-même réside dans PostgreSQL et n'est pas perdu — mais ce comportement a été mesuré, et il s'agit de la faille la plus grave du module.
- La suppression d'une entrée de `storage_buckets` entraîne la suppression de ce bucket et de son contenu (`force_destroy` est défini sur true par défaut). Passer la liste **remplace** la valeur par défaut ; veillez donc à réénumérer `data` si vous l'utilisez (ce que fait le Lab 9).

#### Rétablir {#revert-9}

```hcl
storage_buckets = [{ name_suffix = "data", location = "" }]
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-media` et le montage supplémentaire.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** identifier l'identité de la base de données de Vaultwarden, découvrir quels paramètres la désignent réellement et faire pivoter son mot de passe automatiquement sans perturber Vaultwarden.

**Vous allez :** lire le nom de la base de données, l'utilisateur et l'hôte à partir de la révision · confirmer les variables qui sont inertes · activer la rotation automatique du mot de passe et l'exécuter de bout en bout.
**Durée :** 30–40 min · **Coût :** faible (un job de rotation et un petit service répartiteur) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **No** | Moteur de base de données Cloud SQL. Vaultwarden prend en charge MySQL et PostgreSQL. (p. ex., 'MYSQL_8_0', 'POSTGRES_15') |
| `db_name` | `"vaultwarden"` | Yes | Nom de la base de données pour Vaultwarden. (p. ex., 'vaultwarden') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"vaultwarden"` | Yes | Utilisateur de base de données pour Vaultwarden. (p. ex., 'vaultwarden') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | **No** | Longueur du mot de passe de base de données généré. Plage valide : 16–64. (p. ex., 32) AVERTISSEMENT : modifier ce paramètre sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Il régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données contient toujours la précédente, et l'ancienne version est détruite, ce qui rend tout retour arrière impossible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ceci NE CORRESPOND PAS au chemin d'accès de enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de la longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Yes | Déploie la rotation automatisée des mots de passe de base de données via Cloud Run et Eventarc. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après la rotation du mot de passe avant de redémarrer le service Cloud Run. (par ex., 90) |

**`db_name` et `db_user` ne nomment rien.** Le socle crée toujours la base de données et l'utilisateur avec des noms dérivés du nom du service (`$SERVICE`, les tirets devenant des underscores) et les injecte sous les noms `DB_NAME` et `DB_USER` ; le point d'entrée de Vaultwarden construit `DATABASE_URL` à partir de ceux-ci. Laissez ces deux éléments sur leurs valeurs par défaut. Les variables d'alias `DB_*` (`db_host_env_var_name` et les autres) sont des variables de câblage de la plateforme dans ce module (Annexe), et non sur le formulaire ; Vaultwarden n'en a pas besoin.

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
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_NAME|DB_USER|DB_PASSWORD"
```

Attendez-vous à ce que `DB_HOST = /cloudsql/<project>:<region>:<instance>`, `DB_NAME` et `DB_USER` soient égaux au nom du service avec des underscores, et `DB_PASSWORD` en tant que référence de secret.

À présent, effectuez une rotation du mot de passe de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Attendez-vous à une ligne de fin de rotation (rotation-complete), à une nouvelle version `ENABLED` et à la précédente `DISABLED` (conservée pour le retour arrière). Le point d'entrée de Vaultwarden place le mot de passe dans `DATABASE_URL` une seule fois, au démarrage, forcez donc une nouvelle instance (effectuez un **Update** avec une modification inoffensive telle que `environment_variables = { ROTATION_CHECK = "1" }`), puis connectez-vous au coffre-fort web et ouvrez un élément — cela lit la base de données. Vérifiez le journal des révisions pour détecter les erreurs de connexion :

```bash
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100 | grep -i -E "database|connection|authentication"
```

La rotation s'exécute également selon sa propre planification : `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Pour aller plus loin {#explore-further-10}

- Définissez `db_name = "labdb"` et appliquez : aucune base de données `labdb` n'apparaît (`gcloud sql databases list --instance=<instance> --project="$PROJECT"`) et `DB_NAME` reste inchangé.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` rompt la connexion en cas de modification sur un déploiement en cours d'exécution.** Cela écrit un nouveau mot de passe dans Secret Manager alors que la base de données détient toujours l'ancien. Pour rétablir la situation, réexécutez le job de base de données idempotent : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Utilisez `enable_auto_password_rotation` pour modifier les mots de passe.
- **Ne remplacez pas `database_type` par MySQL.** Le job `db-init` basculerait sur MySQL, mais le point d'entrée ne génère toujours qu'une URL `postgresql://`, de sorte que Vaultwarden ne pourrait pas se connecter.
- Conservez `enable_cloudsql_volume = true` (Lab 4) : le point d'entrée attend le répertoire des sockets dans `DB_HOST` ; la branche TCP qu'il possède également n'a pas été utilisée.

#### Rétablir {#revert-10}

Définissez `enable_auto_password_rotation = false` et appliquez. Le job de rotation, le répartiteur, le déclencheur et le compte du rotateur sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret.

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajoutez vos propres jobs uniques et récurrents autour de Vaultwarden sans perdre le job essentiel `db-init` du module.

**Vous allez :** enchaîner votre propre job après le job intégré `db-init` · ajouter un job planifié qui vérifie les réponses de Vaultwarden · exécuter le job planifié à la demande.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Cloud Run exécutés une seule fois lors du déploiement pour l'initialisation. |
| `cron_jobs` | `[]` | Oui | Tâches planifiées récurrentes déployées en tant que jobs Cloud Run. |

Le seul job par défaut du module est `db-init` ; vos propres jobs s'exécutent à côté. Vaultwarden gère sa propre maintenance (puration des éléments corbeille, envois expirés) sur des minuteries internes au sein du service, il n'a donc besoin d'aucun job cron de votre part.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [
  { # your job, chained after db-init
    name = "lab-marker", description = "Prove a chained init job runs"
    image = "alpine:3.19", depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"], args = ["echo 'lab init job ran' && date -u"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "vault-ping", schedule = "17 * * * *", image = "curlimages/curl:8.10.1"
  command = ["/bin/sh", "-c"]
  args = ["curl -fsS -o /dev/null <service-url>/alive && echo vault-ok"]   # paste $SERVICE_URL
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker`, `$SERVICE-vault-ping` et son déclencheur de planificateur (scheduler), et exécute la chaîne d'initialisation dans l'ordre. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "lab init job ran" + a timestamp

gcloud scheduler jobs describe "$SERVICE-vault-ping-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-vault-ping-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-vault-ping\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # vault-ok
```

Attendu : chaque job d'initialisation a réussi dans l'ordre de la chaîne (`lab-marker` s'achève après `db-init`), le planificateur est `ENABLED` avec votre cron, et l'exécution manuelle consigne `vault-ok`.

#### Pour aller plus loin {#explore-further-11}

- Définissez `paused = true` sur l'entrée cron et relancez un apply : le job du planificateur devient `PAUSED`.
- Un job cron avec `mount_nfs = true` voit le partage au chemin de montage du job du socle ; c'est un moyen de copier `/data/attachments` vers un bucket (Lab 7). Non testé sur ce module.

#### Points de vigilance {#watch-out-for-11}

- Les jobs répertoriés dans `initialization_jobs` s'exécutent **en plus** du job intégré `db-init`. Un job portant le même nom **remplace** le job intégré, il doit donc effectuer le même travail.
- `script_path` est relatif au répertoire du module, tel qu'indiqué.
- Les jobs d'initialisation contournent le point d'entrée du conteneur de Vaultwarden ; ce sont des conteneurs simples avec votre commande.
- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Le `db-init` par défaut du module revient ; vos jobs et le déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** comprendre les sondes de Vaultwarden, obtenir un test de disponibilité (uptime check) qui vous alerte, et ajouter votre propre alerte de métrique.

**Vous allez :** lire les sondes en direct · voir quelles variables de sonde sont actives · créer un test de disponibilité sur `/alive` · ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité ; l'instance chaude par défaut y répond déjà) · **Prérequis :** `min_instance_count >= 1` (par défaut) pour le test de disponibilité, et `support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup probe). Vaultwarden démarre rapidement ; un délai initial de 30 s est suffisant. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness probe). |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité Google Cloud Monitoring. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

**Quels paramètres de sonde sont actifs.** `startup_probe` et `liveness_probe` atteignent le service — toutes deux sont des sondes HTTP sur `/alive`, le chemin de santé non authentifié de Vaultwarden (démarrage : délai initial de 30 s, jusqu'à 6 échecs espacés de 10 s ; vivacité : toutes les 30 s). `startup_probe_config` et `health_check_config` (Annexe) ne sont pas utilisées. Le test de disponibilité est désactivé par défaut ; son chemin par défaut est déjà `/alive`.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # Group 4 default: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/alive", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "vault-request-volume"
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
  | grep -E "startupProbe|livenessProbe|httpGet|path:|periodSeconds|failureThreshold"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : `startupProbe` et `livenessProbe` avec `httpGet` sur `/alive` ; un test de disponibilité `$SERVICE-uptime-check` sur `/alive` ciblant l'hôte du service (ou le nom d'hôte de l'équilibreur de charge si le Lab 10 est appliqué) ; une politique `$SERVICE-vault-request-volume`. Dans la console, **Monitoring → Uptime checks** (Tests de disponibilité) indique que le test réussit depuis plusieurs régions en quelques minutes.

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et réappliquez : le test de disponibilité est supprimé. C'est voulu — un
  test ciblant un service passant à zéro instance signalera soit qu'il est hors service pendant son sommeil, soit le maintiendra chaud
  et le facturera discrètement comme toujours actif.
- Modifiez `startup_probe_config` et observez l'absence de modification sur la révision — ce qui confirme quels champs
  sont actifs.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin.
- `/alive` répond alors que la base de données est injoignable ; associez le test de disponibilité à une alerte sur les réponses 5xx si vous souhaitez détecter une connexion de base de données interrompue.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/alive" }
alert_policies      = []
```

---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** confirmer que Redis est désactivé pour Vaultwarden, et voir ce que le module injecterait si vous l'activiez.

**Vous allez :** lire les variables Redis (absentes) · activer Redis et lire ce qui est injecté · définir `redis_auth` et observer ce qui est ajouté et ce qui est supprimé.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la VM NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | **Non** | Active la connectivité Redis. Vaultwarden n'utilise pas Redis nativement, mais cela peut être activé pour une utilisation future ou des intégrations personnalisées. |
| `redis_host` | `""` | Oui | Nom d'hôte ou IP du serveur Redis. (par ex., '10.0.0.5') |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis. (par ex., '6379') |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si non requis. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se trouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

**Vaultwarden n'a pas de client Redis.** `enable_redis` prend la valeur par défaut `false` et rien dans la configuration de Vaultwarden ne lit `REDIS_*`. L'activer ajoute uniquement des variables d'environnement que Vaultwarden ignore — ce qui fait de ce module un endroit sûr pour observer la logique d'injection du socle, et rien de plus.

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true
redis_port   = "6380"                     # changes only what is injected; it does not reconfigure Redis
redis_auth   = "lab-redis-secret"         # injected as a SECRET; REDIS_URL is withdrawn
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour (Update)**. Crée le secret d'authentification Redis et une nouvelle révision (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

Lisez les variables avant et après :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 REDIS
```

| `redis_auth` | Injecté |
|---|---|
| `""` (référence) | `REDIS_HOST` = IP de la VM NFS, `REDIS_PORT` = 6379, `REDIS_URL` = `redis://<ip>:6379` |
| défini | `REDIS_HOST`, `REDIS_PORT` = 6380, `REDIS_AUTH` en tant que référence de secret — **pas de `REDIS_URL`** |

`REDIS_HOST` est égal à `NFS_SERVER_IP` lorsque `redis_host` est vide — vérifiez les deux dans la même sortie.

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = true`, `redis_host = ""` et `enable_nfs = false` dans un projet sans serveur NFS détectable : le plan échoue, car il n'y a pas d'hôte sur lequel se replier.

#### Points de vigilance {#watch-out-for-13}

- Une application qui ne lit que `REDIS_URL` perd sa configuration Redis dès que vous définissez `redis_auth` ; une telle application doit construire l'URL elle-même à partir de `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH`.
- `redis_port` et `redis_auth` décrivent le serveur ; ils ne le modifient pas. Les configurer de manière erronée génère une application qui ne peut pas se connecter tandis que le déploiement réussit.
- Définissez `enable_redis = false` pour les applications qui n'utilisent pas Redis — Vaultwarden en fait partie.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
redis_port   = "6379"
redis_auth   = ""
```

`REDIS_URL` revient et le secret d'authentification est supprimé.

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
| `enable_audit_logging` | `false` | **No** | Active les Cloud Audit Logs détaillés pour tous les services GCP du projet. |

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

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision
   immuable ; le trafic bascule vers la plus récente révision saine) :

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

8. **Attention aux quotas régionaux.** Un service "always-on" (toujours actif) mobilise le quota de processeur Cloud Run 24h/24 et 7j/7. Réduisez l'échelle avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro instance tout en continuant à rapporter `Ready`.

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
- **Erreurs de connexion à la base de données :** vérifiez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply qui a touché `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. La ligne `pg_hba.conf … no encryption` qui suit est une nouvelle tentative sans SSL de psql, et non un problème TLS.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Si vous avez fourni `initialization_jobs` sans `db-init`, la configuration de la base de données ne s'exécute plus.
- **L'application a perdu son URL Redis :** le paramétrage de `redis_auth` supprime `REDIS_URL` (Lab 21).
- **Test de disponibilité en échec sur un service sain :** il sonde `/healthz` via le frontal ; utilisez un chemin desservi par l'application (Lab 14). Aucun test de disponibilité du tout : le service passe à zéro instance.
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
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 8 | L'attestateur Binary Authorization / la clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 9 | Fichiers locaux `01-create.sql` / `02-insert.sql` (les copies du bucket partent avec le bucket) | supprimer localement |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete**.

---

### Remarques spécifiques à Vaultwarden pour les tâches 3 à 6 {#vaultwarden-specific-notes-for-tasks-36}

- **Mise à niveau de Vaultwarden.** Épinglez `application_version` sur un tag `vaultwarden/server` (lab 3).
  L'image est re-buildée à partir de ce tag et Vaultwarden migre son schéma lors du premier démarrage
  de la nouvelle révision. Effectuez d'abord une sauvegarde (lab 7) : le retour arrière (rollback) d'une révision n'annule pas
  une migration.
- **Tout le monde a été déconnecté après un déploiement.** `/data` ne se trouve pas sur le partage NFS partagé. Vérifiez les
  points de montage de la révision (tâche 2, étape 2) : `/data` doit être un volume NFS. Restaurez `enable_nfs = true`
  et `nfs_mount_path = "/data"` (lab 11).
- **La révision ne devient jamais prête (ready).** Lisez d'abord les logs de la révision. Une erreur de base de données signifie généralement
  que le job `db-init` ne s'est pas exécuté ou que le mot de passe a divergé (relancez `$SERVICE-db-create`). Une erreur
  indiquant que `DOMAIN` doit contenir le protocole signifie que `domain` a été fourni sans `https://` et que le
  point d'entrée (entrypoint) ne s'est pas exécuté — vérifiez que `container_image_source` est toujours `custom`.
- **Personne ne peut s'inscrire.** C'est le comportement par défaut (tâche 2, étape 3) : utilisez la page d'administration avec un
  secret `ADMIN_TOKEN` ou ouvrez brièvement `signups_allowed`.
- **Les applications Bitwarden ne peuvent pas joindre le serveur.** Si le lab 5 (IAP ou ingress interne) ou le lab 10
  (Cloud Armor) est appliqué, les appareils doivent utiliser une URL qu'ils peuvent joindre sans connexion Google.
- **Suppression (Tear-down).** La suppression du déploiement supprime la base de données Vaultwarden — tous les comptes et éléments
  de coffre-fort —, ainsi que le répertoire NFS du module contenant les pièces jointes. Assurez-vous que les utilisateurs ont exporté
  leurs coffres-forts et effectuez d'abord un export de la base de données (lab 7). Supprimez le
  secret `vaultwarden-admin-token` que vous avez créé vous-même :
  `gcloud secrets delete vaultwarden-admin-token --project="$PROJECT"`.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objet du module. Utilisé pour la documentation et l'affichage dans l'interface. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant vers la documentation externe de ce module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | `75` | **Non** | Nombre de crédits de plateforme consommés lorsque ce module est déployé. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Applique une vérification du solde des crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources. (ex. : 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `backup_uri` | `""` | **Non** | Non utilisé : l'import lit backup_file, un nom de fichier brut dans le bucket de sauvegardes. Modifier cette valeur ne change rien ; elle est conservée pour que les configurations existantes puissent toujours être analysées. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour Binary Authorization. Non référencé — à des fins de documentation uniquement. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**adresse IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver. Définissez sur 0 pour désactiver le nettoyage. Non référencé. |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR intégrés au pod (in-pod), ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des services additionnels (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole non HTTP/loopback que la communication de service à service de Cloud Run ne peut pas transporter, par exemple une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (entrée) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) à l'emplacement nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Yes | Services Cloud Run séparés nommés `$SERVICE-<name>`. Leur URL est injectée dans le conteneur principal sous la forme `<NAME>_URL` (ou `output_env_var_name`). L'entrée par défaut est interne uniquement. |
| `application_database_name` | `"crappdb"` | Yes | **Inerte.** La base de données est toujours nommée d'après `$SERVICE` (les tirets sont remplacés par des underscores). |
| `application_database_user` | `"crappuser"` | Yes | **Inerte.** L'utilisateur est toujours nommé d'après `$SERVICE`. |
| `application_description` | voir `variables.tf` | Yes | Description enregistrée sur le service Cloud Run. |
| `application_display_name` | `"App_CloudRun Application"` | Yes | Nom lisible par l'humain pour l'UI de la plateforme et les tableaux de bord. |
| `container_build_config` | see `variables.tf` | Oui | Chemin/contenu du Dockerfile, contexte, `build_args`, référentiel cible, `base_image` pour le build personnalisé. |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Oui | Identique à ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. |
| `health_check_config` | voir `variables.tf` | Yes | Sonde de vivacité ; redémarre le conteneur après `failure_threshold` (3) échecs toutes les `period_seconds` (30) secondes. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend l'exécution d'un job d'initialisation ou de configuration de base de données avant d'abandonner. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai maximal externe du build. Définissez cette valeur au moins sur les durées de timeout du job multipliées par (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Oui | ID des secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Définis par les modules d'application dont les hooks de post-installation réécrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après l'approvisionnement. Nécessite enable_mysql_plugins = true et un database_type de type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de la robustesse des mots de passe). Vérifiez la disponibilité des plugins pour votre version spécifique de MySQL dans Cloud SQL avant l'activation. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) lors d'un appel depuis un module wrapper, et non directement de cette variable. Le paramétrage de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `network_name` | `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume utilisé sur la révision. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après l'approvisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type de type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) lors d'un appel depuis un module wrapper, et non directement de cette variable. Le paramétrage de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR du sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **Non** | Cible une instance spécifique au lieu d'effectuer une découverte. |
| `startup_probe_config` | voir `variables.tf` | Yes | Porte d'accès avant qu'une instance ne reçoive du trafic. Champs : `type` (HTTP/TCP), `path`, `initial_delay_seconds` (10), `timeout_seconds` (5), `period_seconds` (10), `failure_threshold` (10). |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Ajoutez des destinataires d'alertes et des labels de coût, et exécutez Vaultwarden avec son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Application Identity | Épinglez `application_version`, attribuez à Vaultwarden son `domain` public et contrôlez l'inscription ainsi que le coffre-fort web |
| Lab 4 — Runtime & Scaling | Dimensionnez le CPU et la mémoire, conservez la clé de session partagée entre les révisions et répartissez le trafic entre les révisions |
| Lab 5 — Ingress, VPC & IAP | Contrôlez qui peut accéder à l'URL `run.app` et placez une connexion Google devant le coffre-fort et sa page d'administration |
| Lab 6 — Environment Variables & Secrets | Injectez des variables d'environnement en clair et issues de Secret Manager (y compris le `ADMIN_TOKEN` de Vaultwarden), observez le déplacement d'une variable nommée avec des identifiants vers Secret Manager, et étiquetez/annotez le service |
| Lab 7 — Sauvegarde et maintenance | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et identifier le fichier réellement lu lors d'une restauration |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Préparer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données de l'application |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Placez Vaultwarden derrière un load balancer HTTPS global, un WAF et un CDN, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage & NFS | Découvrez où résident la clé de session et les pièces jointes de Vaultwarden, ajoutez un bucket et un point de montage GCS Fuse, et prouvez que la clé de session survit à une nouvelle révision |
| Lab 12 — Database Backend | Trouvez la base de données de Vaultwarden et ses identifiants, découvrez quels paramètres les nomment réellement et exécutez une rotation automatique des mots de passe de bout en bout |
| Lab 13 — Jobs & Scheduled Tasks | Ajoutez votre propre job d'initialisation chaîné et un job planifié qui vérifie les réponses de Vaultwarden |
| Lab 14 — Observability & Health | Lisez les sondes `/alive` de Vaultwarden, créez un test de disponibilité et une règle d'alerte personnalisée |
| Lab 21 — Redis Cache | Prouvez que Redis est désactivé pour Vaultwarden et découvrez ce que son activation injecterait (Vaultwarden n'a pas de client Redis) |
| Lab 22 — VPC Service Controls et journaux d'audit | Activer les journaux d'audit détaillés, tenter de configurer un périmètre VPC-SC et vérifier s'il a réellement été créé |
