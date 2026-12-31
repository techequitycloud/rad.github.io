---
title: "Gatus sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez Gatus sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/Gatus_CloudRun.md @ ce7fdd13 sha256:44841d73bced -->

# Gatus sur Cloud Run — Guide de lab {#gatus-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Gatus_CloudRun)**

## Vue d’ensemble {#overview}

**Temps estimé :** chemin principal (tâches 1 à 2) environ 20 à 30 minutes, la plus grande partie étant consacrée à l'attente du build de l'image et du premier apply ; chaque lab de fonctionnalité 5 à 40 minutes ; l'ensemble des labs de bout en bout environ 6 heures.

Gatus est une page de statut et un moniteur de santé open source écrits en Go : il interroge une liste
d'endpoints selon son propre calendrier, évalue les conditions sur chaque réponse (code de statut, temps de
réponse, contenu du corps) et affiche les résultats sur un tableau de bord public. Le module
**Gatus on Cloud Run** construit une image enveloppe légère avec Cloud Build (`FROM ghcr.io/twin/gatus:<tag>`, le tag
étant tiré de `application_version` ; la valeur par défaut `latest` résout vers la version épinglée
`v5.36.0`) et l'exécute en tant que service Cloud Run v2 (gen2, 1 vCPU / 512 Mo)
écoutant sur le port **8080**. L'enveloppe n'ajoute que deux éléments à l'image amont : le fichier `config.yaml`
du module à l'emplacement `/config/config.yaml`, et un répertoire `/data`
vide. L'image amont est sans distribution (distroless, sans shell), il n'y a donc pas de script de point d'entrée
(entrypoint) et le binaire propre de l'image `/gatus` démarre directement.

L'image précompilée `config.yaml` définit **un endpoint d'exemple** — `https://example.org`, vérifié toutes
les 5 minutes pour un code HTTP 200 et une réponse inférieure à 5 000 ms — et stocke l'historique dans SQLite à
l'emplacement `/data/data.db`. **Ce fichier se trouve sur le propre disque du conteneur** : Gatus force
le mode de journalisation WAL de SQLite, que SQLite ne prend pas en charge sur les systèmes de fichiers réseau,
le module choisit donc délibérément de rendre l'historique éphémère plutôt que de risquer de le corrompre sur NFS.
L'historique recommence par conséquent à zéro à chaque nouvelle révision ou instance. Il n'y a
**pas de base de données** (`database_type = "NONE"`), pas de secret, pas de montage de bucket et pas de job
d'initialisation.

> **Le produit Gatus est une boucle d'arrière-plan.** Les vérifications s'exécutent sur une minuterie à
> l'intérieur du processus, sans requête entrante. Si aucune instance n'est en cours d'exécution, rien n'est vérifié
> et aucune alerte n'est déclenchée. C'est pourquoi ce module utilise par défaut `min_instance_count = 1` (une instance
> toujours en cours d'exécution) et `cpu_always_allocated = true`, et pourquoi `max_instance_count = 1` (une deuxième instance
> exécuterait chaque vérification deux fois et conserverait un historique séparé). Le lab 4 explique comment
> conserver ce comportement.

> **Modifier ce que Gatus surveille implique de reconstruire l'image.** Gatus ne possède pas d'interface
> de configuration ni d'API de rechargement ; ses endpoints, ses alertes et son contrôle d'accès résident tous
> dans `config.yaml`, qui est intégré dans l'image à partir du répertoire `scripts`
> de la configuration de l'application Gatus. Le tableau de bord n'a **pas de connexion par défaut** : toute personne
> qui accède à l'URL voit tous les endpoints et leurs résultats.

Ce lab concerne l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non la rédaction de
vérifications Gatus. C'est plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous
choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 à 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris
  la preuve que les propres vérifications de Gatus s'exécutent. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par
  groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés
  dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers
  les étapes configurer → apply → vérifier → explorer → revenir en arrière (rollback). Trois groupes (sauvegarde, SQL personnalisé,
  base de données) n'ont aucune action à effectuer car il n'y a pas de base de données ; leurs labs expliquent pourquoi et
  présentent les protections.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Gatus avec les valeurs par défaut, prouver que ses vérifications s'exécutent et trouver toutes les ressources qu'il a créées | 20 à 30 min | Base de référence (une instance toujours active) | Aucun |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter Gatus sous son propre compte de service au lieu de celui partagé par le locataire (tenant) | 20 à 25 min | Non | Barrière (fence) uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage/la description de l'application, épingler une version (release) de Gatus avec `application_version` et tracer la nouvelle image et la révision qu'elle produit | 15 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le processeur et la mémoire, comprendre pourquoi Gatus doit conserver exactement une instance active, lire la configuration du build et ajouter un libellé au service | 25 à 35 min | Non (la base de référence exécute déjà une instance) | Aucun |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app`, ajouter une authentification Google devant le tableau de bord public et accorder un rôle supplémentaire au compte de service | 15 à 30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et via Secret Manager, observer le déplacement automatique d'une variable nommée comme un secret vers Secret Manager, et attribuer des libellés/annotations au service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Comprendre pourquoi la sauvegarde de la base de données n'a rien à sauvegarder ici, et où résident réellement la configuration et l'historique de Gatus | 10 min | Non | Aucun |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Comprendre pourquoi les scripts SQL personnalisés sont refusés sur Gatus, et à quoi servent les champs de nommage NFS | 5 min | Non | Aucun |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS global, un WAF et un CDN devant le tableau de bord, sur un domaine nip.io ou personnalisé | 30 à 45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter un bucket et un point de montage GCS Fuse, et comprendre pourquoi l'historique des vérifications reste sur le disque du conteneur au lieu de NFS | 20 min | Petit | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Comprendre la configuration "sans base de données" de Gatus, quels champs de base de données n'ont aucun effet ici, et les protections au moment du plan (plan-time guards) | 10 min | Non | Aucun |
| [Lab 13](#lab-13--cron-jobs-additional-services--sidecars-group-13) | 13 | Ajout de jobs d'initialisation chaînés, d'un job planifié qui lit l'API de statut de Gatus et d'un service Cloud Run colocalisé | 30–40 min | Petit | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lecture des sondes de Gatus sur `/health`, observation des champs de sonde actifs, et ajout d'un test de disponibilité et d'une alerte personnalisée | 20 min | Petit (test de disponibilité) | Aucun |
| [Lab 15](#lab-15--access--networking-group-15) | 15 | Épinglage du réseau VPC par son nom au lieu de s'en remettre à la découverte | 10 min | Non | Aucun |
| [Lab 16](#lab-16--redis-cache-group-16) | 16 | Observation de ce que le module injecte lorsque Redis est activé — sur une application qui ne l'utilise pas | 10 min | Non | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployez Gatus depuis la plateforme RAD, prouvez que ses propres contrôles s'exécutent et localisez chaque ressource qu'il provisionne.
- Expliquez pourquoi une application de surveillance a besoin d'une instance en cours d'exécution à tout moment, où résident sa configuration et son historique de contrôles, et pourquoi l'historique n'est pas conservé sur Cloud Run.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Artifact Registry et les comptes de service partagés
  dont dépend ce module). Vous n’avez pas besoin de le déployer vous-même
  au préalable — la plateforme détecte automatiquement s’il existe déjà dans le
  projet cible et, sinon, le provisionne avant ce module (voir la tâche 1).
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

La tâche 1 ajoute `SERVICE` et `SERVICE_URL`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les données indiquées par le lab et validez. La mise à jour exécute le même pipeline de plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan (plan-time) est attendu et instructif.** Plusieurs labs vous demandent de soumettre volontairement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis faites un **Revert** avant de commencer le lab suivant — sauf si un lab indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent, sauf si vous donnez à une entrée le même nom.
- **Vérifiez en relisant l'objet déployé.** Un apply vert prouve uniquement que Terraform s'est terminé. Chaque étape *Vérifier* lit le service, le job, le compartiment (bucket), le secret ou la règle en direct, ou teste l'point de terminaison. Les tests groupés sur les modules de référence ont mis en évidence plusieurs paramètres qui s'appliquaient proprement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Gatus (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur le **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme compile l'image wrapper avec Cloud Build (`FROM ghcr.io/twin/gatus:v5.36.0`
   pour le `latest` par défaut, plus les `config.yaml` du module), crée le compartiment de sauvegardes et
   démarre le service. Il n'y a pas de base de données, pas de secret, pas de montage et pas de job d'initialisation.
   Les premiers déploiements prennent environ **10 à 15 minutes**, la majeure partie étant consacrée à la construction de l'image.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~gatus" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"
   ```

