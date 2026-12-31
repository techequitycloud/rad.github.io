---
title: "TechnitiumDNS sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez TechnitiumDNS sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/TechnitiumDNS_CloudRun.md @ ce7fdd13 sha256:dd1625458728 -->

# TechnitiumDNS sur Cloud Run — Guide de lab {#technitiumdns-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/TechnitiumDNS_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 20 à 30 minutes (il n'y a pas de build d'image ni de base de données à attendre) ; chaque lab de fonctionnalité 20 à 40 minutes ; l'ensemble des labs de bout en bout environ 6 à 7 heures.

Technitium DNS Server est un serveur DNS autorisatif et récursif open source, autohébergé, doté d'une console d'administration Web et d'une API REST pour la gestion des zones, des enregistrements, des listes de blocage et des forwarders. Le module **TechnitiumDNS sur Cloud Run** déploie l'image officielle pré-assemblée `technitium/dns-server:<application_version>` (tag par défaut `latest`, copiée dans l'Artifact Registry du projet par l'étape de mise en miroir des images ; il n'y a pas de build Cloud Build) en tant que service Cloud Run v2 (gen2, 1 vCPU / 512 MiB, CPU basé sur les requêtes) écoutant sur le port **5380**, effectuant une mise à l'échelle entre zéro et une instance. Il n'y a **pas de base de données** (`database_type = "NONE"`) : Technitium conserve ses zones, ses paramètres, son compte administrateur et ses journaux sous forme de fichiers plats dans `/etc/dns`, et le module monte un bucket Cloud Storage, `gcs-$SERVICE-config`, sur `/etc/dns` via **GCS Fuse** afin qu'ils survivent à une nouvelle révision. La configuration de l'application TechnitiumDNS définit `DNS_SERVER_WEB_SERVICE_HTTP_PORT =
5380` et `DNS_SERVER_LOG_FOLDER_PATH = /etc/dns/logs`, et crée un secret, un mot de passe administrateur généré de 24 caractères injecté sous le nom de `DNS_SERVER_ADMIN_PASSWORD`, que Technitium applique uniquement lors de son tout premier démarrage pour créer le compte `admin`. Tout le reste — réseau, jobs, sécurité et surveillance — provient du socle App_CloudRun.

> **Ce déploiement ne sert pas de requêtes DNS.** Un serveur DNS répond aux requêtes sur le port 53 (UDP et TCP).
> Cloud Run n'accepte que les requêtes HTTP(S) sur un seul port de conteneur, de sorte qu'aucun client DNS ne peut jamais atteindre ce service, quoi que vous configuriez. Ce que vous obtenez, c'est **la console d'administration Web et l'API REST** de Technitium sur le port 5380 : vous pouvez créer et modifier des zones, des enregistrements, des listes de blocage et des paramètres, mais aucun appareil ne peut utiliser le service comme résolveur. Le service DNS-over-HTTPS optionnel de Technitium est un écouteur distinct que ce module n'active ni n'expose ; il n'a pas été testé.

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités DNS de Technitium. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Base (tâches 1 à 2).** Déployez une base de référence avec les valeurs par défaut et vérifiez-la, y compris la première connexion en tant que `admin` et une zone qui survit à une nouvelle révision. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son temps, son coût et ses prérequis, puis vous guide à travers les étapes de configuration, d'apply, de vérification, d'exploration et de retour arrière. Deux groupes (SQL personnalisé, base de données) n'ont aucune action à effectuer car il n'y a pas de base de données ; leurs labs expliquent pourquoi et montrent les sécurités. Le groupe de sauvegarde copie le bucket de Technitium au lieu d'une base de données.
- **Partie 3 — Exploiter, observer, dépanner, supprimer (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements antérieurs de ce catalogue. Toutes les étapes n'ont pas été réexécutées sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer TechnitiumDNS avec les valeurs par défaut, se connecter à la console en tant que `admin` et trouver chaque ressource créée | 20 à 30 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des étiquettes de coût, et exécuter TechnitiumDNS sous son propre compte de service au lieu de celui partagé par le locataire | 20 à 25 min | Non | Clôture uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage/la description de l'application, épingler `application_version` à un tag exact et tracer la nouvelle révision générée | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le CPU/la mémoire, maintenir une instance chaude, lire les paramètres de l'image pré-assemblée et comprendre pourquoi une instance est la limite maximale | 25 à 35 min | Faible (uniquement pendant qu'une instance est maintenue chaude) | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app`, placer la connexion Google devant la console d'administration et accorder un rôle supplémentaire au compte de service | 15 à 30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et dans Secret Manager, observer le déplacement automatique d'une variable nommée comme un identifiant vers Secret Manager, et étiqueter/annoter le service | 20 à 30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Voir ce que la sauvegarde planifiée copie lorsqu'il n'y a pas de base de données, et comment copier le contenu de `/etc/dns` hors de son bucket Technitium | 10 min | Non | Aucune |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + token ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Comprendre pourquoi les scripts SQL personnalisés sont refusés sur TechnitiumDNS et à quoi servent les champs de nommage NFS | 5 min | Non | Aucune |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS global, un WAF et un CDN devant la console d'administration, sur un domaine nip.io ou personnalisé | 30 à 45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS sous votre contrôle |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Relire le montage GCS Fuse `/etc/dns`, ajouter un bucket et un second montage, et prouver qu'une zone survit à une nouvelle révision | 25 min | Faible | Options CMEK : un anneau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Comprendre la configuration "sans base de données" de TechnitiumDNS, les champs de base de données inactifs ici et les vérifications au moment du plan | 10 min | Non | Aucune |
| [Lab 13](#lab-13--cron-jobs-additional-services--sidecars-group-13) | 13 | Ajouter des jobs d'initialisation chaînés, un job planifié qui lit le bucket `/etc/dns` et un service Cloud Run complémentaire | 30 à 40 min | Faible | Aucune |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lire les sondes de TechnitiumDNS, voir quels champs de sonde sont actifs, et ajouter un test de disponibilité et une alerte personnalisée | 20 min | Faible (nécessite une instance chaude) | Aucune |
| [Lab 15](#lab-15--access--networking-group-15) | 15 | Épingler le réseau VPC par son nom au lieu de vous fier à la découverte | 10 min | Non | Aucune |
| [Lab 16](#lab-16--redis-cache-group-16) | 16 | Voir ce que le module injecte lorsque Redis est activé — sur une application qui ne l'utilise pas | 10 min | Non | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20 à 30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer TechnitiumDNS depuis la plateforme RAD, vous connecter à sa console en tant que `admin` et localiser chaque
  ressource qu'il provisionne.
- Expliquer ce que ce déploiement peut et ne peut pas faire sur Cloud Run (une console d'administration et une API REST,
  pas un résolveur DNS) et où résident ses zones et ses paramètres.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en
  consultant le service, le job, le bucket, le secret ou la règle déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Artifact Registry et les comptes de service
  partagés dont ce module dépend). Vous n'avez pas besoin de déployer cela vous-même
  au préalable — la plateforme détecte automatiquement s'il existe déjà dans le
  projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres — y compris l'ensemble des éléments des labs de fonctionnalités — se modifient ensuite à l'aide du bouton **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre station de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La tâche 1 ajoute `SERVICE`, `SERVICE_URL` et `ADMIN_SECRET`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Update avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les paramètres indiqués par le lab et validez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms des variables.
- **Mises à jour sans risque vs autres.** Les champs signalés comme sûrs pour la mise à jour (colonne **Update-safe** du tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Étape 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant qu'elle n'est pas désactivée.
- **Le rejet au moment du plan est attendu et instructif.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de sécurité qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis effectuez un **Revert** avant de commencer le lab suivant — sauf si un lab indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent présents, sauf si vous donnez à une entrée le même nom.
- **Vérifier en relisant l'objet déployé.** Un apply réussi (vert) prouve seulement que Terraform est arrivé à terme. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la règle en direct, ou teste l'endpoint. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'étaient appliqués correctement mais n'avaient eu aucun effet ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'annexe [Appendice — Variables de câblage de la plateforme (groupe 0)](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **TechnitiumDNS (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel (**Conversational Assistant**) si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme crée le secret du mot de passe administrateur et le bucket `config`, copie l'image
   `technitium/dns-server` dans Artifact Registry et démarre le service avec le bucket
   monté sur `/etc/dns`. Il n'y a pas de build d'image, pas de base de données et pas de job d'initialisation, de sorte qu'un
   premier déploiement dans un projet qui dispose déjà de Services_GCP ne prend que quelques minutes ; un projet
   nécessitant Services_GCP au préalable prend plus de temps.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent
   de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~technitiumdns" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~technitiumdns-admin-password" --format="value(name.basename())" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL   (admin console only, not a DNS resolver)"
   echo "Admin secret: $ADMIN_SECRET"
   ```

   Le secret est nommé d'après le tenant et l'application
   (`secret-<tenant><hash>-technitiumdns-admin-password`), et non d'après le service, c'est pourquoi le
   filtre effectue une correspondance sur `technitiumdns-admin-password`.

La ligne de base avec les valeurs par défaut : 1 vCPU / 512 Mo, processeur basé sur les requêtes, `min_instance_count = 0`
(mise à l'échelle à zéro) et `max_instance_count = 1`, gen2, trafic public entrant, pas de base de données
(`database_type = "NONE"`), pas de NFS, pas de Redis, un secret et deux buckets : `gcs-$SERVICE-config`
(ajouté par la configuration de TechnitiumDNS et monté sur `/etc/dns`) et `gcs-$SERVICE-backups`
(toujours créé par le socle).

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | ID du projet GCP dans lequel toutes les ressources du module sont déployées. (par ex., 'my-project-123') |
| `tenant_id` | `"demo"` | **Non** | Identifiant du tenant utilisé pour nommer les ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par ex., prod, dev, t1) — la limite est fixée par la contrainte GCP de 30 caractères maximum pour l'ID de compte de service. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par ex., 'us-central1'). |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Vérifiez que la console répond. Technitium sert sa page de console sur `/` sans
   authentification, de sorte que les sondes et cette vérification obtiennent un code 200 :

   ```bash
   curl -s -o /dev/null -w "%{http_code} %{size_download}\n" "$SERVICE_URL/"
   curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
   ```

   Attendez-vous à `200` avec un corps volumineux et `<title>Technitium DNS Server</title>`. *C'est ce que l'enregistrement
   de test du 15/09/2026 a mesuré sur ce module ; la ligne de base du 18/08/2026 a enregistré la configuration par défaut comme PASS (réussi).* Le
   service s'échelonnant à zéro, la première requête après une période d'inactivité attend un démarrage à froid (cold start).

2. Vérifiez le câblage de démarrage :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; c=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]; \
   print([p['containerPort'] for p in c.get('ports', [])]); \
   print([(m['name'], m['mountPath']) for m in c.get('volumeMounts', [])]); \
   print({e['name']: e.get('value', '<secret>') for e in c['env'] if e['name'].startswith('DNS_SERVER')})"
   ```

   Attendu : port `5380` ; un volume monté sur `/etc/dns` ; `DNS_SERVER_WEB_SERVICE_HTTP_PORT = 5380`,
   `DNS_SERVER_LOG_FOLDER_PATH = /etc/dns/logs` et `DNS_SERVER_ADMIN_PASSWORD = <secret>`.

3. Lisez le mot de passe administrateur et connectez-vous :

   ```bash
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Ouvrez `$SERVICE_URL` dans un navigateur et connectez-vous en tant que **`admin`** avec ce mot de passe. Le mot de passe est
   appliqué **uniquement lors du premier démarrage**, lorsque `/etc/dns` ne contient pas encore de compte ; ensuite, le
   compte réside dans le bucket. Modifier le mot de passe dans la console est le seul moyen de le renouveler
   — une nouvelle version de secret est ignorée par une installation en cours d'exécution. Modifiez-le dès maintenant si d'autres personnes peuvent lire
   le secret.

4. Prouvez que le stockage de la zone persiste — la même vérification que celle effectuée par l'enregistrement du 15/09/2026. Connectez-vous via
   l'API REST, créez une zone et un enregistrement (les chemins `/api/...` correspondent à l'API propre de Technitium) :

   ```bash
   PASS=$(gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT")
   TOKEN=$(curl -s "$SERVICE_URL/api/user/login?user=admin&pass=$PASS" \
     | python3 -c "import json,sys; print(json.load(sys.stdin)['token'])")
   curl -s "$SERVICE_URL/api/zones/create?token=$TOKEN&zone=lab.test&type=Primary"
   curl -s "$SERVICE_URL/api/zones/records/add?token=$TOKEN&domain=www.lab.test&zone=lab.test&type=A&ipAddress=10.0.0.10"
   gcloud storage ls -r "gs://gcs-$SERVICE-config/" | head -20     # zones/ and the config files
   ```

   Forcez ensuite une nouvelle révision et relisez la zone après une nouvelle connexion :

   ```bash
   gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --update-env-vars=LAB_RESTART="$(date +%s)"
   TOKEN=$(curl -s "$SERVICE_URL/api/user/login?user=admin&pass=$PASS" \
     | python3 -c "import json,sys; print(json.load(sys.stdin)['token'])")
   curl -s "$SERVICE_URL/api/zones/records/get?token=$TOKEN&domain=www.lab.test&zone=lab.test"
   ```

   L'enregistrement est toujours présent. Vérifier la connexion **et** la zone simultanément est important : un volume perdu
   ferait démarrer à Technitium un nouveau `admin` avec le même secret, de sorte que la connexion seule
   continuerait de fonctionner alors que les zones auraient disparu. (La prochaine mise à jour (**Update**) supprime `LAB_RESTART` ; cela est
   sans conséquence.) *L'enregistrement du 15/09/2026 a mesuré exactement cela lors d'une nouvelle révision forcée.*

5. N'oubliez pas : **aucun client ne peut résoudre de noms par rapport à ce déploiement.** La zone que vous avez créée n'est
   servie nulle part ; seuls la console et l'API sont accessibles.

Ce que la ligne de base a provisionné, en un coup d'œil :

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"   # $SERVICE-files-export (the backup job, Lab 7)
gcloud secrets list --project="$PROJECT" --filter="name~technitiumdns" --format="value(name.basename())"                           # the admin password
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"                                   # config, backups
```

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le rapport des coûts et exécuter
> TechnitiumDNS sous son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des libellés · basculer l'identité d'exécution vers un compte de service dédié · découvrir comment fonctionne la barrière de refus IAM optionnelle et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Durée :** 20 à 25 min · **Coût :** nul · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — le seul propriétaire d'un projet ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Adresses e-mail des utilisateurs auxquels l'accès IAM au projet a été accordé et qui ont été ajoutés en tant que destinataires pour les alertes de surveillance. (ex. : ['admin@example.com']) |
| `resource_labels` | `{}` | Yes | Libellés clé-valeur appliqués à toutes les ressources créées par ce module. (ex. : &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **No** | Exécuter cette application sous son PROPRE compte de service (cet ID de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé du locataire cloudrun-sa-&lt;tenant>. Le compte dédié n'obtient que les rôles réseau, client Cloud SQL et de journalisation à l'échelle du projet, ainsi que l'accès aux propres secrets, buckets et jobs de cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et que celles-ci ne peuvent pas lire les siens. Utilisez-le pour toute application qui exécute des instructions influencées par des entrées non sécurisées, comme un agent IA. Si le champ est vide, le compte partagé est conservé. Modifier un déploiement en cours d'exécution peut perturber une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **No** | Isole cette application au sein d'un projet partagé : ses secrets, ses buckets, son service et ses jobs sont étiquetés, et une politique de refus IAM ne permet qu'à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé du locataire perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Adresses e-mail des personnes qui peuvent toujours accéder aux ressources cloisonnées de cette application lorsque fence_enabled est activé : la personne qui la déploie et les administrateurs de secours (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "network" } # lowercase keys/values
dedicated_service_account_id = "technitiumdns-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles liaisons IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois politiques d'alerte, à des modifications de libellés sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: technitiumdns-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~technitiumdns-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-config" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# TechnitiumDNS still works under the new identity (admin secret and config bucket reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200
```

Connectez-vous à nouveau (tâche 2, étape 4) : la zone que vous avez créée est toujours répertoriée, ce qui prouve que la nouvelle identité peut lire le bucket `config`.

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé du locataire : répertoriez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de toutes les applications du locataire ; le compte dédié est limité aux secrets de cette application, de sorte qu'il ne peut pas lire les identifiants d'une autre application.
- Lisez la politique IAM du secret administrateur pour voir l'attribution propre à ce secret :
  `gcloud secrets get-iam-policy "$ADMIN_SECRET" --project="$PROJECT"`.
- **Barrière (procédure pas à pas en lecture seule si vous ne disposez pas des rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les autorisations de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, **l'opération échoue au moment du plan** avec un message indiquant l'autorisation manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réassigne chaque job et le service ; effectuez cette opération pendant une période creuse. Effacer ce paramètre replace TechnitiumDNS sur le compte partagé. La nouvelle identité a également besoin du bucket `config` ; si elle ne pouvait pas y accéder, `/etc/dns` ne serait pas monté et la révision ne démarrerait pas.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (il est limité à l'application) ; le compte partagé du locataire ne l'est pas.
- `support_users` sont de véritables attributions IAM sur le projet, et non de simples destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

La réversion du compte crée une nouvelle révision s'exécutant sous le compte partagé ; le compte dédié est supprimé par le apply.

*Compte de service dédié vérifié sur `Odoo_CloudRun` ; la barrière n'y a pas non plus été testée (elle nécessite des rôles d'organisation) ; non réexécuté sur TechnitiumDNS.*

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et la version de l'application, et suivre le changement de version jusqu'à une nouvelle image et une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · épingler `application_version` à un tag exact et observer le déploiement d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Durée :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"technitiumdns"` | **No** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le référentiel Artifact Registry et les secrets Secret Manager. (ex. : 'technitiumdns', 'technitiumdns-internal') |
| `application_display_name` | `"TechnitiumDNS"` | Yes | Nom convivial (lisible par l'homme) de l'application. Affiché dans l'interface utilisateur de la plateforme et dans la console Cloud Run. (ex. : 'TechnitiumDNS', 'TechnitiumDNS Internal') |
| `application_description` | voir `variables.tf` | Yes | Brève description de l'objectif de l'application. (ex. : 'Console d'administration du serveur DNS Technitium sur Cloud Run') |
| `application_version` | `"latest"` | Yes | Tag de version appliqué à l'image de conteneur. Utilisez un tag préfixé par « v » (ex. : 'latest', 'v2.11.0'). |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "TechnitiumDNS (lab)"                 # free text
application_description  = "Technitium DNS admin console - lab"   # becomes the Cloud Run service description
application_version      = "<an exact technitium/dns-server tag from Docker Hub>"   # default "latest"
```

**Ce que font les champs TechnitiumDNS de ce groupe :**

- `application_display_name` est le nom affiché sur la plateforme et sur le tableau de bord de surveillance.
- `application_description` est transmis à la configuration de l'application TechnitiumDNS, et le socle utilise cette valeur comme description du service Cloud Run.
- `application_version` est le tag de l'image préconstruite `technitium/dns-server`. Il n'y a pas de build : le socle met en miroir `technitium/dns-server:<application_version>` dans Artifact Registry et le déploie. Copiez le tag exact depuis Docker Hub ; l'exemple dans la description du tableau (`v2.11.0`) n'est pas une version de Technitium.
- `application_name` (`technitiumdns`) est la base de chaque nom de ressource — voir *Watch out for*.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mettez à jour** avec le mode avancé. Un changement de version met en miroir le nouveau tag (en une ou deux minutes) et crée une nouvelle révision ; la description met à jour le service en place. Les zones et les paramètres se trouvent dans le bucket `config`, et non dans le conteneur, de sorte qu'une nouvelle révision les conserve.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(description,spec.template.spec.containers[0].image)"
# Technitium DNS admin console - lab   …/technitium/dns-server:<your tag> (or its digest)
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
```

Connectez-vous ensuite : vos zones sont toujours répertoriées, et le tableau de bord de la console affiche la version de Technitium en cours d'exécution. *Changement de version et nouvelle révision vérifiés sur `App_CloudRun` ; image préconstruite vérifiée sur la page d'accueil (exécuté le 18/11/2026 à titre d'exemple) ; non réexécuté sur TechnitiumDNS.*

#### Pour aller plus loin {#explore-further-1}

- Avec la valeur par défaut `latest`, le tag n'indique pas ce qui s'exécute. Lisez plutôt le condensé (digest) de l'image à partir de la révision :
  `gcloud run revisions describe <revision> --project="$PROJECT" --region="$REGION" --format="value(status.imageDigest)"`.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ni `tenant_id`) après le premier déploiement**, même si le formulaire n'émet aucun avertissement. Les deux sont intégrés dans chaque nom de ressource ; toute modification crée un service, des buckets et un secret entièrement nouveaux, tout en rendant orphelins ou en détruisant les anciens — y compris `gcs-$SERVICE-config`, qui contient toutes les zones et le compte administrateur.
- `application_name` plus `tenant_id` doivent respecter la limite de nommage de 63 caractères — une vérification au moment du plan rejette les noms trop longs.
- Un tag qui n'existe pas provoque l'échec de l'étape de mise en miroir ; le service conserve sa révision précédente.
- Revenir à une ancienne version après une mise à niveau n'a pas été testé ; copiez d'abord le bucket `config` (Lab 7).

#### Rétablir {#revert-1}

```hcl
application_display_name = "TechnitiumDNS"
application_version      = "latest"
# application_description: restore the default shown in variables.tf
```

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner le conteneur de TechnitiumDNS, choisir entre la mise à l'échelle à zéro (scale-to-zero) et une instance chaude (warm instance), et comprendre comment l'image préconstruite est récupérée.

**Vous allez :** augmenter le CPU et la mémoire et garder une instance chaude · étiqueter (label) et annoter le service · lire le commutateur de source d'image et les paramètres de build inactifs · comprendre pourquoi une seule instance constitue la limite.
**Temps :** 25–35 min · **Coût :** faible — uniquement tant que `min_instance_count = 1` maintient une instance chaude · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner l'infrastructure sous-jacente sans déployer le conteneur TechnitiumDNS. |
| `container_image_source` | `"prebuilt"` | **Non** | Détermine la source de l'image de conteneur. Par défaut, 'prebuilt' (préconstruite) — l'image officielle technitium/dns-server fonctionne sans modification avec la configuration par variables d'environnement, aucun wrapper Cloud Build personnalisé n'est donc nécessaire. 'custom' est accepté pour la compatibilité ascendante (par exemple pour compiler une variante avec des listes de blocage intégrées), mais ce module ne fournit aucun Dockerfile par défaut. |
| `container_image` | `"technitium/dns-server"` | Oui | URI complet de l'image de conteneur à déployer. Par défaut, l'image officielle du serveur DNS Technitium provenant de Docker Hub. À remplacer pour utiliser une image personnalisée ou une copie mise en miroir (par exemple, 'us-docker.pkg.dev/my-project/my-repo/technitiumdns:latest'). |
| `container_build_config` | voir `variables.tf` | Oui | Configuration de build pour Cloud Build lorsque container_image_source est défini sur 'custom'. Non utilisé par la source par défaut 'prebuilt'. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", context_path = ".", build_args = &#123;}, artifact_repo_name = "" &#125;. |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image de conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux (rate limits) de GitHub Container Registry en production. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur (par exemple, '1000m', '2000m'). |
| `memory_limit` | `"512Mi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur (par exemple, '512Mi', '1Gi', '2Gi'). |
| `min_instance_count` | `0` | Oui | Nombre minimal d'instances de conteneur Cloud Run. Définissez sur 0 pour activer la mise à l'échelle à zéro (scale-to-zero). La console d'administration fonctionne uniquement sur le modèle requête/réponse (pas de planificateur en arrière-plan), la valeur 0 (mise à l'échelle à zéro) constitue donc la valeur par défaut judicieuse. Plage valide : 0–1 000. |
| `max_instance_count` | `1` | Oui | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Plage valide : 1–1 000. |
| `container_port` | `5380` | Oui | Port TCP sur lequel l'application écoute à l'intérieur du conteneur. La console d'administration Web de TechnitiumDNS utilise le port 5380 par défaut. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour le protocole HTTP/1.1 standard ou 'h2c' pour HTTP/2 en clair (cleartest). |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé) pour un démarrage plus rapide et une mise en réseau améliorée. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes que Cloud Run autorise pour une seule requête. Plage valide : 0–3 600 (par exemple, 300). |
| `cpu_always_allocated` | `false` | Oui | Lorsque cette option est activée (true), le conteneur Cloud Run se voit allouer du CPU à tout moment. La console d'administration Web de TechnitiumDNS est une application simple de type requête/réponse sans planificateur en arrière-plan ni flux WebSocket, la valeur par défaut du module est donc false (facturation basée sur les requêtes, mise à l'échelle à zéro en cas d'inactivité). |
| `enable_cloudsql_volume` | `false` | Oui | Monte l'instance Cloud SQL sur le service Cloud Run sous forme de volume exposant un socket de domaine Unix pour les connexions par socket vers Cloud SQL. Le point d'entrée résout automatiquement les chemins de socket vers localhost TCP. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix Cloud SQL Auth Proxy est monté (par exemple, '/cloudsql'). |
| `traffic_split` | `[]` | Oui | Définit la répartition du trafic entre les révisions Cloud Run pour les déploiements canary ou blue-green. La somme de toutes les entrées doit être exactement égale à 100. Laissez vide pour envoyer tout le trafic vers la dernière révision. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run. |
| `service_labels` | `{}` | Oui | Étiquettes personnalisées appliquées spécifiquement à la ressource de service Cloud Run. |

**Pourquoi ces valeurs par défaut ont été choisies.** Seule la console est accessible, il n'y a donc aucun trafic à traiter entre les sessions d'administration : `min_instance_count = 0` se réduit à zéro après environ 15 minutes d'inactivité, et `cpu_always_allocated = false` ne facture le CPU que pendant le traitement d'une requête. Le coût est un démarrage à froid (cold start) lors de la première visite. `max_instance_count = 1` maintient un unique rédacteur (writer) sur `/etc/dns`, qui repose sur un montage GCS Fuse ne fournissant aucun verrouillage (locking) entre les instances.

**Une mise en garde concernant la mise à l'échelle à zéro.** Les descriptions de `min_instance_count` et `cpu_always_allocated` indiquent que la console ne possède pas de planificateur en arrière-plan. Technitium effectue toutefois ses propres tâches planifiées (par exemple, l'actualisation des listes de blocage selon un calendrier) ; à `min_instance_count = 0`, aucune instance n'est présente pour exécuter ces tâches entre les visites. Cela n'a pas été mesuré sur le module, et le DNS étant inaccessible, cela n'affecte que ce que la console affiche.

**Les champs d'image dans ce groupe.**

- `container_image_source = "prebuilt"` (par défaut) déploie `container_image` (`technitium/dns-server`) avec le tag `application_version`, copié dans Artifact Registry car `enable_image_mirroring = true`. Il n'y a pas de Dockerfile dans le module TechnitiumDNS, `"custom"` n'a donc rien à compiler ; le socle (foundation) refuse une source personnalisée sans Dockerfile au moment du plan (plan time). *Non testé sur ce module.*
- `container_build_config` est utilisé uniquement par `"custom"` ; sa valeur par défaut `enabled = false` désactive le build.
- `container_port = 5380` correspond à `DNS_SERVER_WEB_SERVICE_HTTP_PORT`, que la configuration de TechnitiumDNS fixe à `5380`. Si vous modifiez le port, définissez également `DNS_SERVER_WEB_SERVICE_HTTP_PORT` à la même valeur dans `environment_variables` (Lab 6), sinon les sondes appelleront un port sur lequel Technitium n'écoute pas. La documentation amont présente ses variables `DNS_SERVER_*` comme des paramètres de premier lancement (first-run), de sorte que sur un `/etc/dns` existant, le paramètre stocké peut prévaloir. *Non testé.*
- `deploy_application = false` provisionne tout, à l'exception du service Cloud Run lui-même.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit           = "1000m"
memory_limit        = "1Gi"                     # headroom for large block lists
min_instance_count  = 1                         # no cold starts; bills one instance continuously
timeout_seconds     = 600
service_labels      = { tier = "network" }
service_annotations = { "lab/owner" = "<your-name>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. Une nouvelle révision est créée (les ressources, la mise à l'échelle, les étiquettes et les annotations font partie du modèle). Le compartiment (bucket) reste intact. Durée : environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier|lab/owner|execution-environment"
```

Attendu : `memory: 1Gi`, `minScale: '1'`, `maxScale: '1'`, `cpu-throttling: 'true'` (CPU basé sur les requêtes), `execution-environment: gen2`, `timeoutSeconds: 600`, ainsi que votre étiquette et votre annotation. *Vérifié sur `App_CloudRun` ; le test du 18/08/2026 a appliqué le groupe 4 sur TechnitiumDNS avec succès.*

#### Pour aller plus loin {#explore-further-2}

- `cpu_always_allocated = true` maintient le CPU alloué entre les requêtes ; combiné avec `min_instance_count = 1`, cela permet aux tâches planifiées de Technitium de s'exécuter à pleine vitesse entre les visites.
- Essayez `min_instance_count = 2` avec `max_instance_count = 1` pour observer la validation au moment du plan (plan-time validation).

#### Points de vigilance {#watch-out-for-2}

- N'augmentez pas `max_instance_count` et n'utilisez pas `traffic_split` : ces deux actions risquent de placer deux instances sur le même `/etc/dns`.
- `execution_environment = "gen1"` n'est pas pris en charge pour les volumes GCS Fuse ; conservez `gen2`.
- `enable_cloudsql_volume = true` est refusé au moment du plan (il nécessite une base de données), et `cloudsql_volume_mount_path` ainsi que `container_protocol` n'ont rien sur quoi agir ici.

#### Rétablir {#revert-2}

```hcl
cpu_limit           = "1000m"
memory_limit        = "512Mi"
min_instance_count  = 0
timeout_seconds     = 300
service_labels      = {}
service_annotations = {}
```

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quelles réseaux peuvent atteindre l'URL `run.app` de la console d'administration, exiger une connexion Google avant tout accès et attribuer un rôle supplémentaire au compte de service.

**Vous allez :** restreindre l'accès entrant et observer l'erreur 404 distincte · choisir un mode de trafic sortant · lire (ou appliquer) IAP et voir les barrières de sécurité au moment du plan · ajouter un rôle IAM au compte de service d'exécution.
**Durée :** 15 min (entrant/sortant) ; +15 min pour IAP · **Coût :** aucun · **Prérequis / configuration externe :** IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (API et services → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Contrôle quelles sources de trafic sont autorisées à atteindre le service Cloud Run (par ex. 'all', 'internal', 'internal-and-cloud-load-balancing'). |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle quel trafic sortant est acheminé par le réseau VPC. |
| `enable_iap` | `false` | **Non** | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google avant que les utilisateurs ne puissent accéder à la console d'administration TechnitiumDNS. Fortement recommandé — sinon, la console repose uniquement sur son propre mot de passe administrateur. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (par ex. ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (par ex. ['group:engineering@example.com']) |
| `additional_cloudrun_sa_roles` | `[]` | Oui | Rôles IAM supplémentaires à octroyer au compte de service Cloud Run en plus de l'ensemble standard. |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par le trafic entrant (aucune configuration externe requise) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place, environ 2 minutes. Aucun changement de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/` répond à nouveau avec le code 200. *Vérifié sur `App_CloudRun` ; l'enregistrement de test du 2026-08-18 a appliqué le groupe 5 sur TechnitiumDNS et s'est déroulé avec succès.*

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"` renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion de Technitium. `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique l'agent de service IAP comme demandeur et aucun `allUsers`.
- **Barrières de sécurité, sans marque :** définissez `enable_iap = true` sans utilisateurs, ou dans un projet sans écran de consentement. Le plan échoue avant toute modification. C'est voulu : activer IAP supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait l'application injoignable par quiconque.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de TechnitiumDNS (téléchargements de listes de blocage, résolutions récursives déclenchées par la console) via Cloud NAT. Vérifiez que le service répond toujours avec le code 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = accès entrant interne ; la page `Error 404 (Not Found)!!1` de Google = autorisation de demandeur manquante ; la réponse propre de Technitium = mauvais chemin d'accès.
- IAP et Cloud CDN s'excluent mutuellement — ne combinez pas IAP avec le composant `enable_cdn` du lab 10.
- IAP ajoute une connexion Google devant la console ; Technitium demande toujours sa propre connexion `admin` derrière. IAP couvre également l'API REST, de sorte qu'un script appelant `/api/...` doit alors porter un jeton d'identité IAP. IAP convient parfaitement ici : seuls les administrateurs ont besoin de la console.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

La désactivation d'IAP restaure la liaison d'appel public.

**`additional_cloudrun_sa_roles`** ajoute des rôles IAM au niveau du projet au compte de service sous lequel s'exécute la révision (celui partagé par le locataire, ou le compte dédié du lab 2). TechnitiumDNS n'appelle aucune API Google, il n'en a donc pas besoin ; ce champ existe pour les applications qui en ont besoin. Pour le voir à l'œuvre :

```hcl
additional_cloudrun_sa_roles = ["roles/monitoring.viewer"]
```

```bash
SA=$(gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)")
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~$SA" --format="value(bindings.role)" | grep monitoring.viewer
```

Le rôle est attribué à l'ensemble du compte. Par conséquent, avec le compte partagé du locataire, chaque application du locataire l'obtient — préférez d'abord le compte dédié (Lab 2). Rétablissez la liste à `[]` pour le supprimer. *Code uniquement ; non testé lors d'un test enregistré.*

---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en texte clair · référencer un secret Secret Manager existant · observer la conversion d'une variable en clair portant un nom d'identifiant en secret · ajouter une annotation de service personnalisée et des étiquettes de service.
**Durée :** 20–30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans la révision Cloud Run au moment de l'exécution. À utiliser pour la configuration TechnitiumDNS non sensible, par ex. &#123; DNS_SERVER_DOMAIN = "dns.example.com", DNS_SERVER_FORWARDERS = "1.1.1.1,8.8.8.8" }. Consultez github.com/TechnitiumSoftware/DnsServer/blob/master/DockerEnvironmentVariables.md pour la liste complète des variables DNS_SERVER_*. |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. Le secret DNS_SERVER_ADMIN_PASSWORD est déjà injecté automatiquement par TechnitiumDNS_Common ; utilisez ceci pour des secrets supplémentaires (par ex. le secret client SSO). |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, etc.) dans Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager. Spécifiée sous forme de durée en secondes avec un suffixe 's'. Définissez sur null pour désactiver les notifications de rotation (par ex. '2592000s' pour 30 jours). |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création d'un secret avant de continuer. Plage valide : 0–300 (par ex. 30). |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que le service référencera (un réplica géré par l'utilisateur dans votre région, ce qui satisfait les stratégies de restriction de localisation de l'organisation) :

```bash
printf 'lab-demo-value' | gcloud secrets create lab-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Définissez ensuite :

```hcl
environment_variables = {
  LAB_NOTE     = "hello"                # plain configuration
  LAB_PASSWORD = "not-a-real-secret"    # credential-named: will be moved into Secret Manager
}
secret_environment_variables = { API_KEY = "lab-api-key" }               # existing secret by NAME
service_annotations          = { "lab.example.com/owner" = "platform-team" }  # NOT run.googleapis.com/*
service_labels               = { tier = "frontend" }
secret_propagation_delay     = 45
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Mise à jour**. Crée un nouveau secret pour `LAB_PASSWORD`, des attributions de rôles IAM sur les deux secrets, et une nouvelle révision (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
# Plain vs secret-backed variables on the live revision
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A4 -E "LAB_NOTE|LAB_PASSWORD|API_KEY|DNS_SERVER"
# expect LAB_NOTE with a plain value; LAB_PASSWORD, API_KEY and DNS_SERVER_ADMIN_PASSWORD with valueFrom.secretKeyRef

# The secret the module created for LAB_PASSWORD
gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}-env-lab-password" --format="value(name.basename())"

# The service account was granted access to your secret
gcloud secrets get-iam-policy lab-api-key --project="$PROJECT" --format="table(bindings.role,bindings.members)"

# Annotation and labels
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(metadata.annotations,metadata.labels)" | grep -E "lab.example.com|tier"
```

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence de secret y figure — pourtant le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`. *Vérifié sur `App_CloudRun` ; non réexécuté sur TechnitiumDNS.*

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'erreur — les secrets référencés doivent exister avant le déploiement.
- Remplacez `secret_rotation_period` par `"604800s"` (7 jours) et vérifiez le secret créé par le module pour `LAB_PASSWORD` : `gcloud secrets describe "$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}-env-lab-password" --format="value(name.basename())" --limit=1)" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans le suffixe `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont volontairement laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` provoque l'échec de l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- **Les variables `DNS_SERVER_*` sont des paramètres de premier lancement.** Les exemples du tableau (`DNS_SERVER_DOMAIN`, `DNS_SERVER_FORWARDERS`) sont les propres variables de Technitium, qu'en amont la documentation indique comme devant être appliquées lorsqu'aucune configuration n'existe encore. Sur un déploiement dont le stockage `/etc/dns` contient déjà une configuration, modifiez plutôt ces paramètres dans la console. Il en va de même pour le mot de passe administrateur : une nouvelle version du secret administrateur ne modifie pas la connexion `admin`.
- `secret_rotation_period` planifie uniquement une notification ; rien n'est soumis à rotation.
- **Ne définissez jamais `PORT`.** Cloud Run le définit à partir de `container_port` et rejette toute révision qui le définit.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, puis appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** découvrir ce que la sauvegarde planifiée du socle copie sur un module sans base de données, et comment effectuer vous-même une copie de `/etc/dns` de Technitium.

**Vous allez :** trouver le job de sauvegarde des fichiers et son planning · voir ce que fait `backup_retention_days` ici · comprendre ce qu'un import fait ici · copier le bucket `config`.
**Temps :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron définissant l'exécution du job automatisé de sauvegarde de la base de données. Laissez vide pour désactiver les sauvegardes planifiées (par ex. '0 2 * * *' pour une exécution quotidienne à 02:00 UTC). |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket GCS de sauvegarde (par ex. 7, 30). |
| `enable_backup_import` | `false` | **Non** | Déclenche un job unique d'import de base de données pendant le déploiement. Configurez backup_source, backup_file et backup_format avant de l'activer. |
| `backup_source` | `"gcs"` | **Non** | Système source à partir duquel le fichier de sauvegarde est récupéré. Utilisez 'gcs' ou 'gdrive'. Uniquement utilisé lorsque enable_backup_import est à true. |
| `backup_file` | `"backup.sql"` | **Non** | Nom du fichier de sauvegarde à importer. Uniquement utilisé lorsque enable_backup_import est à true (par ex. 'backup.sql'). |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde à importer (par ex. 'sql', 'gz', 'tar', 'auto'). |

**Ce qui s'applique ici.** Avec `database_type = "NONE"`, le socle ne trouve aucune instance Cloud SQL, il ne crée donc aucun job `db-export`. Comme ce site possède son propre bucket, il crée à la place le job `$SERVICE-files-export`, et le planificateur `$SERVICE-backup-schedule` le lance à `backup_schedule`. Le job copie les fichiers de `gcs-$SERVICE-config` dans `files/config/` du bucket de sauvegardes `gcs-$SERVICE-backups` ; un site sans dossier sur le disque partagé n'obtient aucune archive `backups/backup-<time>.tar.gz`, seulement cette copie. `backup_retention_days` n'a rien à supprimer sur ce site : le job de sauvegarde supprime les archives plus anciennes que ce nombre de jours, et un site doté uniquement de buckets n'en a aucune ; la copie en cours d'exécution dans `files/` n'est jamais purgée. `enable_backup_import = true` n'est plus refusé au moment du plan ; la fin de l'étape 3 indique ce qu'il fait ici. `backup_source`, `backup_file` et `backup_format` ne sont lus que lors d'un import.

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_retention_days = 21          # how long the backup job keeps archives (this site has none)
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Mise à jour (Update)**. Seul le paramètre de rétention du job de sauvegarde change ; le service n'est pas touché. Environ 1 minute.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-files-export"   # one job
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" | grep "$SERVICE"                       # $SERVICE-backup-schedule
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle            # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

Ne soumettez pas `enable_backup_import = true` sur ce site en cours d'exécution. Avant l'existence de la sauvegarde des fichiers, le plan la refusait (*"enable_backup_import = true requires database_type to be set to a valid database engine (not "NONE")."*). Désormais, la mise à jour crée le job `$SERVICE-files-import` et l'exécute. Un site sans dossier sur le disque partagé n'a pas d'archive, donc `backup_file` peut rester tel quel : le job recopie chaque bucket depuis `files/<bucket>/` du bucket de sauvegardes du site, et ce uniquement lorsqu'aucun des buckets du site ne contient de fichier. Sur ce site en cours d'exécution, dont le bucket contient des fichiers, il s'arrête avec le message *"ERROR: bucket … already holds files. Files that are there are never replaced. Nothing has been changed."* (ou, si aucune sauvegarde n'a encore été exécutée, avec *"… holds no copy of a bucket of this site, so there is nothing to restore."*) et la mise à jour échoue. Pour restaurer, déployez un nouveau site avec `deploy_application = false`, copiez le dossier `files/` de l'ancien bucket de sauvegardes du site dans le nouveau (`gcloud storage rsync -r gs://OLD-BACKUPS/files gs://NEW-BACKUPS/files`), puis mettez à jour avec `deploy_application = true` et `enable_backup_import = true` ; consultez la section *A site that has only buckets* dans le [guide App_CloudRun](../modules/App_CloudRun.md). *Lu à partir du code du socle (`App_CloudRun/files_backup.tf` et ses deux scripts) ; non exécuté sur TechnitiumDNS. La configuration "sans base de données" est validée sur `App_CloudRun`.*

**Protection de vos zones.** Tout ce que Technitium conserve se trouve dans `gcs-$SERVICE-config` : la configuration du serveur, le compte `admin` (`auth.config`), chaque fichier de zone sous `zones/` et les journaux (logs) sous `logs/`. Copiez-le avant des modifications risquées :

```bash
gcloud storage cp -r "gs://gcs-$SERVICE-config/*" "gs://gcs-$SERVICE-backups/manual-$(date +%Y%m%d)/"
gcloud storage ls -r "gs://gcs-$SERVICE-backups/" | head -20
```

Pour restaurer, recopiez les fichiers dans le bucket `config` et forcez une nouvelle révision (la tâche 2 de l'étape 4 explique comment faire). La console de Technitium dispose également de ses propres fonctionnalités de sauvegarde et de restauration des paramètres (fonctionnalité native). *Aucun de ces chemins de restauration n'a été testé ici.*

#### Points de vigilance {#watch-out-for-5}

- `backup_retention_days` s'applique uniquement aux archives du job de sauvegarde situées dans `backups/` : une copie que vous placez vous-même dans le bucket de sauvegardes n'est jamais supprimée par celui-ci. Effectuez une copie ailleurs pour une conservation à long terme.
- Le bucket de sauvegardes et le bucket `config` sont tous deux supprimés avec le déploiement (`force_destroy`). Téléchargez une copie avant de tout détruire.
- `auth.config` détient le compte administrateur ; traitez toute copie du bucket comme une information d'identification (credential). La copie nocturne dans `files/config/` du bucket de sauvegardes le contient également.

#### Rétablir {#revert-5}

```hcl
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer l'autorisation binaire (Binary Authorization) pour le service, voir ce qu'elle fait et ne fait pas, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer l'autorisation binaire et relire le paramètre depuis le service · observer une protection au moment du plan sur les options Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build sur un push · *(externe)* promouvoir une release de dev vers staging puis prod.
**Temps :** 20 min (autorisation binaire) / 40+ min (CI/CD) · **Coût :** aucun (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour la CI/CD uniquement — un dépôt GitHub que vous contrôlez ainsi qu'un Personal Access Token (scopes `repo`, `admin:repo_hook`) ou un ID d'installation de l'application GitHub Cloud Build. L'autorisation binaire ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur (trigger) Cloud Build qui compile et déploie automatiquement l'application lorsqu'un code est poussé (push) sur le dépôt GitHub configuré. |
| `github_repository_url` | `""` | Oui | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Oui | Personal Access Token (PAT) GitHub utilisé pour authentifier Cloud Build auprès du dépôt GitHub. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. Préféré pour les dépôts au niveau d'une organisation. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée pour le déclencheur Cloud Build. Uniquement utilisé lorsque enable_cicd_trigger est à true. |
| `enable_cloud_deploy` | `false` | **Non** | Fait basculer le pipeline CI/CD vers un pipeline Google Cloud Deploy géré. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. Uniquement utilisé lorsque enable_cloud_deploy est à true. La suppression d'une étape de la liste supprime la base de données et les buckets correspondants. |
| `cicd_enable_cloud_deploy` | `false` | Oui | Détermine si le déclencheur Cloud Build CI/CD crée des releases Google Cloud Deploy (true) ou met directement à jour le service Cloud Run (false). |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image conteneur et permet à Cloud Run de vérifier les images par rapport à la politique d'autorisation binaire du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque la politique exige des attestation (attestations). La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Autorisation binaire (sans configuration externe) :

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` est déclaré sur ce module (groupe 0) mais **non transmis** par `TechnitiumDNS_CloudRun/main.tf`, de sorte que la valeur par défaut du socle (`ALWAYS_ALLOW`) s'applique quel que soit votre choix ; l'autorisation binaire est enregistrée sur le service mais rien n'est bloqué.

CI/CD (externe — uniquement si vous disposez d'un dépôt et d'identifiants) :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"        # or github_app_installation_id = "<installation-id>"
cicd_trigger_config   = { branch_pattern = "^main$", ignored_files = ["**.md"] }
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Mise à jour (Update)**. `enable_binary_authorization` n'est pas update-safe : le service est mis à jour avec une référence de politique d'autorisation binaire et l'image est signée (~5 min). La CI/CD ajoute la connexion, le lien vers le dépôt et le déclencheur (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
# Binary Authorization is set on the service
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

Attendez-vous à un déclencheur dont le nom contient votre tenant et le nom de l'application. *Autorisation binaire vérifiée sur `App_CloudRun` ; l'enregistrement du test du 18-08-2026 a appliqué le groupe 8 sur TechnitiumDNS et a réussi ; le pipeline GitHub constitue une configuration externe et ne fait partie d'aucun des deux enregistrements.*

TechnitiumDNS déploie une image préconstruite et le module ne fournit aucun Dockerfile. Par conséquent, un déclencheur CI/CD n'a rien de propre au module à compiler : le dépôt que vous connectez doit contenir le Dockerfile que vous souhaitez compiler (par exemple `FROM technitium/dns-server:<tag>`).

#### Pour aller plus loin {#explore-further-5}

- **Remparts de sécurité (Guard rails).** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent au moment du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` ainsi que les services des différentes étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- Une politique plus stricte (`REQUIRE_ATTESTATION`) est définie dans `Services_GCP` et non ici. Elle s'applique à l'ensemble du projet et refuse toute image qui n'a pas été signée par chaque attesteur de la politique, y compris lors des retours arrière (rollbacks).
- Cloud Deploy représente un **second chemin d'exécution** : chaque étape possède son propre service et ses propres jobs. Le fait que chaque étape dispose ou non de son propre montage `/etc/dns` sur TechnitiumDNS n'a pas été testé ; vérifiez les volumes des services d'étape avant de configurer une étape.
- Le jeton GitHub n'est nécessaire que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont retirés. L'attesteur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** constater qu'un script SQL personnalisé nécessite une base de données et que le module le refuse
> au lieu de ne rien faire silencieusement.

**Vous allez :** soumettre la fonctionnalité et lire le refus au moment du plan · comprendre le rôle des champs NFS
de ce groupe.
**Durée :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Exécute des scripts SQL personnalisés depuis un bucket GCS sur la base de données de l'application après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Yes | Nom du bucket GCS contenant les scripts SQL à exécuter. Requis lorsque enable_custom_sql_scripts est défini sur true. |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe de chemin au sein du bucket GCS à partir duquel les scripts SQL sont synchronisés et exécutés. Requis lorsque enable_custom_sql_scripts est défini sur true. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécute les scripts SQL personnalisés en tant qu'utilisateur de base de données root. Utilisé uniquement lorsque enable_custom_sql_scripts est défini sur true. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Nom du volume Cloud Run utilisé pour le montage NFS (par exemple, « nfs-data-volume »). |
| `nfs_instance_name` | `""` | **No** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour en découvrir une automatiquement ou en créer une. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour la VM GCE NFS intégrée. L'ID de déploiement y est ajouté pour garantir l'unicité (par exemple, « app-nfs »). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

Les scripts SQL personnalisés s'exécutent sur la base de données Cloud SQL de l'application. TechnitiumDNS n'en a aucune — ses zones
sont des fichiers situés dans le bucket `config`.

Les champs NFS de ce groupe font partie du Lab 11 : `nfs_instance_name` cible une VM de serveur
NFS spécifique au lieu de découvrir automatiquement celle de Services_GCP, `nfs_instance_base_name` nomme une
VM NFS intégrée dans un déploiement autonome, et `nfs_volume_name` est le nom du volume dans la
révision. Ces trois éléments sont transmis au socle, mais ne sont lus que lorsque `enable_nfs = true`
est activé, ce que TechnitiumDNS laisse désactivé.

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

La dernière opération du déploiement indique l'échec du plan et le service continue de desservir sa
révision actuelle (`curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"` → `200`). *La protection fait partie
de la validation du socle ; « pas de base de données » est prouvé sur `App_CloudRun`.*

#### Rétablir {#revert-7}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer la console d'administration de TechnitiumDNS derrière un équilibreur de charge HTTPS global avec un
> pare-feu d'applications web, un CDN optionnel et un nom d'hôte doté d'un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · accéder
à la console sur un nom d'hôte `nip.io` automatique · prouver que les sondes XSS et d'injection SQL sont bloquées · activer
le CDN.
**Durée :** 30–45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle
de transmission globale, une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis /
configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Active une règle de sécurité WAF Cloud Armor placée derrière un équilibreur de charge HTTPS global. |
| `admin_ip_ranges` | `[]` | Yes | Liste des plages CIDR IP autorisées pour l'accès administratif (par exemple, ['203.0.113.0/24']). |
| `application_domains` | `[]` | Yes | Liste des noms de domaine personnalisés à associer à l'équilibreur de charge Cloud Armor. Utilisé uniquement lorsque enable_cloud_armor est défini sur true (par exemple, ['analytics.example.com']). |
| `enable_cdn` | `false` | Yes | Active Cloud CDN sur l'équilibreur de charge HTTPS global. Utilisé uniquement lorsque enable_cloud_armor est défini sur true. |
| `max_images_to_retain` | `7` | Yes | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry. Définissez sur 0 pour désactiver (par exemple, 7). |
| `delete_untagged_images` | `true` | Yes | Si défini sur true, supprime automatiquement les images de conteneur sans tag d'Artifact Registry. REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée. Dans un déploiement de type socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur de 30 jours de Services_GCP. |
| `image_retention_days` | `30` | Yes | Nombre de jours après lesquels les images de conteneur peuvent être supprimées d'Artifact Registry. Définissez sur 0 pour désactiver la suppression basée sur l'âge (par exemple, 30). REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée. Dans un déploiement de type socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur de 30 jours de Services_GCP. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Prévoyez environ 15 à 17 nouvelles ressources (règle de sécurité, NEG, service backend, mappage d'URL, IP globale,
certificat, proxy HTTPS, règles de transmission) et une modification du trafic entrant sur le service. L'apply prend
5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre
15 à 60 minutes supplémentaires.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# The console through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Résultat attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles
incluent votre plage administrative, les règles préconfigurées SQLi/XSS/LFI/RCE ainsi qu'un bannissement basé sur le débit, et les deux
URL de sonde renvoient **403**. *Vérifié sur `Odoo_CloudRun` ; non réexécuté sur TechnitiumDNS.*

#### Pour aller plus loin {#explore-further-6}

- **Domaine personnalisé :** créez un enregistrement `A` pour `dnsadmin.<your-domain>` pointant vers `LB_IP`, puis configurez
  `application_domains = ["dnsadmin.<your-domain>"]`. Surveillez le certificat avec
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 est redirigé vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- Vérifiez les accès au CDN avec `curl -sI "https://$LB_HOST/" | grep -i -E "age|cache"` lors de requêtes répétées.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez pour voir la protection en action.

#### Points de vigilance {#watch-out-for-7}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- Pointez votre navigateur et tous vos scripts d'API vers le nom d'hôte de l'équilibreur de charge une fois Cloud Armor activé ;
  l'URL `run.app` est fermée.
- Les règles OWASP inspectent les chaînes de requête (query strings) et les corps de requêtes. La console de Technitium envoie ses modifications sous forme d'appels
  API dont les valeurs se trouvent dans la chaîne de requête ; par conséquent, une valeur d'enregistrement qui ressemble à du script ou à du SQL peut
  déclencher une règle et renvoyer 403. Consultez le journal des requêtes de l'équilibreur de charge pour identifier la règle qui s'est déclenchée. *Non
  testé sur TechnitiumDNS.*
- Le module ne définit aucune politique de cache CDN propre ; ce sont donc les valeurs par défaut de Cloud CDN qui déterminent ce qui est mis en cache.
- La console étant une interface d'administration authentifiée, le CDN n'apporte pas grand-chose ici. Vérifiez les en-têtes ci-dessus avant de vous y fier.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est actif.
- `image_retention_days`, `max_images_to_retain` et `delete_untagged_images` ne peuvent pas nettoyer
  l'Artifact Registry partagé qui appartient à Services_GCP (voir le tableau).
- Ne combinez pas le CDN avec IAP (Lab 5).
- **L'équilibreur de charge ne rend pas le DNS joignable.** Il s'agit d'un équilibreur de charge HTTPS réservé à
  la console ; le port 53 n'est toujours pas desservi.

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

Le retour arrière supprime l'équilibreur de charge, la règle, le certificat et l'IP, et rétablit le trafic entrant à votre
valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous auriez créé.

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** relire le point de montage GCS Fuse qui héberge l'état de Technitium, ajouter un bucket et un second point de montage, et prouver qu'une zone survit à une nouvelle révision.

**Vous allez :** lire le montage `/etc/dns` de la révision · ajouter un bucket et un montage en lecture seule à côté · effectuer une modification → nouvelle révision → relecture.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent un trousseau de clés KMS et des clés ; elles n'ont pas été testées lors du test du groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'il fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **No** | Buckets GCS supplémentaires à provisionner en plus du déploiement. Le bucket de configuration de TechnitiumDNS (monté sur /etc/dns) est créé automatiquement ; laissez la valeur par défaut sauf si vous avez besoin de buckets supplémentaires. |
| `enable_nfs` | `false` | **No** | Provisionne un dossier réseau partagé (NFS) et le monte dans le service Cloud Run. Nécessite l'environnement d'exécution gen2. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Utilisé uniquement lorsque enable_nfs est défini sur true. (par ex., '/mnt/nfs') |
| `gcs_volumes` | `[]` | **No** | Buckets GCS supplémentaires à monter en tant que volumes de système de fichiers à l'intérieur du conteneur via GCS Fuse. Le bucket de configuration de TechnitiumDNS (monté sur /etc/dns) est ajouté automatiquement. |
| `manage_storage_kms_iam` | `false` | **No** | Si défini sur true, crée un trousseau de clés KMS CMEK et accorde au compte de service GCS le rôle de chiffreur/déchiffreur Cloud KMS. |
| `enable_artifact_registry_cmek` | `false` | **No** | Si défini sur true, crée une clé KMS Artifact Registry et active le chiffrement au repos des images de conteneur avec une clé gérée par le client. |

**Comment TechnitiumDNS utilise ce groupe.** La configuration de TechnitiumDNS ajoute un bucket, `gcs-$SERVICE-config` (via la propre liste de buckets du module, il existe donc peu importe ce que vous mettez dans `storage_buckets`), et le monte avec GCS Fuse sur `/etc/dns`, en lecture-écriture. Technitium y conserve tout : la configuration du serveur, `auth.config`, les fichiers de zone et (parce que `DNS_SERVER_LOG_FOLDER_PATH = /etc/dns/logs`) ses journaux.

**Vos entrées `gcs_volumes` sont ajoutées à ce montage.** Le socle joint votre liste et celle du module par `name` (`App_CloudRun/modules.tf`, `final_gcs_volumes_raw`). Seule une entrée nommée `config` remplace le montage `/etc/dns`, n'utilisez donc pas ce nom. Avec un autre chemin, Technitium écrit une nouvelle configuration de premier lancement sur le propre disque du conteneur, et vos zones ainsi que vos modifications de mot de passe disparaissent de la vue (elles sont toujours dans le bucket). *À lire dans le code ; non testé lors d'un test.*

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "lab-files", versioning_enabled = true },   # a new bucket
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry with the same name
  { name = "lab-files", bucket_name = "", mount_path = "/mnt/lab-files", readonly = true },
]
```

#### Étape 2 — Apply {#step-2--apply-9}

Crée `gcs-$SERVICE-lab-files` et une nouvelle révision avec deux volumes. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|readOnly"
# expect the config bucket at /etc/dns and the lab-files bucket at /mnt/lab-files
```

**Modification → nouvelle révision → relecture.** Dans la console, ajoutez un enregistrement à la zone `lab.test` issue de la tâche 2 (ou créez la zone maintenant). La mise à jour que vous venez d'appliquer a créé une nouvelle révision ; reconnectez-vous et l'enregistrement y figure toujours. Il se trouve également dans le bucket :

```bash
gcloud storage ls -r "gs://gcs-$SERVICE-config/zones/"
```

*Montages GCS Fuse vérifiés sur `Odoo_CloudRun` ; une zone et un enregistrement survivant à une nouvelle révision forcée sur TechnitiumDNS ont été mesurés dans le journal de test du 15-09-2026.*

#### Pour aller plus loin {#explore-further-7}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-config" --format="value(default_kms_key)"`.
- `enable_nfs = true` monterait le partage NFS partagé sur `nfs_mount_path` (`/mnt/nfs`), que Technitium n'utilise pas. *Non testé.*

#### Points de vigilance {#watch-out-for-8}

- Une écriture via GCS Fuse peut prendre un moment avant d'apparaître dans le bucket : la variante GKE de ce module a montré un nouveau fichier de zone apparaissant peu de temps après que l'API a répondu `ok`. Patientez avant de lister le bucket.
- La suppression d'une entrée de `storage_buckets` supprime ce bucket et son contenu (`force_destroy` est défini sur true par défaut). Le bucket `config` est ajouté par le module et n'est pas affecté.
- **Ne nommez pas une entrée `gcs_volumes` par `config`.** Avec un autre chemin, cela déplace Technitium sur le système de fichiers éphémère de la révision sans erreur. Après une mise à jour ayant touché ce champ, relisez les montages (étape 3) et vérifiez que `/etc/dns` est toujours listé.
- Des éléments `mount_options` personnalisés sur vos entrées atteignent le socle sans modification ; omettez-les sauf si vous en avez besoin, car ils remplacent la valeur par défaut `implicit-dirs`.

#### Rétablir {#revert-9}

```hcl
storage_buckets = []     # DELETES gs://gcs-<SERVICE>-lab-files and its objects
gcs_volumes     = []     # the module's own /etc/dns mount stays
```

---

### Lab 12 — Backend de base de données (Group 12) {#lab-12--database-backend-group-12}

> **Objectif :** comprendre la configuration « sans base de données » du module et les contrôles qui garantissent sa cohérence.

**Vous allez :** confirmer l'absence de base de données ou de proxy Cloud SQL · observer le plan refuser la rotation · identifier les champs de ce groupe qui n'ont aucun effet sur ce module, et utiliser celui qui en a un.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'il fait |
|---|---|---|---|
| `database_type` | `"NONE"` | **No** | Moteur de base de données. TechnitiumDNS n'a pas de base de données externe (les zones, la configuration et les journaux sont des fichiers plats locaux sous /etc/dns), cette valeur est donc définie sur NONE par défaut. (par ex., 'NONE') |
| `application_database_name` | `"technitiumdns"` | Yes | Nom de la base de données à créer au sein de l'instance Cloud SQL. Inactif — aucune base de données n'est provisionnée lorsque database_type est défini sur NONE. (par ex., 'technitiumdns') REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles déduisent le nom réel de la base de données du NOM DU SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservé pour des raisons de compatibilité et INACTIF : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"technitiumdns"` | Yes | Nom d'utilisateur de l'utilisateur de base de données créé pour l'application. Inactif — aucune base de données n'est provisionnée lorsque database_type est défini sur NONE. (par ex., 'technitiumdns') REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles déduisent l'utilisateur réel du NOM DU SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé pour des raisons de compatibilité et INACTIF : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **No** | Longueur en caractères du mot de passe de l'utilisateur de base de données généré aléatoirement. Plage valide : 16 à 64 caractères. (par ex., 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc pas de retour arrière. Toute connexion à la base de données échoue alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de longueur ne comporte aucune étape de propagation. Définissez-la une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Yes | Déploie un job automatisé de rotation du mot de passe de la base de données. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Yes | Nombre de secondes à attendre après un événement de rotation du mot de passe de la base de données avant de redémarrer le service Cloud Run. (par ex., 90) |
| `sql_instance_name` | `""` | **No** | Nom d'une instance Cloud SQL existante à utiliser. Laissez vide pour découvrir automatiquement une instance gérée par Services_GCP. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Nom de base de l'instance Cloud SQL intégrée (inline) créée lorsqu'aucune instance existante n'est trouvée. L'ID de déploiement y est ajouté pour garantir l'unicité. (par ex., 'app-sql') |
| `db_password_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire pour exposer le secret du mot de passe de la base de données en plus du DB_PASSWORD standard. Laissez vide pour utiliser uniquement DB_PASSWORD. |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire pour exposer l'hôte de la base de données en plus du DB_HOST standard. Laissez vide pour utiliser uniquement DB_HOST. |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire pour exposer l'utilisateur de la base de données en plus du DB_USER standard. Laissez vide pour utiliser uniquement DB_USER. |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire pour exposer le nom de la base de données en plus du DB_NAME standard. Laissez vide pour utiliser uniquement DB_NAME. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire pour exposer le port de la base de données en plus du DB_PORT standard. Laissez vide pour utiliser uniquement DB_PORT. |
| `service_url_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire pour exposer l'URL du service Cloud Run en plus du CLOUDRUN_SERVICE_URL standard. Laissez vide pour utiliser uniquement CLOUDRUN_SERVICE_URL. |
| `enable_postgres_extensions` | `false` | Yes | Permet l'installation des extensions PostgreSQL listées dans postgres_extensions après le provisionnement de la base de données. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste d'extensions de base de données. |
| `postgres_extensions` | `[]` | Yes | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_postgres_extensions = true. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste d'extensions de base de données. |
| `enable_mysql_plugins` | `false` | Yes | Permet l'installation de plugins MySQL. Non applicable — TechnitiumDNS n'a pas de base de données. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste de plugins de base de données. |
| `mysql_plugins` | `[]` | Yes | Liste des plugins MySQL à installer. Non applicable — TechnitiumDNS n'a pas de base de données. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste de plugins de base de données. |

**Ce qui s'applique ici.** La configuration de TechnitiumDNS fixe `database_type = "NONE"`, et le socle Cloud Run récupère le type de base de données depuis la configuration de l'application et non depuis le formulaire : `database_type` est transmis par `TechnitiumDNS_CloudRun/main.tf` puis ignoré, sa modification ne provisionne donc rien. En l'absence de base de données, le socle ne crée aucune base de données, aucun utilisateur, aucun secret de mot de passe ni aucun job de base de données. Par conséquent, dans ce groupe :

- `application_database_name` et `application_database_user` ne modifient rien (leurs descriptions respectives le stipulent).
- `database_password_length`, `enable_auto_password_rotation` et `rotation_propagation_delay_sec` agissent sur un mot de passe qui n'existe pas.
- `sql_instance_name` et `sql_instance_base_name` nomment une instance Cloud SQL à utiliser ou à créer ; aucune n'est utilisée.
- Les champs `db_*_env_var_name` ajoutent des alias pour des variables de base de données qui ne s'appuient sur aucune base de données.
- `enable_postgres_extensions`/`postgres_extensions` et `enable_mysql_plugins`/`mysql_plugins` installent des extensions ou des plugins dans une base de données de ce moteur ; ces deux activations sont refusées au moment du plan ici.
- **`service_url_env_var_name` est le seul champ actif** : il ajoute une variable contenant la propre URL du service. Technitium ne la lit pas, mais cela illustre le mécanisme.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
service_url_env_var_name = "LAB_PUBLIC_URL"   # live: injects the service URL
```

Ensuite, soumettez tour à tour chacun de ces éléments séparément et lisez l'erreur du plan (rien n'est modifié) :

```hcl
enable_auto_password_rotation = true     # refused: needs a database engine
enable_postgres_extensions    = true     # refused: needs a PostgreSQL engine
```

#### Étape 2 — Apply {#step-2--apply-10}

**Mise à jour**. La première modification crée une nouvelle révision dotée de la variable supplémentaire. Les deux autres échouent au niveau du plan avec les messages : *"enable_auto_password_rotation = true requires database_type to be set to a valid database engine (not "NONE")."* et *"enable_postgres_extensions = true requires database_type to be a PostgreSQL variant …"*.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "LAB_PUBLIC_URL|CLOUDRUN_SERVICE_URL"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -c -E "cloudsql|DB_PASSWORD"                                                            # 0
```

Attendu : `LAB_PUBLIC_URL` défini sur l'URL `https://…run.app` du service, et aucun volume Cloud SQL ni mot de passe de base de données. *`database_type = "NONE"` avec `enable_cloudsql_volume = false` est prouvé sur `App_CloudRun`.*

#### Points de vigilance {#watch-out-for-9}

- Les contrôles au moment du plan lisent l'élément `database_type` du formulaire. Le définir sur un moteur permettrait à ces fonctionnalités de passer leurs vérifications alors que le socle ne provisionne toujours aucune base de données ; laissez-le sur `NONE`.

#### Rétablir {#revert-10}

```hcl
service_url_env_var_name      = ""
enable_auto_password_rotation = false
enable_postgres_extensions    = false
```

---

### Lab 13 — Tâches cron, services additionnels et sidecars (Groupe 13) {#lab-13--cron-jobs-additional-services--sidecars-group-13}

> **Objectif :** exécuter vos propres traitements aux côtés de TechnitiumDNS — des jobs ponctuels, un job planifié et un service Cloud Run associé — et voir comment l'URL du service associé atteint le conteneur principal.

**Vous allez :** ajouter une paire de jobs d'initialisation enchaînés · ajouter un job nocturne qui lit le bucket `/etc/dns` · déployer un service associé et voir son URL injectée.
**Durée :** 30–40 min · **Coût :** faible (un service supplémentaire, passage à l'échelle à zéro) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés une seule fois lors du déploiement pour initialiser l'application. TechnitiumDNS ne nécessite aucun job d'initialisation de base de données (pas de base de données externe) ; cette liste est transmise telle quelle pour tout job de bootstrap personnalisé que vous souhaitez ajouter (par exemple, le pré-chargement de zones). |
| `cron_jobs` | `[]` | Oui | Liste des tâches récurrentes planifiées déployées en tant que jobs Cloud Run déclenchés par Cloud Scheduler. |
| `additional_services` | `[]` | Oui | Liste des services Cloud Run supplémentaires déployés aux côtés de l'application principale. |

TechnitiumDNS n'a **aucun job d'initialisation par défaut** — le compte administrateur est créé par Technitium lui-même au premier démarrage — donc `initialization_jobs` vous appartient entièrement. La configuration de TechnitiumDNS relaie chaque entrée en complétant par les valeurs par défaut pour tout ce que vous omettez (1 vCPU / 512 Mio, 1 200 s de délai d'attente, une nouvelle tentative, `execute_on_apply = false`). Les jobs peuvent monter les volumes du module par nom (`mount_gcs_volumes = ["config"]`), mais ne doivent les lire que lorsque le service est en cours d'exécution.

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
  name = "zones-check", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["ls -l /etc/dns /etc/dns/zones"]
  mount_gcs_volumes = ["config"]                          # the module's /etc/dns volume, by name
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
additional_services = [{
  name = "hello", image = "us-docker.pkg.dev/cloudrun/container/hello", port = 8080
  output_env_var_name = "LAB_HELLO_URL"                   # injected into TechnitiumDNS's container
}]
```

`execute_on_apply = true` est défini explicitement car la configuration de TechnitiumDNS le définit par défaut à `false` pour vos jobs.

#### Étape 2 — Applier {#step-2--apply-11}

Crée `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-zones-check` avec son déclencheur de planification, et le service associé, puis exécute les deux jobs d'initialisation dans l'ordre. Le service principal obtient une nouvelle révision comportant `LAB_HELLO_URL`. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
for J in lab-first lab-second; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs run "$SERVICE-zones-check-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-zones-check\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                     # the /etc/dns listing
gcloud run services list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE" \
  --format="table(metadata.name,status.url)"                   # the main service and the sibling
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 LAB_HELLO_URL
```

Résultat attendu : les deux jobs d'initialisation ont réussi, `lab-second` après `lab-first` ; l'exécution manuelle du cron liste les fichiers de zone ; un second service existe ; et `LAB_HELLO_URL` contient l'URL du service associé. *L'ordre des jobs et le planificateur vérifiés sur `Odoo_CloudRun` ; `additional_services` fourni par l'appelant vérifié sur `App_CloudRun` ; non réexécuté sur TechnitiumDNS.*

#### Pour aller plus loin {#explore-further-8}

- Définissez `paused = true` sur l'entrée du cron et ré-appliquez (re-apply) : le job du planificateur devient `PAUSED`.
- L'ingress du service associé est configuré par défaut en interne uniquement, de sorte que `curl` depuis votre ordinateur portable reçoit une erreur 404 sur l'ingress interne, tandis qu'un job à l'intérieur du VPC l'atteint.
- Un job qui appelle l'API REST de Technitium (par exemple pour pré-charger des zones) a besoin du mot de passe administrateur : ajoutez `secret_env_vars = { DNS_SERVER_ADMIN_PASSWORD = "<the admin secret's name>" }` au job. *Code uniquement.*

#### Points de vigilance {#watch-out-for-10}

- Les jobs Cloud Run nécessitent au moins 1 vCPU / 512 Mio ; les valeurs inférieures sont rejetées.
- N'écrivez pas dans le point de montage `/etc/dns` à partir d'un job pendant que le service est en cours d'exécution ; modifiez plutôt les zones via l'API.
- Une entrée `additional_services` hérite de `cpu_always_allocated` du service principal et fait l'objet d'une sonde (probe) HTTP sur `/` par défaut ; choisissez une image qui y répond.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
additional_services = []
```

Vos jobs, le déclencheur et le service associé sont supprimés ; le service principal obtient une révision sans `LAB_HELLO_URL`.

---

### Lab 14 — Observabilité & Santé (Group 14) {#lab-14--observability--health-group-14}

> **Objectif :** lire les sondes de TechnitiumDNS, voir quels champs de sonde sont actifs, puis ajouter un test de disponibilité (uptime check) et votre propre alerte.

**Vous allez :** lire les sondes actives · maintenir une instance active (warm) et ajouter un test de disponibilité sur `/` · ajouter une alerte sur le volume de requêtes · voir quels champs de sonde sont inertes.
**Durée :** 20 min · **Coût :** faible (une instance active et le test de disponibilité) · **Prérequis :** `support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup) Cloud Run. La console web de TechnitiumDNS sert son chemin racine ('/') sans authentification dès son démarrage (vérifié : renvoie 200 avec le HTML complet de la console). Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 20, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness) Cloud Run. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité Google Cloud Monitoring. Exemple : &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Politiques d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Cloud Run transmise à TechnitiumDNS_Common. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 20, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Cloud Run transmise à TechnitiumDNS_Common. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |

**Les sondes actives proviennent de `startup_probe` et `liveness_probe`**, que la configuration de TechnitiumDNS transmet au socle :

- `startup_probe` — **HTTP** `GET /`, 20 s de délai initial, 10 s de délai d'attente, toutes les 10 s, jusqu'à 30 échecs.
- `liveness_probe` — **HTTP** `GET /`, 30 s de délai initial, 10 s de délai d'attente, toutes les 30 s, 3 échecs.

Technitium n'a pas de point de terminaison de santé séparé ; `/` dessert la page de la console avec un code 200 sans connexion, ce qui en fait une cible de sonde fiable.

`startup_probe_config` et `health_check_config` sont déclarés et transmis, mais le socle utilise plutôt les sondes de la configuration de l'application, de sorte que leur modification n'a aucun effet sur la révision.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1
uptime_check_config = { enabled = true, path = "/", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "technitiumdns-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 100
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

**Définissez également `min_instance_count = 1` (Lab 4).** TechnitiumDNS est configuré par défaut à 0, et le socle ne crée aucun test de disponibilité sur un service avec passage à l'échelle à zéro. Avec 1, une instance est facturée en continu.

#### Étape 2 — Applier {#step-2--apply-12}

**Mise à jour**. Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre politique d'alerte ; la révision ne change que pour la mise à l'échelle. Environ 2 à 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -A8 -E "startupProbe|livenessProbe"        # httpGet path / port 5380 on both
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,httpCheck.path,period)"                                  # / 60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~technitiumdns-request-volume" \
  --format="table(displayName,enabled)"
```

*Vérifié sur `App_CloudRun` ; non réexécuté sur TechnitiumDNS.*

#### Pour aller plus loin {#explore-further-9}

- Remplacez `health_check_config.path` par `/nope` et appliquez : la sonde de vivacité de la révision appelle toujours `/`. C'est le champ inerte, ainsi démontré.
- Remplacez plutôt `liveness_probe.period_seconds` par `60` : la révision change. C'est le champ actif.

#### Points de vigilance {#watch-out-for-11}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte qu'un test externe échouerait indéfiniment alors que le service est sain.
- Remettre `min_instance_count` à 0 supprime le test de disponibilité lors du prochain apply — un test sur un service à l'échelle zéro indique soit qu'il est arrêté pendant qu'il dort, soit le maintient actif.
- Le test de disponibilité prouve que la console fonctionne. Il ne dit rien sur le DNS, que ce déploiement ne dessert pas.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
min_instance_count  = 0
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 15 — Accès et réseau (Groupe 15) {#lab-15--access--networking-group-15}

> **Objectif :** fixer le réseau VPC auquel le service se connecte, au lieu de s'en remettre à la découverte.

**Vous allez :** trouver le réseau qu'utilise la révision aujourd'hui · le fixer par son nom · voir le comportement face à un nom inconnu.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_name` | `""` | Oui | VPC à rattacher ; vide = découvrir le réseau `Services_GCP`. |

`network_name` est le seul champ de ce groupe. S'il est laissé vide, le socle découvre le unique réseau géré par Services_GCP dans le projet et y rattache la révision pour le trafic sortant (accès VPC direct / Direct VPC egress). Fixez-le lorsque le projet contient plusieurs réseaux de ce type ; les modes d'entrée et de sortie se trouvent dans le lab 5.

#### Étape 1 — Configurer {#step-1--configure-13}

Trouvez le réseau qu'utilise le service aujourd'hui :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -A3 network-interfaces
```

```hcl
network_name = "<the network shown above>"
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Fixer le même réseau que celui qu'utilise déjà le service ne modifie rien sur la révision.
Environ 1 à 2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -A3 network-interfaces           # the same network, now by name
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"     # 200
```

*Vérifié sur `App_CloudRun` ; l'enregistrement de test
du 18/08/2026 a appliqué le groupe 15 sur TechnitiumDNS avec succès.*

#### Pour aller plus loin {#explore-further-10}

- Soumettez un nom de réseau qui n'existe pas et lisez l'erreur lors du plan ; rien ne change.

#### Points de vigilance {#watch-out-for-12}

- Fixer un réseau qui n'est pas celui de Services_GCP désactive la découverte du serveur NFS partagé et d'autres ressources partagées. TechnitiumDNS n'en utilise aucun, mais la solution de repli Redis du lab 16, si.

#### Rétablir {#revert-13}

```hcl
network_name = ""
```

---

### Lab 16 — Cache Redis (Groupe 16) {#lab-16--redis-cache-group-16}

> **Objectif :** voir exactement ce que le module indique à l'application concernant Redis — sur une application qui ne l'utilise pas.

**Vous allez :** activer Redis et lire les variables injectées · voir la vérification (guard) au moment du plan lorsqu'il n'y a pas d'hôte Redis · le désactiver à nouveau.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | **Non** | Active la configuration Redis pour l'application en injectant les variables d'environnement REDIS_HOST et REDIS_PORT dans le service Cloud Run. TechnitiumDNS ne requiert pas Redis ; laissez à false sauf si vous intégrez une instance Redis externe. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis injecté en tant que variable d'environnement REDIS_HOST. Utilisé uniquement lorsque enable_redis est défini sur true. (ex. : '10.0.0.5') |
| `redis_port` | `"6379"` | Oui | Injecté en tant que `REDIS_PORT`. |

Technitium n'utilise pas Redis. Les trois champs sont transmis au socle, leur activation injecte donc bien les variables ; le conteneur les ignore tout simplement. `redis_auth` ne figure pas sur ce formulaire : le wrapper ne le transmet pas, aucun mot de passe n'est donc jamais injecté.

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_redis = true
redis_host   = ""          # empty: the foundation falls back to the shared NFS VM's IP
redis_port   = "6379"
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mise à jour**. `enable_redis` n'est pas update-safe : attendez-vous à une nouvelle révision dotée des variables supplémentaires (environ 2 minutes).

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "REDIS|NFS_SERVER_IP"
```

Attendu : `REDIS_HOST` (l'IP de la VM NFS), `REDIS_PORT = 6379` et `REDIS_URL = redis://<ip>:6379`.
Le comportement de Technitium reste inchangé. *Vérifié sur `App_CloudRun` ; non réexécuté sur TechnitiumDNS.*

#### Pour aller plus loin {#explore-further-11}

- Dans un projet sans serveur NFS découvrable, `enable_redis = true` avec un `redis_host` vide
  échoue lors du plan : *"enable_redis = true with an empty redis_host requires either an explicit redis_host, enable_nfs = true, or a discoverable NFS server …"*.

#### Points de vigilance {#watch-out-for-13}

- `redis_host` et `redis_port` décrivent un serveur ; ils n'en créent ni n'en reconfigurent un.

#### Rétablir {#revert-14}

```hcl
enable_redis = false
redis_host   = ""
redis_port   = "6379"
```

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer la journalisation d'audit détaillée et demander un périmètre VPC-SC tout en vérifiant honnêtement si un tel périmètre a bien été créé.

**Vous allez :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour le VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet niché dans un dossier requiert `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application des périmètres VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. Découvertes automatiquement lorsqu'elles sont vides. (ex. : ['10.0.0.0/16']) |
| `vpc_sc_dry_run` | `true` | Oui | Lorsque défini sur true, les violations VPC-SC sont enregistrées dans les journaux mais pas bloquées — recommandé pour un déploiement initial. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la règle Access Context Manager VPC-SC. Découvert automatiquement à partir du projet lorsqu'il est vide. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud (Cloud Audit Logs) détaillés pour tous les services GCP pris en charge dans le projet. |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
enable_audit_logging = true
enable_vpc_sc        = true
vpc_sc_dry_run       = true              # observe, never enforce on first enable
vpc_cidr_ranges      = ["10.0.0.0/8"]
admin_ip_ranges      = ["<your-admin-cidr>"]   # Group 10 variable; VPC-SC skips when empty
# organization_id    = "<your-org-id>"   # required if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mise à jour** (~3 à 5 min). Dans un projet sans organisation, ou niché dans un dossier sans `organization_id`, le journal affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply réussit malgré tout.

#### Étape 3 — Vérifier {#step-3--verify-15}

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque le VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **alors même que vous avez défini `enable_vpc_sc = true`** — le module rapporte ce qui s'est réellement produit, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, et non à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-12}

- Lisez le secret d'administration (`gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"`) et trouvez l'entrée DATA_READ correspondante dans l'explorateur de journaux (Logs Explorer) — elle n'existe que si la journalisation d'audit est activée.

#### Points de vigilance {#watch-out-for-14}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Si `admin_ip_ranges` est vide, le VPC-SC est ignoré afin d'éviter de bloquer l'accès aux administrateurs.

*Vérifié sur `App_CloudRun`, pour la journalisation d'audit et le chemin d'évitement du VPC-SC ; non réexécuté sur TechnitiumDNS.*

#### Rétablir {#revert-15}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les saisies d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module possède la spécification du service, la mise à l'échelle relève donc d'une modification de configuration, et non d'une modification manuelle de `gcloud` (une modification manuelle serait annulée lors du apply suivant). Conservez `max_instance_count = 1` (Lab 4) ; `min_instance_count = 1` supprime les démarrages à froid au prix d'une instance toujours en cours d'exécution.

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; le nouveau tag est mis en miroir et une nouvelle révision est déployée. Éinglez un tag exact plutôt que de vous fier à `latest`. Voir le Lab 3.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~technitiumdns" --format="value(name.basename())"   # the admin password
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"            # $SERVICE-files-export, and your jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   gcloud storage ls -l "gs://gcs-$SERVICE-config/"                                                        # config, zones, logs
   ```

5. **Copier le bucket `config` avant toute modification risquée** (changement de version, modification du stockage, suppression) — le Lab 7 indique la commande. Il n'y a pas de job de base de données à relancer.

6. **Surveiller les quotas régionaux.** Un service permanent (always-on) consomme du quota de CPU Cloud Run 24h/24 et 7j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro instance tout en continuant de signaler `Ready`.

---

## Tâche 4 — Observer : Journaux et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-zones-check\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.
   Technitium écrit également ses propres fichiers de journalisation dans `/etc/dns/logs`, qui se trouve dans le bucket :
   `gcloud storage ls "gs://gcs-$SERVICE-config/logs/"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du CPU et de la mémoire. Le module crée des règles d'alerte CPU et mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** (uptime check) n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (Lab 14) ; vérifiez qu'il est au vert sous Monitoring → Uptime checks, et examinez Alerting → Policies.

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Logging → Logs Explorer** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance les plus fréquents. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas selon la charge de travail déployée dans le conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour y déceler les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont bien été résolus. TechnitiumDNS n'ayant pas de base de données à attendre, une révision qui ne devient jamais prête pointe généralement vers le montage `/etc/dns` ou vers un `container_port` qui ne correspond plus à `DNS_SERVER_WEB_SERVICE_HTTP_PORT` (Lab 4) ; le trafic reste sur la révision précédente en attendant.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreur 404 sans journaux de conteneur :** lisez le titre de la page (Lab 5) — réponse de l'application, erreur 404 de Google (absence de `run.invoker` ou chemin géré par le frontal comme `/healthz`) ou erreur 404 du proxy d'entrée (ingress) (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **« Je ne peux pas résoudre de noms sur ce déploiement » :** c'est attendu. Le DNS (port 53) ne peut pas joindre un service Cloud Run ; seuls la console et l'API sont exposées.
- **Le mot de passe de Secret Manager ne fonctionne pas :** il s'applique uniquement lors du tout premier démarrage. Si `/etc/dns` contenait déjà un compte (un déploiement antérieur avec le même bucket, ou un mot de passe modifié dans la console), ce compte l'emporte. Utilisez le mot de passe défini dans la console ou, pour repartir vraiment de zéro, videz le bucket (copiez-le d'abord, Lab 7) et forcez une nouvelle révision.
- **Les zones ont disparu après un redémarrage :** vérifiez que la révision monte toujours `gcs-$SERVICE-config` sur `/etc/dns` (tâche 2, étape 2). Sans ce montage, Technitium démarre à vide et initialise un nouveau `admin` doté du même secret, de sorte que la connexion fonctionne toujours — vérifiez les zones, pas seulement la connexion.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-<job>" --project="$PROJECT" --region="$REGION"
  ```
- **Échec du test de disponibilité sur un service sain :** il sonde `/healthz` (auquel répond le frontal) ; utilisez `/` (Lab 14). Absence totale de test de disponibilité : `min_instance_count` a été abaissé à 0 (Lab 4).
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour s'appliquer après le apply (Lab 10).
- **Échec du plan sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces gardes-fous se déclenchent avant toute modification (Labs 2, 5, 10).
- **Échec de la mise en miroir des images :** le tag dans `application_version` n'existe pas sur Docker Hub, ou l'étape de mise en miroir n'a pas pu l'atteindre ; lisez le journal de déploiement. `container_image_source = "prebuilt"` signifie qu'il n'y a pas de build de Dockerfile à inspecter.
- **Erreurs 403 / de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Lorsqu'une barrière (fence) est active, toute identité extérieure à `fence_administrators` est rejetée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid :** le quota de CPU Cloud Run régional est épuisé par les services permanents ; réduisez la voilure des autres avec `min_instance_count = 0` et attendez quelques minutes.

Consultez la section *Configuration Pitfalls* (Pièges de configuration) du guide de configuration pour connaître les spécificités de chaque paramètre.

---

## Tâche 6 — Supprimer (Tear down) [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait « oublier » le déploiement à RAD). Cette action supprime tout ce que le module a créé : le service Cloud Run, le bucket `config` **avec l'ensemble des zones et le compte administrateur** (`force_destroy`), le bucket de sauvegardes, le secret du mot de passe administrateur, les jobs Cloud Run, tout service associé du Lab 13 et l'image mise en miroir. Les ressources gérées par **Services_GCP** (le VPC, le registre partagé) sont gérées séparément et ne sont pas supprimées ici. Téléchargez une copie de `gcs-$SERVICE-config` au préalable si vous souhaitez conserver vos zones.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments qui ne sont pas la propriété du module — supprimez-les vous-même :

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans conséquence |
| Lab 10 | L'enregistrement DNS A pour un domaine personnalisé | à supprimer auprès de votre fournisseur DNS |
| Lab 8 | L'attestateur Binary Authorization / clé KMS créé par le module le cas échéant | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | gérée par l'organisation ; non supprimée |

Si la suppression échoue avec l'erreur `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, c'est que GCP est encore en train de libérer les réservations d'adresses IP sans serveur (serverless) du service — attendez 20 à 30 minutes et relancez **Delete**.

---

### Notes spécifiques à TechnitiumDNS pour les tâches 3 à 6 {#technitiumdns-specific-notes-for-tasks-36}

- **C'est une console, pas un résolveur.** Rien dans les tâches 3 à 6 ne rend le DNS accessible sur Cloud Run. Pour obtenir un serveur DNS fonctionnel, Technitium a besoin d'un hôte capable d'exposer le port 53 en UDP et TCP ; la variante GKE ne le fait pas non plus (voir son guide).
- **Votre état réside dans un seul bucket.** `gcs-$SERVICE-config` contient la configuration, le compte administrateur, toutes les zones et les journaux. Faites-en une copie avant les mises à niveau et avant la suppression.
- **Le mot de passe administrateur est réservé au premier démarrage.** La valeur de Secret Manager crée `admin` une seule fois ; ensuite, modifiez le mot de passe dans la console. Une suppression suivie d'un redéploiement crée un nouveau bucket et un nouveau secret, ce qui réinitialise l'ensemble.
- **Mises à niveau.** Modifiez `application_version` (Lab 3) ; le nouveau tag est mis en miroir et déployé. Il n'y a pas de build.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées dans le formulaire ; la plateforme les définit. Certaines sont déclarées uniquement pour refléter le socle : `TechnitiumDNS_CloudRun/main.tf` ne les transmet pas, donc les modifier n'a aucun effet (ces lignes l'indiquent).

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **No** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface. Ne pas modifier sauf en cas de personnalisation du module. |
| `module_documentation` | voir `variables.tf` | **No** | URL pointant vers la documentation externe de ce module. Affichée dans l'interface de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **No** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer un ordre de déploiement. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **No** | Table explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut des variables de Services_GCP. La plateforme lit cette table (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour déterminer quels indicateurs create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent fidèlement les noms des variables booléennes de Services_GCP (1:1). create_redis et create_filestore_nfs doivent rester à false pour le parcours de déploiement automatisé : la VM NFS+Redis Compute Engine gratuite (create_network_filesystem) est obtenue par chaque déploiement automatisé ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, jamais demandée d'office par une chaîne de dépendances automatisée. |
| `module_services` | voir `variables.tf` | **No** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. |
| `credit_cost` | `40` | **No** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **No** | Impose une vérification du solde de crédits avant le déploiement. Si le paramètre est vrai (true), les utilisateurs doivent disposer de crédits suffisants pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **No** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **No** | Détermine si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur true pour qu'il apparaisse publiquement dans le catalogue ; false le réserve aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **No** | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Exige que le module Services_GCP soit déployé avant ce module. Lorsque la valeur est true, le déploiement échoue au stade du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur false pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **No** | Liste des utilisateurs pouvant afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **No** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Yes | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | E-mail du compte de service dont l'identité doit être empruntée lors de l'appel aux API GCP depuis des scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (ex. : 'deployer@my-project.iam.gserviceaccount.com') |
| `max_revisions_to_retain` | `7` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nombre maximal de révisions Cloud Run à conserver après chaque déploiement. Définissez sur 0 pour désactiver le nettoyage. Non référencé — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Mode d'application pour la politique Binary Authorization. Non référencé — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `additional_containers` | `[]` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Conteneurs SIDECAR dans le pod ajoutés au MÊME service Cloud Run que l'application principale (révision multiconteneur), partageant localhost et le cycle de vie du pod — distincts de additional_services (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole autre que HTTP/loopback que la communication de service à service de Cloud Run ne peut pas acheminer, par exemple une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (d'entrée) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) sur nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `container_resources` | voir `variables.tf` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Limites de CPU/mémoire (`cpu_request`, `mem_request` optionnelles). |
| `job_execution_wait_timeout` | `900` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant d'avorter. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai maximal externe du build. Définissez cette valeur au moins sur le produit du temps d'attente du job par (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** ID de secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Définis par les modules d'application dont les hooks post-installation écrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `prereq_subnet_cidr_override` | `""` | **No** | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** CIDR du sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, donc ce lab ne le modifie pas. |
| `redis_auth` | `""` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec l'authentification activée (AUTH), définissez ceci sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie peut être stockée dans l'état Terraform ; restreignez donc l'accès à l'état. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://host:port) ; une fois défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que variable d'environnement en clair et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajout de destinataires d'alertes et de libellés de coûts, et exécution de TechnitiumDNS sous son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Identité de l'application | Modification du nom d'affichage et de la description de l'application, épinglage de `application_version` sur un tag exact et suivi de la nouvelle révision générée |
| Lab 4 — Exécution et mise à l'échelle | Dimensionnement du CPU et de la mémoire, maintien d'une instance à chaud, lecture des paramètres d'image précompilée, et explication de la limite à une seule instance |
| Lab 5 — Ingrès, VPC et IAP | Contrôle des accès à l'URL `run.app`, ajout d'une authentification Google devant la console d'administration, et attribution d'un rôle supplémentaire au compte de service |
| Lab 6 — Variables d'environnement et secrets | Injection de variables d'environnement en clair et issues de Secret Manager, observation du déplacement automatique d'une variable nommée avec des identifiants vers Secret Manager, et ajout de libellés et d'annotations sur le service |
| Lab 7 — Sauvegarde et maintenance | Consultation des éléments copiés par la sauvegarde planifiée en l'absence de base de données, et méthode pour extraire `/etc/dns` de Technitium de son bucket |
| Lab 8 — CI/CD et intégration GitHub | Activation de Binary Authorization et lecture de la stratégie associée ; parcours (ou exécution) du pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Explication du refus des scripts SQL personnalisés sur TechnitiumDNS et rôle des champs de nommage NFS |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Protection de la console d'administration par un équilibreur de charge HTTPS global, un WAF et un CDN, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage et NFS | Lecture du point de montage GCS Fuse `/etc/dns`, ajout d'un bucket et d'un deuxième point de montage, et démonstration de la résilience d'une zone lors d'un nouveau déploiement de révision |
| Lab 12 — Base de données sous-jacente | Compréhension de la configuration « sans base de données » de TechnitiumDNS, des champs de base de données sans effet ici, et des gardes-fous lors du plan |
| Lab 13 — Jobs Cron, services additionnels et sidecars | Ajout de jobs d'initialisation chaînés, d'un job planifié qui lit le bucket `/etc/dns`, et d'un service Cloud Run compagnon |
| Lab 14 — Observabilité et santé | Lecture des sondes de TechnitiumDNS, identification des champs de sonde actifs, et ajout d'un test de disponibilité (uptime check) et d'une alerte personnalisée |
| Lab 15 — Accès et réseau | Épinglage du réseau VPC par son nom au lieu de s'en remettre à la découverte |
| Lab 16 — Cache Redis | Observation des éléments injectés par le module lorsque Redis est activé — sur une application qui ne l'utilise pas |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activation d'une journalisation d'audit détaillée et tentative d'établissement d'un périmètre VPC-SC, avec vérification de sa création effective |