La configuration de référence avec les valeurs par défaut : 1 vCPU / 512 Mio, **CPU toujours alloué**,
`min_instance_count = 1` et `max_instance_count = 1` (exactement une instance, toujours en cours d'exécution),
gen2, trafic entrant public, pas de base de données (`database_type = "NONE"`), pas de NFS, pas de Redis et un compartiment,
`gcs-$SERVICE-backups`, que le socle crée toujours.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées (par exemple, 'my-project-123'). |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Vérifiez que Gatus répond sur son point de terminaison de santé et sert le tableau de bord :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"     # expect 200
   curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
   ```

   Attendez-vous à `200` provenant de `/health` (le chemin utilisé par les deux sondes) et au titre de page
   `Health Dashboard | Gatus`. *Le service Cloud Run est devenu sain sur exactement ces sondes lors
   de la référence du 15-08-2026 ; le titre de la page a été enregistré
   sur la variante GKE, qui exécute la même image.*

2. Prouvez que les **propres contrôles de Gatus s'exécutent**, ce qui importe pour un moniteur — une page
   qui se charge prouve uniquement que le serveur web est actif :

   ```bash
   curl -s "$SERVICE_URL/api/v1/endpoints/statuses" | python3 -c "import json,sys; \
   [print(e['name'], len(e.get('results') or []), (e.get('results') or [{}])[-1].get('success')) for e in json.load(sys.stdin)]"
   ```

   Attendez-vous à une ligne : `example`, le nombre de résultats enregistrés jusqu'à présent, et `True` pour le dernier
   d'entre eux. Les résultats s'accumulent toutes les 5 minutes (`interval` du point de terminaison d'exemple). *Le même contrôle sur
   la variante GKE a renvoyé le point de terminaison unique avec un dernier résultat réussi ; non exécuté
   sur Cloud Run.*

3. Vérifiez le câblage de démarrage :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
     | grep -E "containerPort|minScale|maxScale|cpu-throttling|path: /health"
   ```

   Attendu : `containerPort: 8080`, `minScale: '1'`, `maxScale: '1'`, `cpu-throttling: 'false'`
   (CPU toujours alloué) et `path: /health` sur les sondes de démarrage et de vivacité.

4. **Prouvez que les contrôles continuent de s'exécuter sans personne pour surveiller.** Laissez le tableau de bord fermé et n'envoyez aucune
   requête pendant au moins 20 minutes (plus longtemps que la fenêtre d'inactivité de Cloud Run d'environ 15 minutes),
   puis réexécutez l'étape 2. Avec `min_instance_count = 1`, l'instance reste active, de sorte que le nombre de résultats
   a augmenté d'environ un toutes les 5 minutes et que les horodatages dans les résultats ne présentent aucune lacune. Vérifiez par recoupement
   l'instance elle-même dans **Monitoring → Metrics explorer**, métrique
   `run.googleapis.com/container/instance_count` filtrée sur ce service : elle reste à 1 pendant
   toute la période d'inactivité. *Code uniquement ; le test de la période d'inactivité ne faisait pas partie du journal des tests.*

   > **N'utilisez pas Gatus pour se surveiller lui-même pour cela.** L'exemple intégré pointe vers un site externe,
   > de sorte que le propre scrutin de Gatus est sortant et ne compte pas comme du trafic. Un point de terminaison pointant vers
   > l'URL `run.app` de Gatus constituerait une requête entrante à chaque intervalle, ce qui maintient
   > une instance en vie par elle-même — cela masque précisément la défaillance de mise à l'échelle à zéro que cette étape recherche.

Ce que la configuration de référence a provisionné, en un coup d'œil :

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"   # none
gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"                                # none
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"                                   # the backups bucket
```

Il n'y a pas de connexion de première utilisation : le tableau de bord est public et en lecture seule. Le lab 5 montre comment y ajouter une
connexion Google.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le rapport de coûts et exécuter
> Gatus sous son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des libellés · basculer l'identité d'exécution vers un compte de service dédié · découvrir comment fonctionne la barrière optionnelle IAM-deny et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire de projet (Owner) seul ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès IAM au projet et ajoutés en tant que destinataires des alertes de surveillance. (par ex., ['admin@example.com']) |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module. (par exemple, &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **No** | Exécute cette application sous son PROPRE compte de service (cet identifiant de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié n'obtient que les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et vice-versa. À utiliser pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer un déploiement en cours peut casser une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **No** | Isole cette application au sein d'un projet partagé : ses secrets, buckets, services et jobs sont étiquetés, et une politique de refus IAM (deny) permet uniquement à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Adresses e-mail des personnes autorisées à accéder aux ressources cloisonnées de cette application lorsque fence_enabled est actif : quiconque déploie l'application et les administrateurs de secours (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "sre" }     # lowercase keys/values
dedicated_service_account_id = "gatus-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: gatus-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~gatus-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Gatus still starts and checks under the new identity (it needs no Google API access)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"   # 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application dans le tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Gatus n'a pas de secrets propres, la différence n'apparaît donc qu'une fois que vous en ajoutez un (Lab 6) :
  le compte dédié se voit accorder l'accès à ce secret, les autres ne l'ont pas.
- **Barrière (parcours de lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- La modification de `dedicated_service_account_id` après coup réoriente chaque job et le service ; effectuez cette opération
  pendant une période calme. Sa suppression replace Gatus sur le compte partagé. Tout changement d'identité
  crée une nouvelle révision, et l'historique des contrôles recommence (il réside sur le disque du conteneur
  — voir le Lab 11).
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

*Compte de service dédié vérifié sur `Odoo_CloudRun` ; la protection n'a pas non plus été exercée ici (elle nécessite des rôles au niveau de l'organisation) ; non relancé sur Gatus.*

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et la version de l'application, et suivre une montée de version jusqu'à une nouvelle image et une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · incrémenter `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"gatus"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager (par exemple, « gatus », « gatus-analytics »). |
| `application_display_name` | `"Gatus"` | Oui | Nom lisible par l'homme pour l'application. Affiché dans l'interface de la plateforme et dans la console Cloud Run (par exemple, « Gatus », « Gatus Analytics »). |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application (par exemple, « Gatus on Cloud Run »). |
| `application_version` | `"latest"` | Oui | Tag de version appliqué à l'image de conteneur. Utilisez un tag préfixé par « v » (par exemple, « latest », « v2.11.0 »). |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Gatus (lab)"                # free text
application_description  = "Gatus status page - lab"    # becomes the Cloud Run service description
application_version      = "<an exact ghcr.io/twin/gatus tag, e.g. vX.Y.Z>"   # default "latest" builds v5.36.0
```

**Ce que font les champs Gatus de ce groupe :**

- `application_display_name` est transmis à la configuration de l'application Gatus et devient le nom affiché sur la plateforme et sur le tableau de bord de surveillance. Il ne modifie pas le titre de la propre page de Gatus, qui provient de `config.yaml`.
- `application_description` est transmis à la configuration de l'application Gatus, et le socle utilise cette valeur comme description du service Cloud Run.
- `application_version` est le tag `ghcr.io/twin/gatus` avec lequel l'image wrapper est buildée `FROM`. Il est transmis en tant qu'argument de build `GATUS_VERSION` (et non `APP_VERSION`, que le socle définit lui-même). La valeur `latest` est traduite vers le `v5.36.0` épinglé, de sorte que le build par défaut soit reproductible ; toute autre valeur est utilisée telle quelle. Les tags de Gatus comportent un préfixe `v`.
- `application_name` (`gatus`) est la base de chaque nom de ressource — voir *Attention à*.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour** avec le mode avancé. Un changement de version exécute un build **Cloud Build** de l'image wrapper (quelques minutes) et crée un nouveau réplica ; la description met à jour le service en place. Le nouveau réplica démarre avec un **historique des vérifications vide** : l'historique se trouve dans la base SQLite sur le disque de l'ancienne instance (Lab 11).

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(description,spec.template.spec.containers[0].image)"
# Gatus status page - lab   …/gatus:<your tag> (or its digest)
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
```

Exécutez ensuite à nouveau l'étape 2 de la Tâche 2 : l'endpoint `example` est vérifié à nouveau sous la nouvelle version, avec une courte liste de résultats puisque l'historique a redémarré. *Montée de version, build et nouveau réplica vérifiés sur `App_CloudRun` ; non relancé sur Gatus.*

#### Pour aller plus loin {#explore-further-1}

- Ouvrez les logs du dernier build dans Cloud Build → History et recherchez `GATUS_VERSION` dans les arguments du build ; il s'agit du tag que vous avez défini (ou `v5.36.0` pour `latest`).
- Définissez à nouveau `application_version = "latest"` et comparez : l'argument de build revient au `v5.36.0` épinglé, et non à la dernière version amont.

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ou `tenant_id`) après le premier déploiement**, même si le formulaire n'émet aucun avertissement. Tous deux sont intégrés dans chaque nom de ressource ; une modification crée un service, des buckets et des secrets flambant neufs, et laisse les anciens orphelins ou les détruit — y compris le bucket des sauvegardes.
- `application_name` plus `tenant_id` doivent respecter le budget de nommage de 63 caractères — une vérification au moment du plan rejette les noms trop longs.
- Un tag qui n'existe pas fait échouer l'étape Cloud Build ; le service conserve sa révision précédente.
- Le `config.yaml` figé est écrit pour le schéma de configuration 5.x. Une future version majeure pourrait renommer des clés ; lisez les notes de version amont avant de sauter des versions majeures. *Non testé ici.*

#### Rétablir {#revert-1}

```hcl
application_display_name = "Gatus"
application_description  = "Gatus status page and health-check monitor on Cloud Run"
application_version      = "latest"
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner le conteneur de Gatus, comprendre pourquoi un moniteur doit conserver exactement une instance en cours d'exécution, et découvrir comment l'image est buildée.

**Vous allez :** augmenter le CPU et la mémoire · étiqueter et annoter le service · lire la configuration du build et le sélecteur de source d'image · voir ce que le passage à zéro instance (scale-to-zero) ferait à un moniteur, sans le laisser dans cet état.
**Durée :** 25–35 min · **Coût :** aucun au-delà de la base, qui exécute déjà une instance avec le CPU toujours alloué · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support sans déployer le conteneur Gatus. |
| `container_image_source` | `"custom"` | **Non** | Détermine la source de l'image de conteneur. Utilisez « custom » (par défaut) pour builder une image wrapper via Cloud Build avec le mapping automatique des variables d'environnement DB_*, ou « prebuilt » pour déployer directement l'image officielle de Gatus (nécessite une configuration manuelle de la base de données). |
| `container_image` | `"ghcr.io/twin/gatus"` | Oui | URI complet de l'image de conteneur à déployer. Utilise par défaut l'image officielle de Gatus provenant de GitHub Container Registry. À surcharger pour utiliser une image personnalisée ou une copie mise en miroir (par exemple, « us-docker.pkg.dev/my-project/my-repo/gatus:latest »). |
| `container_build_config` | voir `variables.tf` | Oui | Configuration de build pour Cloud Build lorsque container_image_source vaut 'custom'. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", context_path = ".", build_args = &#123;}, artifact_repo_name = "" }. |
| `enable_image_mirroring` | `true` | Yes | Met en miroir l'image de conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de GitHub Container Registry en production. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur (par exemple, « 1000m », « 2000m »). |
| `memory_limit` | `"512Mi"` | Yes | Limite de mémoire allouée à chaque instance de conteneur. (p. ex., '512Mi', '1Gi', '2Gi') |
| `min_instance_count` | `1` | Oui | Nombre minimal d'instances de conteneur Cloud Run. Définissez sur 0 pour activer la mise à l'échelle à zéro (scale-to-zero). Plage valide : 0–1000. |
| `max_instance_count` | `1` | Yes | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Plage valide : 1–1000. |
| `container_port` | `8080` | Oui | Port TCP sur lequel l'application écoute à l'intérieur du conteneur. Gatus utilise par défaut le port 8080. |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour HTTP/1.1 standard ou 'h2c' pour HTTP/2 en clair (cleartext). |
| `execution_environment` | `"gen2"` | Yes | Génération de l'environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé) pour un démarrage plus rapide et une mise en réseau améliorée. |
| `timeout_seconds` | `300` | Yes | Durée maximale en secondes que Cloud Run autorise pour une seule requête. Plage valide : 0–3600. (p. ex., 300) |
| `cpu_always_allocated` | `true` | Oui | Lorsque défini sur true (valeur par défaut du module), le conteneur Cloud Run se voit allouer du CPU à tout moment. La fonction principale de Gatus est une goroutine de surveillance intégrée au processus qui interroge chaque endpoint configuré selon son propre calendrier indépendant (par exemple, toutes les 5m) — ce travail s'effectue SANS requête HTTP entrante. La facturation basée sur les requêtes briderait donc le CPU entre les affichages de pages et bloquerait ou ignorerait silencieusement les vérifications planifiées (la boucle de surveillance EST le produit, selon le même principe que UptimeKuma). Ne basculez sur false que si vous acceptez que les vérifications soient mises en pause lorsque l'instance est inactive ou froide. |
| `enable_cloudsql_volume` | `false` | Oui | Monte l'instance Cloud SQL sur le service Cloud Run en tant que volume exposant un socket de domaine Unix pour les connexions par socket à Cloud SQL. Le point d'entrée résout automatiquement les chemins de socket vers localhost en TCP. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix du proxy d'authentification Cloud SQL est monté. (p. ex., '/cloudsql') |
| `traffic_split` | `[]` | Oui | Définit la répartition du trafic entre les réplicas Cloud Run pour les déploiements canary ou blue-green. La somme de toutes les entrées doit être exactement égale à 100. Laissez vide pour envoyer tout le trafic vers le dernier réplica. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run. |
| `service_labels` | `{}` | Yes | Libellés personnalisés appliqués spécifiquement à la ressource du service Cloud Run. |

**Pourquoi ces valeurs par défaut.** Gatus étant un petit programme en Go, 1 vCPU / 512 Mo suffisent amplement pour une poignée d'endpoints. Ses vérifications s'exécutent sur des minuteurs au sein du processus sans requête entrante, par conséquent :

- `min_instance_count = 1` maintient une instance en vie. À `0`, Cloud Run arrête l'instance environ 15 minutes après le dernier affichage de page, et à partir de ce moment-là, plus rien n'est vérifié et aucune alerte ne se déclenche.
- `cpu_always_allocated = true` maintît le processeur disponible entre les requêtes. Le texte de son formulaire indique
  qu'un processeur basé sur les requêtes bloquerait les vérifications ; l'effet est proportionnel au poids de chaque vérification,
  et quelques vérifications HTTP n'en demandent que très peu. *Non mesuré sur Gatus.* Il **ne peut pas** remplacer
  `min_instance_count = 1` : il gère le processeur tant qu'une instance existe, et non le fait qu'elle existe.
- `max_instance_count = 1`, car chaque instance exécute l'ensemble des vérifications : une deuxième instance double
  les sondes envoyées à vos points de terminaison, conserve son propre historique distinct et enverrait des alertes en double.
  Les instances ne partagent pas le fichier SQLite.

**Les champs d'image de ce groupe.**

- `container_image_source = "custom"` (par défaut) compile le wrapper avec Cloud Build :
  `GATUS_VERSION` provient de `application_version`, et le Dockerfile ainsi que `config.yaml` proviennent
  du répertoire `scripts` de la configuration de l'application Gatus. `"prebuilt"` déploierait
  `container_image` (`ghcr.io/twin/gatus`) directement, **sans le composant `config.yaml` du module**, de sorte
  que la configuration propre à l'image amont s'appliquerait. *Non testé sur ce module.* Le texte
  du champ mentionne « mapping d'environnement `DB_*` automatique » et « configuration de base de données manuelle » ;
  aucun des deux ne s'applique à Gatus, dont le wrapper n'a pas de point d'entrée et qui ne possède pas de base de données.
- `container_build_config` est fusionné avec les paramètres de build de l'application par le socle :
  tout `dockerfile_path`, `context_path` ou `artifact_repo_name` non vide que vous définissez remplace la
  valeur de l'application, vos `build_args` sont ajoutés à `GATUS_VERSION` (et peuvent la surcharger),
  et le socle ajoute ensuite `APP_VERSION`. Laissez cette valeur sur `{ enabled = true }` à moins
  d'ajouter un argument de build lu par votre propre Dockerfile ; `enabled = false` désactive le build.
- `enable_image_mirroring` détermine si le socle copie les images dans l'Artifact Registry
  du projet.
- `deploy_application = false` provisionne tout à l'exception du service Cloud Run lui-même — et
  interrompt par conséquent toute surveillance.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit           = "1000m"
memory_limit        = "1Gi"                     # headroom for many endpoints
timeout_seconds     = 600
service_labels      = { tier = "monitoring" }
service_annotations = { "lab/owner" = "<your-name>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. Une nouvelle révision est créée (les ressources, le dimensionnement, les labels et les annotations font partie du
modèle), et l'historique des vérifications recommence. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier|lab/owner|execution-environment"
```

Attendu : `memory: 1Gi`, `minScale: '1'`, `maxScale: '1'`, `cpu-throttling: 'false'`
(processeur toujours alloué), `execution-environment: gen2`, `timeoutSeconds: 600`, ainsi que votre label et
votre annotation. *Vérifié sur `App_CloudRun` ; non
réexécuté sur Gatus.*

#### Pour aller plus loin {#explore-further-2}

- Lire le build qui a généré l'image en cours d'exécution :
  `gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3` et ouvrir le dernier journal
  pour voir `GATUS_VERSION` passé en tant qu'argument de build.
- Essayez `min_instance_count = 2` avec `max_instance_count = 1` pour voir la validation au moment du plan.
- **Impact de la mise à l'échelle à zéro sur un moniteur** (facultatif, à annuler immédiatement après) : définir
  `min_instance_count = 0`, lancer un apply et n'envoyer aucune requête pendant 20 minutes. La métrique
  du nombre d'instances (tâche 2, étape 4) tombe à 0, et lorsque vous ouvrirez ensuite le tableau de bord, les résultats présenteront un trou sur
  toute la période d'inactivité — aucune vérification n'a eu lieu et aucune alerte n'a pu se déclencher. *Code uniquement ; non mesuré
  sur Gatus.*

#### Points de vigilance {#watch-out-for-2}

- `container_port` doit rester `8080`. Le module le transmet à la configuration de l'application, de sorte que
  le modifier déplace le port Cloud Run ainsi que les deux sondes vers un port sur lequel Gatus n'écoute pas,
  sauf si vous modifiez également `web.port` dans `config.yaml` et relancez le build.
- N'augmentez pas `max_instance_count` et ne répartissez pas le trafic entre deux révisions actives avec
  `traffic_split` : chaque instance active exécute l'ensemble des vérifications (ci-dessus).
- Conservez `min_instance_count = 1`. Le configurer sur `0` supprime également le test de disponibilité (lab 14).
- `execution_environment = "gen1"` n'est pas pris en charge pour les volumes GCS Fuse ou NFS ; conservez `gen2`.
- `enable_cloudsql_volume = true` est refusé lors du plan (il nécessite une base de données), et
  `cloudsql_volume_mount_path` ainsi que `container_protocol` n'ont rien à cibler ici.

#### Rétablir {#revert-2}

```hcl
cpu_limit           = "1000m"
memory_limit        = "512Mi"
min_instance_count  = 1
timeout_seconds     = 300
service_labels      = {}
service_annotations = {}
```

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent accéder à l'URL `run.app` du tableau de bord, exiger une
> connexion Google avant tout accès et attribuer un rôle supplémentaire au compte de service.

**Vous allez :** restreindre le trafic entrant (ingress) et observer le 404 distinct · choisir un mode de trafic sortant (egress) · lire (ou
appliquer) l'IAP et observer les garde-fous au moment du plan · ajouter un rôle IAM au compte de service d'exécution.
**Durée :** 15 min (entrées/sorties) ; +15 min pour l'IAP · **Coût :** nul · **Prérequis / configuration
externe :** l'IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé depuis la
Console Cloud (APIs & Services → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les
nouveaux projets. Une marque ne peut plus être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Contrôle quelles sources de trafic sont autorisées à atteindre le service Cloud Run. (p. ex., 'all', 'internal', 'internal-and-cloud-load-balancing') |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Contrôle quel trafic sortant est acheminé via le réseau VPC. |
| `enable_iap` | `false` | **No** | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google avant que les utilisateurs ne puissent accéder à Gatus. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (par ex., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Google Groups autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (par ex., ['group:engineering@example.com']) |
| `additional_cloudrun_sa_roles` | `[]` | Yes | Rôles IAM supplémentaires à accorder au compte de service Cloud Run en plus de l'ensemble standard. |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'ingress (aucune configuration externe requise) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise sur place (in-place), environ 2 minutes. Aucun changement de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite de nouveau `ingress_settings = "all"` et confirmez que `/health` renvoie à nouveau le code 200. Le trafic entrant (ingress) limite
les utilisateurs pouvant *atteindre* Gatus ; cela n'affecte pas les propres vérifications sortantes de Gatus. *Vérifié sur `App_CloudRun` ; non réexécuté sur Gatus.*

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé voit le tableau de bord.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` montre
  l'agent de service IAP comme invoqueur et aucun `allUsers`.
- **Garde-fous, sans marque :** définir `enable_iap = true` sans aucun utilisateur, ou dans un projet sans
  écran de consentement. Le plan échoue avant que la moindre modification ne soit effectuée. C'est intentionnel : activer l'IAP
  supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait l'application
  inaccessible à tout le monde.
- `vpc_egress_setting` détermine le chemin des **vérifications de Gatus**, qui sont toutes sortantes. Avec
  la valeur par défaut `PRIVATE_RANGES_ONLY`, les vérifications d'adresses privées (RFC 1918) passent par le VPC et
  tout le reste va directement sur Internet ; `ALL_TRAFFIC`chemine chaque vérification par le
  VPC et Cloud NAT. Exécutez l'étape 2 de la tâche 2 ensuite : la vérification `example` doit toujours aboutir.
  Utilisez le chemin du VPC lorsque vous souhaitez que Gatus surveille des services internes par IP privée.

#### Points de vigilance {#watch-out-for-3}

- Les trois 404 se ressemblent mais ont des significations différentes : `404 Page not found` = trafic entrant interne ;
  la page `Error 404 (Not Found)!!1` de Google = permission d'invocation manquante ; la réponse propre de Gatus =
  chemin erroné.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le `enable_cdn` du Lab 10.
- IAP est le moyen le plus simple de rendre le tableau de bord privé : Gatus n'a pas de système de connexion propre, sauf si vous ajoutez un bloc `security` à `config.yaml` et relancez un build. Si le tableau de bord est destiné à être une page de statut **publique**, désactivez IAP et conservez `ingress_settings = "all"`.
- IAP s'applique également à `/health` et à l'API de statut ; par conséquent, un outil externe qui les lit a besoin d'une identité autorisée par IAP. Les sondes de Cloud Run ne sont pas concernées.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

La désactivation de l'IAP rétablit la liaison d'invoker public.

**`additional_cloudrun_sa_roles`** ajoute des rôles IAM au niveau du projet au compte de service avec lequel la révision s'exécute (le compte partagé du tenant, ou celui dédié du lab 2). Gatus n'appelle aucune API Google (ses vérifications sont de simples requêtes réseau), il n'en a donc pas besoin ; le champ existe pour les applications qui en ont besoin. Pour le voir en action :

```hcl
additional_cloudrun_sa_roles = ["roles/monitoring.viewer"]
```

```bash
SA=$(gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)")
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~$SA" --format="value(bindings.role)" | grep monitoring.viewer
```

Le rôle est accordé à l'ensemble du compte. Par conséquent, avec le compte partagé du tenant, toutes les applications du tenant l'obtiennent — préférez d'abord le compte dédié (lab 2). Remettez la liste à `[]` pour le supprimer. *Code uniquement ; non testé dans un test enregistré.*

---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant que vous auriez placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret Secret Manager existant · observer la conversion d'une variable en clair nommée comme un identifiant en secret · ajouter une annotation de service personnalisée et des labels de service.
**Temps :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans la révision Cloud Run au moment de l'exécution. À utiliser pour la configuration non sensible de Gatus (par ex., &#123; DISABLE_TELEMETRY = "1" }). |
| `secret_environment_variables` | `{}` | Oui | Références de secret Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. (par ex., &#123; APP_SECRET = "gatus-app-secret" }) |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de rotation des secrets gérés par Secret Manager. Spécifiée sous forme de durée en secondes avec un suffixe 's'. Définissez sur null pour désactiver les notifications de rotation. (par ex., '2592000s' pour 30 jours) |
| `secret_propagation_delay` | `30` | Yes | Temps en secondes à attendre après la création d'un secret avant de continuer. Plage valide : 0–300. (par ex., 30) |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que le service référencera (un réplica géré par l'utilisateur dans votre région, ce qui satisfait les règles d'organisation limitant l'emplacement) :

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

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service (seule une référence de secret y figure), pourtant le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`. *Vérifié sur `App_CloudRun` ; non réexécuté sur Gatus.*

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec — les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` par `"604800s"` (7 jours) et vérifiez le secret créé par le module pour `LAB_PASSWORD` : `gcloud secrets describe "$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}-env-lab-password" --format="value(name.basename())" --limit=1)" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans `s` pour voir la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` planifie uniquement une notification ; rien n'est pivoté (Gatus n'a pas de mot de passe de base de données à pivoter — lab 12).
- **Gatus tire ses paramètres de `config.yaml`, et non des variables d'environnement.** Gatus développe les références `${NAME}` à l'intérieur de `config.yaml` à partir de l'environnement. C'est ainsi qu'un secret tel qu'un jeton de webhook d'alerte est censé l'atteindre, mais le fichier figé n'en référence aucun. Par conséquent, les variables de ce lab atteignent le conteneur et ne changent rien jusqu'à ce que `config.yaml` les utilise (un nouveau build). L'exemple du formulaire, `DISABLE_TELEMETRY`, n'est pas un paramètre de Gatus.
- **Ne définissez jamais `PORT`.** Cloud Run le définit à partir de `container_port` et rejette une révision qui le définit.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, et appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** comprendre pourquoi la sauvegarde de base de données du socle n'a rien à sauvegarder sur ce module, et où résident réellement la configuration et l'historique de Gatus.

**Vous allez :** confirmer qu'aucun job d'export n'existe · constater que `backup_retention_days` n'a rien sur quoi agir · voir le plan refuser un import · apprendre ce qu'il y a à protéger. **Durée :** 10 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Expression Cron définissant le moment où s'exécute le job de sauvegarde automatisée de la base de données. Laissez vide pour désactiver les sauvegardes planifiées. (par ex., '0 2 * * *' pour tous les jours à 02:00 UTC) |
| `backup_retention_days` | `7` | Yes | Nombre de jours pendant lesquels conserver les fichiers de sauvegarde dans le bucket de sauvegarde GCS. (par ex., 7, 30) |
| `enable_backup_import` | `false` | **Non** | Déclenche un job d'import de base de données unique lors du déploiement. Configurez backup_source, backup_file et backup_format avant d'activer. |
| `backup_source` | `"gcs"` | **No** | Système source à partir duquel le fichier de sauvegarde est récupéré. Utilisez 'gcs' ou 'gdrive'. Utilisé uniquement lorsque enable_backup_import est à true. |
| `backup_file` | `"backup.sql"` | **No** | Nom du fichier de sauvegarde à importer. Utilisé uniquement lorsque enable_backup_import est à true. (par ex., 'backup.sql') |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde à importer. (par ex., 'sql', 'gz', 'tar', 'auto') |

**Ce qui s'applique ici.** Le job d'export du socle, sa planification et l'import fonctionnent sur une base de données Cloud SQL ou, pour un site sans base de données, sur son dossier situé sur le disque partagé et ses buckets. Gatus ne possède rien de tout cela : avec `database_type = "NONE"`, le socle ne trouve aucune instance, et il n'y a ni montage NFS ni bucket propre. Il ne crée donc aucun job `db-export` ou `files-export` ni aucun planificateur (scheduler) ; `backup_schedule` ne change donc rien. Le bucket de sauvegardes `gcs-$SERVICE-backups` est tout de même créé, et `backup_retention_days` n'a rien sur quoi agir : il ne s'agit pas d'une règle de cycle de vie de bucket, mais de la durée après laquelle un job de sauvegarde supprime ses propres archives, et ce site ne comporte aucun job de sauvegarde. `enable_backup_import = true` est refusé au moment du plan. `backup_source` et `backup_format` ne sont lus que par un import, tout comme `backup_file` (un nom de fichier brut que le socle rechercherait dans le bucket de sauvegardes).

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_retention_days = 21          # no effect here: this site has no backup job
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Mise à jour**. Ce site ne comporte aucun job de sauvegarde, la valeur n'a donc rien à traiter ; le service n'est pas modifié. Environ 1 minute.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-db-export"   # none
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" | grep "$SERVICE"                       # none
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle            # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

Soumettez maintenant `enable_backup_import = true` et lisez l'erreur du plan : *"enable_backup_import = true needs something to restore into: this site has no database (database_type = "NONE"), no folder on the shared disk (enable_nfs) and no bucket of its own."* Rien n'est modifié.
*La protection se trouve dans la validation du socle (avant l'existence de la sauvegarde de fichiers pour les sites sans base de données, son message était "requires database_type to be set to a valid database engine") ; le nouveau message n'a pas été lu sur Gatus ; la configuration "sans base de données" est prouvée sur `App_CloudRun` ; non réexécuté sur Gatus.*

**Ce qu'il y a à protéger.** Gatus conserve deux éléments, et aucun d'eux ne se trouve dans un bucket :

- **La configuration** (les points de terminaison, les conditions, les alertes et le contrôle d'accès) se trouve dans `config.yaml`, au sein du répertoire `scripts` de la configuration de l'application Gatus, figée dans l'image. Conservez-la dans un gestionnaire de versions ; ce fichier *est* votre sauvegarde.
- **L'historique des vérifications** est le fichier SQLite `/data/data.db` situé sur le propre disque de l'instance. Il est perdu à chaque nouvelle révision ou instance, par conception (le lab 11 explique pourquoi). Il n'y a donc rien de durable à sauvegarder sur Cloud Run. Si vous avez besoin d'enregistrements de disponibilité à long terme, configurez Gatus pour qu'il envoie des alertes à un système qui les conserve, ou utilisez la variante GKE avec un volume persistant (block volume).

#### Points de vigilance {#watch-out-for-5}

- Rien ne supprime ce que vous copiez dans le bucket de sauvegardes : `backup_retention_days` s'applique uniquement aux propres archives d'un job de sauvegarde, et ce site ne comporte aucun job de sauvegarde.
- Le bucket de sauvegardes est supprimé avec le déploiement (`force_destroy`).

#### Rétablir {#revert-5}

```hcl
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer Binary Authorization pour le service, observer ce qu'il fait et ne fait pas, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre depuis le service et ses dépendances associées · observer une vérification au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build lors d'un push · *(externe)* promouvoir une release à travers dev → staging → prod.
**Durée :** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Coût :** nul (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour CI/CD uniquement — un dépôt GitHub que vous contrôlez et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit une installation de l'application Cloud Build GitHub. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Active un déclencheur Cloud Build qui compile et déploie automatiquement l'application lorsque du code est poussé vers le dépôt GitHub configuré. |
| `github_repository_url` | `""` | Oui | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Yes | Jeton d'accès personnel GitHub (PAT) utilisé pour authentifier Cloud Build auprès du dépôt GitHub. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application GitHub Cloud Build. Préféré pour les dépôts au niveau de l'organisation. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Configuration avancée pour le déclencheur Cloud Build. Utilisé uniquement lorsque enable_cicd_trigger est à true. |
| `enable_cloud_deploy` | `false` | **Non** | Bascule le pipeline CI/CD vers un pipeline managé Google Cloud Deploy. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. Utilisé uniquement lorsque enable_cloud_deploy est à true. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `cicd_enable_cloud_deploy` | `false` | Yes | Détermine si le déclencheur CI/CD Cloud Build crée des versions Google Cloud Deploy (true) ou met directement à jour le service Cloud Run (false). |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images sont refusées uniquement lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Binary Authorization (pas de configuration externe) :

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` est déclaré sur ce module (groupe 0) mais **n'est pas transmis** par `Gatus_CloudRun/main.tf`. Par conséquent, la valeur par défaut du socle (`ALWAYS_ALLOW`) s'applique quel que soit votre paramétrage ; Binary Authorization est enregistré sur le service, mais rien n'est bloqué.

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

Attendez-vous à un trigger dont le nom contient votre tenant et le nom de votre application, ainsi qu'un nouveau build (et une nouvelle révision) pour chaque push sur la branche. *Binary Authorization vérifié sur `App_CloudRun` ; le pipeline GitHub constitue une configuration externe et ne fait pas partie de cet enregistrement.*

Gatus est déjà construit à partir d'un Dockerfile (le Dockerfile wrapper et `config.yaml` dans le répertoire `scripts` de la configuration de l'application Gatus). Un dépôt contenant ces deux fichiers suffit donc au déclencheur (trigger) pour le compiler. C'est également l'endroit idéal pour votre `config.yaml` : avec CI/CD activé, un commit modifiant les points de terminaison surveillés lance leur build et leur déploiement.

#### Pour aller plus loin {#explore-further-5}

- **Garde-fous.** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent au moment du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services des étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- Une politique plus stricte (`REQUIRE_ATTESTATION`) est définie dans `Services_GCP`, et non ici. Elle s'applique à l'ensemble du projet et refuse toute image qui n'a pas été signée par chaque attestateur spécifié dans la politique, y compris lors des retours arrière.
- Cloud Deploy est un **second chemin de code** : chaque étape possède son propre service et ses propres jobs. Sur Gatus, chaque service d'étape exécuterait chaque vérification dans `config.yaml`, ce qui signifie que trois étapes impliquent trois moniteurs sondant les mêmes endpoints et envoyant leurs propres alertes. Les services d'étape sont également toujours créés avec `min_instance_count = 0`, de sorte que les vérifications d'une étape s'arrêtent dès qu'elle est inactive. *Non testé sur Gatus.*
- Le jeton GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** comprendre que les scripts SQL personnalisés nécessitent une base de données et que le module les refuse au lieu de ne rien faire silencieusement.

**Vous allez :** soumettre la fonctionnalité et lire le refus au moment du plan · découvrir le rôle des deux champs NFS renseignés dans ce groupe.
**Durée :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Exécute des scripts SQL personnalisés depuis un bucket GCS sur la base de données de l'application après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Yes | Nom du bucket GCS contenant les scripts SQL à exécuter. Requis lorsque enable_custom_sql_scripts est à true. |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe de chemin au sein du bucket GCS à partir duquel les scripts SQL sont synchronisés et exécutés. Requis lorsque enable_custom_sql_scripts est à true. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécute les scripts SQL personnalisés en tant qu'utilisateur racine de la base de données. Utilisé uniquement lorsque enable_custom_sql_scripts est à true. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Nom du volume Cloud Run utilisé pour le montage NFS. (par ex., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour en découvrir une automatiquement ou en créer une. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour la VM GCE NFS intégrée (inline). L'ID de déploiement est ajouté pour garantir l'unicité. (par ex., 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est recherché ou créé par la plateforme. |

Des scripts SQL personnalisés s'exécutent sur la base de données Cloud SQL de l'application. Gatus n'en a pas — sa
configuration est `config.yaml` intégrée dans l'image, et son historique est un fichier SQLite local.

Les trois champs NFS de ce groupe appartiennent au Lab 11 : `nfs_instance_name` cible une VM serveur NFS spécifique au lieu de découvrir automatiquement celle de Services_GCP, `nfs_instance_base_name` nomme une
VM NFS intégrée dans un déploiement autonome, et `nfs_volume_name` est le nom du volume dans la
révision. Les trois sont transmis au socle mais ne sont lus que lorsque `enable_nfs = true`,
que Gatus laisse désactivé.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<any-bucket>"
custom_sql_scripts_path   = "sql"
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour**. Le plan échoue : *"enable_custom_sql_scripts = true requires database_type to be set to a valid database engine (not "NONE")."* Rien n'est modifié. `custom_sql_scripts_use_root` est lu uniquement par ce job.

#### Étape 3 — Vérifier {#step-3--verify-7}

La dernière opération du déploiement affiche l'échec du plan et le service dessert toujours sa
révision actuelle (`curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"` → 200). *La protection se trouve dans la
validation du socle ; « pas de base de données » est prouvé sur `App_CloudRun`.*

#### Rétablir {#revert-7}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer le tableau de bord de Gatus derrière un équilibreur de charge HTTPS global avec un pare-feu
> d'application Web, un CDN optionnel et un nom d'hôte doté d'un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et commute le trafic entrant) · atteindre
le tableau de bord sur un nom d'hôte automatique `nip.io` · prouver que les sondes XSS et d'injection SQL sont bloquées · activer
le CDN.
**Durée :** 30 à 45 min (le provisionnement du certificat domine) · **Coût :** oui — une règle de transfert globale, une IP statique et une politique Cloud Armor sont facturées tant qu'elles existent · **Prérequis /
configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Active une politique de sécurité WAF Cloud Armor placée derrière un équilibreur de charge HTTPS global (Global HTTPS Load Balancer). |
| `admin_ip_ranges` | `[]` | Yes | Liste des plages CIDR IP autorisées pour l'accès administratif. (ex. ['203.0.113.0/24']) |
| `application_domains` | `[]` | Yes | Liste des noms de domaine personnalisés à associer à l'équilibreur de charge Cloud Armor. Uniquement utilisé lorsque enable_cloud_armor est à true. (ex. : ['analytics.example.com']) |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS mondial. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. |
| `max_images_to_retain` | `7` | Yes | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry. Définir à 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Yes | Lorsque cette valeur est à true, supprime automatiquement les images de conteneur sans tag d'Artifact Registry.  REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de Services_GCP, soit 30. |
| `image_retention_days` | `30` | Yes | Nombre de jours après lesquels les images de conteneur peuvent être supprimées d'Artifact Registry. Définir à 0 pour désactiver la suppression basée sur l'âge. (ex. : 30)  REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de Services_GCP, soit 30. |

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

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# The dashboard through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles
incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE et un bannissement basé sur le débit, et les deux
URL de sonde renvoient **403**. *Vérifié sur `Odoo_CloudRun` ; non réexécuté sur Gatus.*

#### Pour aller plus loin {#explore-further-6}

- **Domaine personnalisé :** créez un enregistrement `A` pour `gatus.<your-domain>` pointant vers `LB_IP`, puis définissez
  `application_domains = ["gatus.<your-domain>"]`. Surveillez le certificat avec
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le protocole HTTP sur le port 80 redirige vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- Vérifiez les accès au CDN avec `curl -sI "https://$LB_HOST/" | grep -i -E "age|cache"` lors de requêtes répétées.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-7}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- Pointez votre navigateur vers le nom d'hôte de l'équilibreur de charge une fois que Cloud Armor est actif ; l'URL `run.app` est
  fermée.
- Le tableau de bord et l'API de statut de Gatus sont des requêtes `GET` en lecture seule, de sorte que les règles de corps OWASP ont
  peu de choses à inspecter. Le bannissement basé sur le débit compte les requêtes par IP cliente : un script qui interroge très souvent l'API de statut via l'équilibreur de charge peut se faire bannir. *Non testé sur Gatus.*
- Le module ne définit aucune politique de cache CDN propre, les valeurs par défaut de Cloud CDN décident donc de ce qui est mis en cache.
  Une page de statut n'est utile que si elle est à jour ; vérifiez les en-têtes `age` et de cache ci-dessus et
  assurez-vous que l'API de statut ne sert pas de données obsolètes avant de vous fier au CDN.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est actif.
- `image_retention_days`, `max_images_to_retain` et `delete_untagged_images` ne peuvent pas nettoyer
  l'Artifact Registry partagé que Services_GCP possède (voir le tableau).
- Ne combinez pas le CDN avec IAP (Lab 5).
- L'équilibreur de charge modifie uniquement la manière dont les utilisateurs accèdent au tableau de bord. Les propres vérifications de Gatus sont sortantes
  et ne sont pas affectées.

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

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** ajouter un bucket et un point de montage GCS Fuse, et comprendre pourquoi l'historique des vérifications de Gatus
> est délibérément exclu du stockage réseau sur Cloud Run.

**Vous allez :** ajouter un bucket et le monter en lecture seule · relire le point de montage depuis la révision · découvrir ce que
`enable_nfs` ferait sur l'historique SQLite de Gatus, et pourquoi le module le laisse désactivé.
**Durée :** 20 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent un anneau de clés KMS et des clés ; elles n'ont pas été exercées lors du test de groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **No** | Liste des buckets GCS à provisionner en même temps que le déploiement Gatus. Gatus ne nécessite pas de stockage de fichiers ; laissez la valeur par défaut sauf si vous avez besoin de buckets supplémentaires. |
| `enable_nfs` | `false` | **No** | Provisionne un dossier réseau partagé (NFS) et le monte dans le service Cloud Run. Nécessite l'environnement d'exécution gen2. ATTENTION pour Gatus : son magasin d'historique SQLite optionnel intègre en dur le mode journal WAL (aucune option de configuration ne le désactive), et la documentation officielle de SQLite prévient que le WAL n'est pas pris en charge sur les systèmes de fichiers réseau. Cloud Run ne disposant pas d'option block-PVC, il n'existe pas de chemin de persistance totalement sûr pour l'historique de Gatus sur cette plateforme — le module utilise par défaut un stockage éphémère (l'historique est réinitialisé lors du redémarrage ou du redéploiement) ; n'activez cette option que si vous acceptez le risque de corruption, ou déployez Gatus_GKE avec stateful_pvc_enabled à la place. |
| `nfs_mount_path` | `"/data"` | **No** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Utilisé uniquement lorsque enable_nfs est défini sur true. Par défaut /data pour correspondre au chemin de stockage intégré de Gatus (/data/data.db) — consultez l'avertissement concernant enable_nfs ci-dessus avant d'activer. (par ex., '/data') |
| `gcs_volumes` | `[]` | **No** | Liste de buckets GCS à monter en tant que volumes du système de fichiers à l'intérieur du conteneur à l'aide de GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **No** | Lorsque cette valeur est à true, crée un trousseau de clés KMS CMEK et accorde au compte de service GCS le rôle de chiffreur/déchiffreur Cloud KMS. |
| `enable_artifact_registry_cmek` | `false` | **No** | Lorsque cette valeur est à true, crée une clé KMS Artifact Registry et active le chiffrement au repos des images de conteneur avec une clé gérée par le client. |

**Comment Gatus utilise ce groupe.** Il ne l'utilise pas. La configuration de l'application Gatus n'ajoute aucun bucket
et aucun point de montage, de sorte que le seul bucket est le `gcs-$SERVICE-backups` du socle, et `gcs_volumes`
commence vide — tout ce que vous ajoutez vous appartient, sans aucun élément du module à reformuler.

**Where the history lives, and why.** `config.yaml` stocke l'historique des vérifications dans SQLite à
`/data/data.db`, sur le propre disque du conteneur. Gatus force le mode journal **WAL** de SQLite (il
n'y a aucun paramètre pour le désactiver), et la documentation de SQLite indique que WAL ne fonctionne pas sur les
systèmes de fichiers réseau, car il repose sur une mémoire partagée entre les processus utilisant le fichier. Cloud Run
n'offre qu'un stockage réseau (GCS Fuse ou NFS), il n'y a donc pas d'emplacement sûr pour ce fichier ici, et
le module a choisi un historique qui se réinitialise plutôt qu'un historique pouvant être corrompu silencieusement. La variante GKE
peut le placer sur un véritable volume de blocs à la place.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "lab-files", versioning_enabled = true },   # a new bucket
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "lab-files"
  { name = "lab-files", bucket_name = "", mount_path = "/mnt/lab-files", readonly = true },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-lab-files` et une nouvelle révision avec le point de montage ; l'historique des vérifications recommence.
Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|readOnly"
# expect the lab-files bucket mounted read-only at /mnt/lab-files
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"   # 200
```

L'image Gatus n'a pas de shell, vous ne pouvez donc pas lister le point de montage depuis l'intérieur du conteneur ; la
définition du volume de la révision ci-dessus constitue la relecture. Gatus lui-même ne lit pas le point de montage — il
lit uniquement `/config/config.yaml`. *Les montages GCS Fuse et la création de compartiments ont été vérifiés sur
`Odoo_CloudRun` ; non réexécutés sur Gatus.*

#### Pour aller plus loin {#explore-further-7}

- `manage_storage_kms_iam = true` chiffre les compartiments avec une clé gérée par le client ; vérifiez avec
  `gcloud storage buckets describe "gs://gcs-$SERVICE-lab-files" --format="value(default_kms_key)"`.
- **`enable_nfs = true` — à lire, ne pas appliquer.** Cela monterait le partage NFS partagé à
  `nfs_mount_path`, qui pointe par défaut vers `/data` — exactement là où vit `data.db` — de sorte que l'historique
  survivrait aux nouvelles révisions, mais sur le système de fichiers que SQLite signale comme non compatible avec le mode WAL. Cloud Run
  peut également exécuter les révisions sortante et entrante côte à côte lors d'une mise à jour, soit deux processus
  sur un même fichier WAL. Le texte du formulaire pour `enable_nfs` dit la même chose : ne l'activez que si vous acceptez le
  risque de corruption. *Non testé sur Gatus.*

#### Points de vigilance {#watch-out-for-8}

- La suppression d'une entrée de `storage_buckets` supprime ce bucket et son contenu (`force_destroy`
  vaut true par défaut).
- L'historique des vérifications est réinitialisé à **chaque** nouvelle révision, y compris celles créées par ce lab. C'est
  prévu, et non une perte de données que vous pouvez corriger avec un compartiment.
- Monter quoi que ce soit à `/config` masquerait le `config.yaml` intégré ; Gatus démarrerait alors
  sans sa configuration.

#### Rétablir {#revert-9}

```hcl
storage_buckets = []     # DELETES gs://gcs-<SERVICE>-lab-files and its objects
gcs_volumes     = []
enable_nfs      = false
```

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** comprendre la configuration "sans base de données" du module et les contrôles qui garantissent sa cohérence.

**Vous allez :** confirmer l'absence de base de données ou de proxy Cloud SQL · voir le plan refuser la rotation ·
apprendre quels champs de ce groupe n'ont aucun effet sur ce module, et utiliser celui qui en a un.
**Temps :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"NONE"` | **No** | Moteur de base de données. Gatus n'a pas de base de données externe (son stockage d'historique optionnel est un fichier SQLite local), cette valeur prend donc la valeur par défaut NONE. (par ex., 'NONE') |
| `application_database_name` | `"gatus"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL. (par ex., 'gatus') REMARQUE : cette valeur ne nomme PAS la base de données. Les deux modules socles (Foundations) déduisent le nom réel de la base de données du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : modifier cette valeur ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"gatus"` | Oui | Nom d'utilisateur de l'utilisateur de base de données créé pour l'application Gatus. (par ex., 'gatus') REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux modules socles (Foundations) déduisent l'utilisateur réel du NOM DE SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : modifier cette valeur ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **No** | Longueur en caractères du mot de passe de l'utilisateur de base de données généré aléatoirement. Plage valide : 16 à 64 caractères (par ex. 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, de sorte qu'aucun retour arrière n'est possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après un événement de rotation de mot de passe de base de données avant de redémarrer le service Cloud Run (ex. 90). |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante à utiliser. Laissez vide pour découvrir automatiquement une instance gérée par Services_GCP. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour l'instance Cloud SQL intégrée (inline) créée lorsqu'aucun instance existante n'est trouvée. L'ID de déploiement est ajouté pour garantir l'unicité (ex. 'app-sql'). |
| `db_password_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire pour exposer le secret du mot de passe de la base de données aux côtés de la variable standard DB_PASSWORD. Laissez vide pour n'utiliser que DB_PASSWORD. |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire pour exposer l'hôte de la base de données aux côtés de la variable standard DB_HOST. Laissez vide pour n'utiliser que DB_HOST. |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire pour exposer l'utilisateur de la base de données aux côtés de la variable standard DB_USER. Laissez vide pour n'utiliser que DB_USER. |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire pour exposer le nom de la base de données aux côtés de la variable standard DB_NAME. Laissez vide pour n'utiliser que DB_NAME. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire pour exposer le port de la base de données aux côtés de la variable standard DB_PORT. Laissez vide pour n'utiliser que DB_PORT. |
| `service_url_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire pour exposer l'URL du service Cloud Run aux côtés du CLOUDRUN_SERVICE_URL standard. Laissez vide pour n'utiliser que CLOUDRUN_SERVICE_URL. |
| `enable_postgres_extensions` | `false` | Oui | Active l'installation des extensions PostgreSQL listées dans postgres_extensions après le provisionnement de la base de données. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste d'extensions de base de données. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_postgres_extensions = true. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste d'extensions de base de données. |
| `enable_mysql_plugins` | `false` | Oui | Active l'installation de plugins MySQL. Non applicable à Gatus (PostgreSQL uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste de plugins de base de données. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer. Non applicable à Gatus (PostgreSQL uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste de plugins de base de données. |

**Ce qui s'applique ici.** La configuration de Gatus définit `database_type = "NONE"`, et le
socle récupère le type de base de données à partir de la configuration de l'application, et non à partir du formulaire : le
champ `database_type` est transmis par `Gatus_CloudRun/main.tf` puis ignoré, de sorte que
le modifier ne provisionne rien (`Gatus_Common/main.tf` définit `database_type = "NONE"`, et le
socle lit le type de base de données uniquement à partir de là). Le formulaire propose néanmoins `POSTGRES` comme
option. En l'absence de base de données, le socle ne crée aucune base de données, aucun utilisateur, aucun secret de mot de passe
ni aucun job de base de données, par conséquent, dans ce groupe :

- `application_database_name` et `application_database_user` sont transmis à la configuration
  de l'application, ce qui définit un nom de base de données et un utilisateur vides — ils ne modifient rien.
- `database_password_length`, `enable_auto_password_rotation` et
  `rotation_propagation_delay_sec` agissent sur un mot de passe qui n'existe pas.
- `sql_instance_name` et `sql_instance_base_name` nomment une instance Cloud SQL à utiliser ou à créer ;
  aucune n'est utilisée.
- `db_host_env_var_name`, `db_user_env_var_name`, `db_name_env_var_name` et
  `db_port_env_var_name` ajoutent des alias qui ne feraient que répéter les valeurs fictives `DB_*` (ci-dessous) ;
  `db_password_env_var_name` n'ajoute rien, car il nécessite une base de données.
- `enable_postgres_extensions`/`postgres_extensions` et `enable_mysql_plugins`/`mysql_plugins`
  installent des extensions ou des plugins dans une base de données de ce moteur ; les deux activations sont refusées au moment
  du plan ici.
- **`service_url_env_var_name` est le seul champ actif** : il ajoute une variable contenant l'URL propre
  du service. Gatus ne la lit pas, mais cela illustre le mécanisme.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
service_url_env_var_name = "LAB_PUBLIC_URL"   # live: injects the service URL
```

Ensuite, séparément, soumettez chacun d'eux et lisez l'erreur du plan (rien n'est modifié) :

```hcl
enable_auto_password_rotation = true     # refused: needs a database engine
enable_postgres_extensions    = true     # refused: needs a PostgreSQL engine
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. La première modification crée une nouvelle révision avec la variable supplémentaire. Les deux autres échouent
lors de la phase de plan avec *"enable_auto_password_rotation = true requires database_type to be set to a valid
database engine (not "NONE")."* et *"enable_postgres_extensions = true requires database_type to
be a PostgreSQL variant …"*.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "LAB_PUBLIC_URL|DB_HOST|DB_PORT"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -c -E "cloudsql|DB_PASSWORD"                                                            # 0
```

Résultat attendu : `LAB_PUBLIC_URL` défini sur l'URL `https://…run.app` du service, les valeurs de paramètre d'espace réservé `DB_HOST` et
`DB_PORT` (le socle injecte `DB_*` quel que soit le type de base de données ; Gatus les ignore),
et aucun volume ou mot de passe Cloud SQL. *`database_type = "NONE"` avec
`enable_cloudsql_volume = false` est éprouvé sur `App_CloudRun`.*

#### Points de vigilance {#watch-out-for-9}

- Les règles de validation au moment du plan lisent la variable `database_type` du formulaire. La définir sur un moteur laisserait passer ces
  fonctionnalités au-delà de leurs contrôles alors que le socle ne provisionne toujours aucune base de données ; laissez-la sur
  `NONE`.

#### Rétablir {#revert-10}

```hcl
service_url_env_var_name      = ""
enable_auto_password_rotation = false
enable_postgres_extensions    = false
```

---

### Lab 13 — Tâches cron, services additionnels et sidecars (Groupe 13) {#lab-13--cron-jobs-additional-services--sidecars-group-13}

> **Objectif :** exécuter vos propres charges de travail aux côtés de Gatus (des jobs ponctuels, un job planifié et un
> service Cloud Run auxiliaire) et voir comment l'URL du service auxiliaire atteint le conteneur principal.

**Vous allez :** ajouter une paire de jobs d'initialisation chaînés · ajouter un job nocturne qui lit l'API de statut
de Gatus · déployer un service auxiliaire et voir son URL injectée.
**Durée :** 30 à 40 min · **Coût :** faible (un service supplémentaire, mise à l'échelle à zéro) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés une seule fois pendant le déploiement pour initialiser l'application. Gatus n'a pas de base de données externe et n'a pas besoin de job d'init par défaut — son magasin d'historique SQLite s'initialise au premier démarrage ; cette liste est disponible pour tout job d'amorçage fourni par l'opérateur. |
| `cron_jobs` | `[]` | Yes | Liste des tâches planifiées récurrentes déployées en tant que jobs Cloud Run déclenchés par Cloud Scheduler. |
| `additional_services` | `[]` | Yes | Liste de services Cloud Run supplémentaires déployés aux côtés de l'application principale. |

Gatus n'a **pas de job d'initialisation par défaut** — son fichier SQLite se crée de lui-même au premier démarrage —
donc `initialization_jobs` vous revient entièrement. La configuration de Gatus relaie chaque entrée
en complétant les valeurs par défaut pour tout ce que vous omettez (1 vCPU / 512 Mio, 1200 s de délai d'expiration, un
nouvel essai, `execute_on_apply = false`). **Nommez toujours un `image` :** l'image Gatus n'a pas de shell, donc
un job qui se replie sur l'image de l'application ne peut pas exécuter `/bin/sh -c …`. Un job ne peut pas non plus
voir l'historique de Gatus, qui se trouve sur le propre disque de l'instance de service ; utilisez plutôt l'API de statut.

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
  name = "status-report", schedule = "17 3 * * *", image = "curlimages/curl:8.10.1"
  env_vars = { GATUS_URL = "<your SERVICE_URL>" }        # from Task 1
  command = ["/bin/sh", "-c"], args = ["curl -fsS \"$GATUS_URL/api/v1/endpoints/statuses\" | head -c 2000"]
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
additional_services = [{
  name = "hello", image = "us-docker.pkg.dev/cloudrun/container/hello", port = 8080
  output_env_var_name = "LAB_HELLO_URL"                   # injected into Gatus's container
}]
```

`execute_on_apply = true` est défini explicitement car la configuration de Gatus lui attribue par défaut
`false` pour vos jobs.

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-status-report` avec son déclencheur
de planificateur, et le service auxiliaire, puis exécute les deux jobs d'init dans l'ordre. Le service principal reçoit une
nouvelle révision portant `LAB_HELLO_URL`. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
for J in lab-first lab-second; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs run "$SERVICE-status-report-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-status-report\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                     # the start of the status JSON
gcloud run services list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE" \
  --format="table(metadata.name,status.url)"                   # the main service and the sibling
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 LAB_HELLO_URL
```

Attendu : les deux jobs d'initialisation ont réussi, `lab-second` après `lab-first` ; l'exécution manuelle du cron consigne le début du JSON de statut (l'endpoint `example` et ses résultats) ; un deuxième service existe ; et `LAB_HELLO_URL` contient l'URL du service jumeau. *L'ordre des jobs et le planificateur ont été vérifiés sur `Odoo_CloudRun` ; le paramètre `additional_services` fourni par l'appelant a été vérifié sur `App_CloudRun` ; pas de réexécution sur Gatus.*

#### Pour aller plus loin {#explore-further-8}

- Définissez `paused = true` sur l'entrée cron et relancez un apply : le job du planificateur devient `PAUSED`.
- L'ingress du service jumeau est configuré par défaut sur interne uniquement, de sorte que `curl` depuis votre ordinateur renvoie une erreur 404 sur l'ingress interne, tandis qu'un job à l'intérieur du VPC y accède.

#### Points de vigilance {#watch-out-for-10}

- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.
- La requête du job cron vers l'API de statut est une requête entrante vers Gatus. Une fois par nuit est
  inoffensif ; n'utilisez pas de job fréquent pour « maintenir Gatus au chaud » — `min_instance_count = 1` est ce qui
  s'en charge (Lab 4).
- Une entrée `additional_services` hérite de `cpu_always_allocated` du service principal, qui est
  `true` sur Gatus, de sorte que le service auxiliaire est facturé pour un processeur toujours actif pendant qu'une instance s'exécute et est soumis
  au minimum de 1 vCPU / 512 Mio. Il est sondé par HTTP sur `/` par défaut ; choisissez une image qui
  répond à cet endroit.
- Gatus peut surveiller le service auxiliaire : son URL arrive sous forme de `LAB_HELLO_URL`, et un point de terminaison dans
  `config.yaml` avec `url: "${LAB_HELLO_URL}"` le vérifierait — après un rebuild. Avec l'entrée
  interne uniquement du service auxiliaire, Gatus ne l'atteint que si sa sortie transite par le VPC
  (`vpc_egress_setting = "ALL_TRAFFIC"`, Lab 5). *Non testé.*

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
additional_services = []
```

Vos jobs, le déclencheur et le service auxiliaire sont supprimés ; le service principal reçoit une révision
sans `LAB_HELLO_URL`.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** lire les sondes de Gatus, voir quels champs de sonde sont actifs, puis ajouter un test de disponibilité
> et votre propre alerte — afin que quelque chose en dehors de Gatus remarque si Gatus lui-même s'arrête.

**Vous allez :** lire les sondes actives · ajouter un test de disponibilité sur `/health` · ajouter une alerte de volume
de requêtes · voir quels champs de sonde sont inactifs.
**Durée :** 20 min · **Coût :** faible (le test de disponibilité) · **Prérequis :** `support_users`
(Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration pour la sonde de démarrage Cloud Run. Gatus expose /health pour les contrôles de santé. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `health_check_config` | see `variables.tf` | Yes | Configuration de la sonde de vivacité de Cloud Run. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Google Cloud Monitoring uptime check. Example: &#123; enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration pour la sonde de démarrage Cloud Run transmise à Gatus_Common. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration pour la sonde de vivacité Cloud Run transmise à Gatus_Common. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 3 }. |

**Les sondes actives proviennent de `startup_probe` et de `liveness_probe`**, que le wrapper
Gatus transmet à la configuration de l'application Gatus, laquelle les remet au socle :

- `startup_probe` — **HTTP** `GET /health`, délai initial de 30 s, délai d'expiration de 10 s, toutes les 10 s, jusqu'à
  30 échecs.
- `liveness_probe` — **HTTP** `GET /health`, délai initial de 30 s, délai d'expiration de 10 s, toutes les 30 s, 3
  échecs.

`/health` est le propre point de terminaison de santé de Gatus ; la version de référence du 2026-08-15 s'est initialisée correctement avec exactement
ces sondes. L'interface front-end de Cloud Run interceptant `/healthz` (avec une sonde de disponibilité (readiness) `z`), et non `/health`, le
même chemin fonctionne également pour un contrôle externe.

`startup_probe_config` et `health_check_config` sont déclarés et transmis, mais le socle utilise plutôt les sondes de la configuration de l'application, si bien que leur modification n'a aucun effet sur la révision.

**Qui surveille le surveillant ?** Gatus vous alerte lorsque *vos* points de terminaison échouent, mais rien dans Gatus ne vous prévient lorsque Gatus lui-même s'arrête. Le test de disponibilité ci-dessous correspond à Google Cloud vérifiant Gatus de l'extérieur. Le socle ne le crée que lorsque `min_instance_count` est d'au moins 1, ce qui correspond à la valeur par défaut de Gatus. Un test sur un service passant à zéro (scale-to-zero) le signalerait soit comme inactif pendant qu'il dort, soit l'empêcherait de s'endormir.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
uptime_check_config = { enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "gatus-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 100
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

Les requêtes du test de disponibilité atteignent Gatus une fois par minute depuis les sondes de Google, elles comptent donc dans `request_count`. Elles **ne** modifient **pas** l'exécution des tests — `min_instance_count = 1` maintient déjà l'instance active.

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour (Update)**. Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre politique d'alerte ; la révision reste inchangée. Environ 2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -A8 -E "startupProbe|livenessProbe"        # httpGet path /health on both
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,httpCheck.path,period)"                                  # /health 60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~gatus-request-volume" \
  --format="table(displayName,enabled)"
```

*Vérifié sur `App_CloudRun` ; non réexécuté sur Gatus.*

#### Pour aller plus loin {#explore-further-9}

- Remplacez `health_check_config.path` par `/nope` et faites un apply : la sonde de vivacité (liveness) de la révision appelle toujours `/health`. C'est la démonstration que le champ est inerte.
- Les propres alertes de Gatus (Slack, e-mail, PagerDuty et autres) se configurent dans `config.yaml` et non ici. Ces alertes Cloud Monitoring surveillent le service Gatus, tandis que les alertes de Gatus surveillent vos points de terminaison.

#### Points de vigilance {#watch-out-for-11}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte
  qu'un test externe échouerait indéfiniment alors que le service est sain.
- Abaisser `min_instance_count` à 0 supprime silencieusement le test de disponibilité lors de l'apply suivant, au moment même où il arrête les tests de Gatus entre les visites — les deux protections disparaissent ensemble.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/health" }
alert_policies      = []
```

---

### Lab 15 — Accès et mise en réseau (Groupe 15) {#lab-15--access--networking-group-15}

> **Objectif :** épingler le réseau VPC auquel le service se rattache, au lieu de s'en remettre à la découverte.

**Vous allez :** trouver le réseau qu'utilise la révision aujourd'hui · l'épingler par son nom · voir l'effet d'un nom inconnu.
**Durée :** 10 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_name` | `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |

`network_name` est le seul champ de ce groupe. Laissé vide, le socle découvre le réseau unique géré par Services_GCP dans le projet et y rattache la révision pour le trafic sortant (accès VPC direct / Direct VPC egress). Épinglez-le lorsque le projet contient plusieurs réseaux de ce type ; les modes d'entrée et de sortie sont abordés dans le lab 5.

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

**Mise à jour (Update)**. Épingler le même réseau que celui qu'utilise déjà le service ne change rien sur la révision. Environ 1 à 2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -A3 network-interfaces           # the same network, now by name
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"     # 200
```

*Vérifié sur `App_CloudRun` ; non réexécuté sur Gatus.*

#### Pour aller plus loin {#explore-further-10}

- Soumettez un nom de réseau qui n'existe pas et lisez l'erreur du plan ; rien ne change.

#### Points de vigilance {#watch-out-for-12}

- Épingler un réseau qui n'est pas celui de Services_GCP désactive la découverte du serveur NFS partagé et des autres ressources partagées. Gatus n'en utilise aucune, mais le recours à Redis du lab 16 en a besoin.
- Le réseau constitue également le chemin emprunté par les tests de Gatus pour atteindre les adresses **privées** (lab 5). Épingler un réseau différent modifie les points de terminaison internes que Gatus peut joindre.

#### Rétablir {#revert-13}

```hcl
network_name = ""
```

---

### Lab 16 — Cache Redis (Groupe 16) {#lab-16--redis-cache-group-16}

> **Objectif :** voir exactement ce que le module indique à l'application concernant Redis — sur une application qui ne l'utilise pas.

**Vous allez :** activer Redis et lire les variables injectées · observer la protection au moment du plan lorsqu'aucun hôte Redis n'est présent · le désactiver à nouveau.
**Durée :** 10 min · **Coût :** nul · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | **Non (No)** | Active la configuration de Redis pour l'application en injectant les variables d'environnement REDIS_HOST et REDIS_PORT dans le service Cloud Run. Gatus ne requiert pas Redis ; laissez à false sauf si vous intégrez une instance Redis externe. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis injecté en tant que variable d'environnement REDIS_HOST. Utilisé uniquement lorsque enable_redis est à true (vrai). (par ex., '10.0.0.5') |
| `redis_port` | `"6379"` | Oui | Injecté en tant que `REDIS_PORT`. |

Gatus n'utilise pas Redis, et le texte de son formulaire indique de laisser `enable_redis = false`. Les trois champs sont transmis au socle, leur activation injecte donc bien les variables ; le conteneur les ignore simplement. `redis_auth` ne figure pas sur ce formulaire : le wrapper ne le transmet pas, aucun mot de passe n'est donc jamais injecté.

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_redis = true
redis_host   = ""          # empty: the foundation falls back to the shared NFS VM's IP
redis_port   = "6379"
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mise à jour (Update)**. `enable_redis` ne prend pas en compte les mises à jour sans recréation : attendez-vous à une nouvelle révision dotée des variables supplémentaires (environ 2 minutes).

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "REDIS|NFS_SERVER_IP"
```

Attendu : `REDIS_HOST` (l'IP de la machine virtuelle NFS), `REDIS_PORT = 6379` et `REDIS_URL = redis://<ip>:6379`.
Le comportement de Gatus reste inchangé. *Vérifié sur `App_CloudRun` ; non réexécuté sur Gatus.*

#### Pour aller plus loin {#explore-further-11}

- Dans un projet sans serveur NFS découvrable, `enable_redis = true` avec un `redis_host` vide échoue lors du plan : *"enable_redis = true with an empty redis_host requires either an explicit redis_host, enable_nfs = true, or a discoverable NFS server …"*.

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

> **Objectif :** activer la journalisation d'audit détaillée et demander un périmètre VPC-SC tout en vérifiant honnêtement si un périmètre a été créé.

**Ce que vous allez faire :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC. Découvertes automatiquement si le champ est vide. (par ex., ['10.0.0.0/16']) |
| `vpc_sc_dry_run` | `true` | Oui | Lorsque cette option est activée (true), les violations VPC-SC sont consignées dans les logs mais ne sont pas bloquées — recommandé pour un déploiement initial. |
| `organization_id` | `""` | Oui | ID de l'organisation GCP pour la règle Access Context Manager de VPC-SC. Découvert automatiquement à partir du projet si le champ est vide. |
| `enable_audit_logging` | `false` | **No** | Active Cloud Audit Logs de manière détaillée pour tous les services GCP pris en charge dans le projet. |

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

**Mise à jour (Update)** (~3–5 min). Dans un projet sans organisation, ou imbriqué dans un dossier sans `organization_id`, le journal affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; le déploiement (apply) réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-15}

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

#### Pour aller plus loin {#explore-further-12}

- Gatus ne crée aucun secret de son propre chef. Créez-en un, lisez-le (lab 6) et recherchez son entrée dans Logs Explorer — les entrées d'accès aux données (data-access) n'existent que si la journalisation d'audit (audit logging) est activée.

#### Points de vigilance {#watch-out-for-14}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Si `admin_ip_ranges` est vide, VPC-SC est ignoré pour éviter de bloquer l'accès aux administrateurs.

*Vérifié sur `App_CloudRun`, avec la journalisation d'audit et le chemin d'évitement de VPC-SC ; non réexécuté sur Gatus.*

#### Rétablir {#revert-15}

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

2. **Mettez à l'échelle (Scale)** en modifiant les entrées d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module détient la spécification du service, la mise à l'échelle relève donc d'une modification de configuration et non d'une modification manuelle via `gcloud` (une modification manuelle serait annulée lors du prochain apply). Pour Gatus, conservez **les deux à 1** (lab 4) : moins d'une instance signifie aucun test, plus d'une signifie des tests et des alertes en double.

3. **Mettez à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page des détails du déploiement. L'image wrapper est re-buildée par Cloud Build et une nouvelle révision est déployée. Voir le lab 3.

4. **Modifiez les éléments surveillés par Gatus.** Les points de terminaison se trouvent dans `config.yaml`, qui fait partie du code source du module et est intégré dans l'image ; aucun champ de formulaire ne les modifie, et Gatus ne dispose d'aucune interface de modification ni d'API de rechargement. Sur la plateforme, la méthode prise en charge consiste à utiliser votre propre dépôt contenant le Dockerfile et votre `config.yaml`, construits par le déclencheur CI/CD (lab 8) : chaque push génère une nouvelle image et déploie une nouvelle révision. Sinon, la modification est effectuée dans le code source du module par la personne qui le maintient.

5. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"   # none unless you added some
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # your jobs only
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # the backups bucket
   ```

6. **Attention aux quotas régionaux.** Gatus est un service permanent (always-on) et monopolise un vCPU du quota vCPU Cloud Run 24h/24 et 7j/7. Ne réduisez pas Gatus à zéro pour libérer du quota — réduisez plutôt d'autres applications à l'aide de `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui fixe définitivement le service à zéro réplica tout en continuant de signaler `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l’explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-status-report\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'Explorateur de journaux (Logs Explorer) :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.
   Gatus journalise chaque test qu'il exécute. Un flux régulier de lignes de test à chaque intervalle prouve donc en soi que la boucle s'exécute. Une révision dont les journaux s'arrêtent alors que le service indique `Ready` a cessé d'effectuer des tests. *Le format exact des journaux relève du comportement en amont et n'a pas été enregistré dans la référence.*

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur / de la mémoire. Le module crée des règles d'alerte sur le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (Lab 14) ; vérifiez qu'il est au vert sous Surveillance (Monitoring) → Tests de disponibilité (Uptime checks), et examinez Alertes (Alerting) → Règles (Policies).

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Journaux → Explorateur de journaux (Logging → Logs Explorer)** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur du conteneur.

- **Révision non saine (unhealthy) / le service ne répond pas :** examinez la dernière révision et ses journaux pour y détecter d'éventuelles erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont été résolus. Un paramètre `container_port` incorrect (il doit être 8080, le `web.port` de Gatus) ou une sonde de démarrage (startup probe) sur un chemin que l'application ne dessert pas empêche définitivement la révision de devenir prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans logs de conteneur :** lisez le titre de la page (Lab 5) — la réponse de l'application, la 404 de Google (absence de `run.invoker` ou chemin géré par le front-end tel que `/healthz`), ou la 404 de l'ingress (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **Le tableau de bord se charge mais aucun résultat n'est enregistré, ou les résultats s'arrêtent :** les tests de Gatus ne s'exécutent pas. Vérifiez le nombre d'instances (tâche 2, étape 4) ; avec `min_instance_count = 0`, l'instance est supprimée environ 15 minutes après la dernière visite et les tests s'arrêtent. Rétablissez `min_instance_count = 1` (lab 4).
- **L'historique des tests est vide après une mise à jour :** c'est normal. L'historique réside dans une base de données SQLite sur le propre disque de l'instance et redémarre à chaque nouvelle révision (lab 11).
- **Un test que vous avez ajouté n'apparaît pas :** `config.yaml` est intégré (inline) dans l'image, la modification nécessite donc un nouveau build (tâche 3, étape 4) ; consultez le dernier journal Cloud Build et l'image de la révision. Une erreur YAML dans `config.yaml` arrête Gatus au démarrage, si bien que la nouvelle révision échoue à sa sonde de démarrage et que le trafic reste sur l'ancienne — lisez les journaux de la nouvelle révision.
- **Alertes en double ou trafic doublé sur les points de terminaison surveillés :** plus d'une instance exécute des tests — `max_instance_count` supérieur à 1, ou un paramètre `traffic_split` maintenant deux révisions actives (lab 4).
- **Un test d'adresse interne échoue tandis que les tests publics réussissent :** le trafic sortant (egress) vers les plages privées emprunte le VPC ; vérifiez `vpc_egress_setting` et `network_name` (labs 5 et 15).
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-<job>" --project="$PROJECT" --region="$REGION"
  ```
- **Test de disponibilité (uptime check) en échec sur un service sain :** il sonde `/healthz` (répondu par le frontal de Cloud Run, et non par Gatus) ; utilisez `/health` (lab 14). Lorsque l'IAP est activée, les agents de sonde ne sont pas autorisés et le test échoue. Absence totale de test de disponibilité : `min_instance_count` a été abaissé à 0 (lab 4).
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 10).
- **Le plan échoue sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces gardes se déclenchent avant que quoi que ce soit ne soit modifié (Labs 2, 5, 10).
- **Échec du build ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour voir le log du build en échec sous Cloud Build → History. Un tag `application_version` inexistant provoque cet échec.
- **403 / Erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Si une barrière est active, toute identité extérieure à `fence_administrators` est rejetée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de processeur Cloud Run régional est saturé par les services toujours actifs (always-on) ; réduisez l'échelle des autres avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé : le service Cloud Run avec son historique de tests, le bucket de sauvegardes (`force_destroy`), les jobs Cloud Run, tout service associé du lab 13, le test de disponibilité et les règles d'alerte, ainsi que les images Artifact Registry. Les ressources gérées par **Services_GCP** (le VPC, le registre partagé) sont gérées séparément et ne sont pas supprimées ici. Votre `config.yaml` se trouve dans le code source du module, et non dans le déploiement, il n'y a donc rien à sauvegarder au préalable. **La surveillance s'arrête dès la suppression du service** — prévenez quiconque dépend des alertes de Gatus avant de procéder au nettoyage.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 8 | L'attestateur Binary Authorization / la clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete**.

---

### Remarques spécifiques à Gatus pour les tâches 3 à 6 {#gatus-specific-notes-for-tasks-36}

- **Un moniteur doit rester actif.** Conservez `min_instance_count = 1` et `max_instance_count = 1`. La plupart des signalements du type « Gatus a cessé d'alerter » liés à un paramètre de mise à l'échelle à zéro (scale-to-zero) proviennent de l'arrêt de l'instance, et non d'une défaillance de Gatus.
- **La configuration est du code.** Les points de terminaison, les conditions, les fournisseurs d'alertes et le contrôle d'accès se trouvent tous dans `config.yaml`, réintégré dans l'image (tâche 3, étape 4). Conservez ce fichier dans le gestionnaire de versions ; les secrets nécessaires (jetons de webhook, mots de passe SMTP) résident dans Secret Manager et lui parviennent sous forme de références `${NAME}` via `secret_environment_variables` (lab 6).
- **L'historique est éphémère sur Cloud Run.** Il ne survit qu'aussi longtemps que l'instance actuelle. Pour un historique de disponibilité durable, utilisez la variante GKE avec un volume en bloc (block volume), ou appuyez-vous sur les enregistrements de votre fournisseur d'alertes.
- **Le tableau de bord est public par défaut.** Il répertorie chaque point de terminaison surveillé par son nom et son URL. Utilisez l'IAP (lab 5) ou le bloc `security` propre à Gatus si vous souhaitez restreindre cette publication.
- **Mises à niveau.** Modifiez `application_version` (Lab 3) ; le wrapper est recompilé par Cloud Build.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées dans le formulaire ; elles sont définies par la plateforme. Certaines ne sont déclarées que pour refléter le socle : `Gatus_CloudRun/main.tf` ne les transmet pas, les modifier n'a donc aucun effet — ces lignes le signalent.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface utilisateur. Ne pas modifier sauf en cas de personnalisation du module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe pour ce module. Affiché dans l'interface utilisateur de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre des déploiements. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. |
| `credit_cost` | `40` | **No** (Non) | Nombre de crédits de la plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si le paramètre est défini sur vrai (true), les utilisateurs doivent disposer de suffisamment de crédits pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur vrai (true) pour qu'il soit répertorié publiquement dans le catalogue ; faux le restreint aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont l'identité doit être empruntée lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (par ex., 'deployer@my-project.iam.gserviceaccount.com') |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver après chaque déploiement. Définissez sur 0 pour désactiver le nettoyage (pruning). Non référencé — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour la politique Binary Authorization. Non référencé — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR intégrés au pod (in-pod), ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des services additionnels (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole non HTTP/loopback que la communication de service à service de Cloud Run ne peut pas transporter, par exemple une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (entrée) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) à l'emplacement nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `container_resources` | voir `variables.tf` | Yes | Limites de CPU/mémoire (`cpu_request`, `mem_request` optionnels). |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend l'exécution d'un job d'initialisation ou de configuration de base de données avant d'abandonner. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai maximal externe du build. Définissez cette valeur au moins sur les durées de timeout du job multipliées par (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Oui | ID des secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Définis par les modules d'application dont les hooks de post-installation réécrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR du sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laisser vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements en production utilisant Memorystore avec l'authentification activée, définir cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie pouvant être stockée dans l'état Terraform, restreignez l'accès à cet état. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que simple variable d'environnement, et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |


**Sur Gatus, le wrapper ne les transmet pas :** `requires_services`, `require_services_gcp_module`,
`technical_support_users`, `max_revisions_to_retain`, `binauthz_evaluation_mode`,
`additional_containers`, `container_resources`, `job_execution_wait_timeout`,
`module_writable_secret_ids`, `prereq_subnet_cidr_override` et `redis_auth` sont déclarés dans
`Gatus_CloudRun/variables.tf` et ne sont jamais référencés dans `main.tf`. Les valeurs par défaut du socle s'appliquent donc quels que soient leurs contenus (la plateforme lit elle-même les métadonnées et applique `shared_users` d'elle-même). En particulier, une valeur `redis_auth` n'est jamais stockée ni injectée.

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Ajoutez des destinataires d'alertes et des libellés de coûts, et exécutez Gatus sous son propre compte de service au lieu de celui partagé par le locataire |
| Lab 3 — Application Identity | Renommez le nom d'affichage/la description de l'application, épinglez une version (release) de Gatus avec `application_version` et tracez la nouvelle image ainsi que la révision qu'elle produit |
| Lab 4 — Runtime & Scaling | Dimensionnement CPU/mémoire, explication de la raison pour laquelle Gatus doit conserver exactement une instance active, lecture de la configuration du build et attribution d'un libellé au service |
| Lab 5 — Ingress, VPC & IAP | Contrôlez qui peut accéder à l'URL `run.app`, ajoutez la connexion Google en amont du tableau de bord public et attribuez un rôle supplémentaire au compte de service |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et provenant de Secret Manager, observer le déplacement automatique d'une variable nommée d'après ses identifiants vers Secret Manager, et ajouter des libellés et des annotations au service |
| Lab 7 — Backup & Maintenance | Découvrez pourquoi la sauvegarde de la base de données n'a rien à sauvegarder ici, et où résident réellement la configuration et l'historique de Gatus |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Custom Initialisation & SQL | Découvrez pourquoi les scripts SQL personnalisés sont refusés sur Gatus et à quoi servent les champs de nommage NFS |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Placez un équilibreur de charge HTTPS global, un WAF et un CDN en amont du tableau de bord, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage & NFS | Ajoutez un bucket et un point de montage GCS Fuse, et découvrez pourquoi l'historique des contrôles reste sur le disque du conteneur au lieu du NFS |
| Lab 12 — Database Backend | Comprenez la configuration « sans base de données » de Gatus, quels champs de base de données n'ont aucun effet ici, ainsi que les protections au moment du plan |
| Lab 13 — Cron Jobs, Additional Services & Sidecars | Ajoutez des jobs d'initialisation chaînés, un job planifié qui lit l'API de statut de Gatus et un service Cloud Run compagnon |
| Lab 14 — Observability & Health | Lisez les sondes de Gatus sur `/health`, découvrez quels champs de sonde sont actifs et ajoutez un test de disponibilité ainsi qu'une alerte personnalisée |
| Lab 15 — Access & Networking | Éinglez le réseau VPC par son nom au lieu de vous fier à la découverte |
| Lab 16 — Redis Cache | Découvrez ce que le module injecte lorsque Redis est activé — sur une application qui ne l'utilise pas |
| Lab 22 — VPC Service Controls et journaux d'audit | Activer les journaux d'audit détaillés, tenter de configurer un périmètre VPC-SC et vérifier s'il a réellement été créé |
