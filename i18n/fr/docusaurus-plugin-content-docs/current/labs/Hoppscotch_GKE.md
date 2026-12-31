---
title: "Hoppscotch sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer Hoppscotch sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/Hoppscotch_GKE.md @ ce7fdd13 sha256:1c06059c6034 -->

# Hoppscotch sur GKE Autopilot — Guide de lab {#hoppscotch-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Hoppscotch_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (Tâches 1 à 2) environ 30 à 45 minutes, la plus grande partie étant consacrée à l'attente du premier déploiement, du build de son image et du certificat de la Gateway ; chaque lab de fonctionnalité 5 à 40 minutes ; l'ensemble des labs de bout en bout environ 7 heures.

Hoppscotch est un outil de développement d'API open source — un client basé sur le navigateur pour composer et envoyer des requêtes REST, GraphQL et WebSocket. Le module **Hoppscotch sur GKE Autopilot** déploie **uniquement le frontend web de Hoppscotch** : une image personnalisée légère construite par Cloud Build à partir de `Hoppscotch_Common/scripts/Dockerfile` — soit simplement `FROM hoppscotch/hoppscotch-frontend:<HOPPSCOTCH_VERSION>` plus `EXPOSE 3000` — exécutée en tant que **Deployment** Kubernetes sur le cluster GKE Autopilot partagé, servant du trafic HTTP sur le port 3000 et publié via une Gateway dotée d'un certificat géré par Google sur un nom d'hôte `<a-b-c-d>.nip.io`. Il n'y a **aucun backend Hoppscotch, aucun tableau de bord d'administration, aucune base de données, aucun Redis, aucun secret, aucun montage de bucket et aucun job d'initialisation**. L'image tout-en-un `hoppscotch/hoppscotch` est délibérément écartée : elle intègre le backend NestJS, qui nécessite une base de données.

Ce que cela signifie en pratique :

- **La composition et l'envoi de requêtes fonctionnent tels qu'ils sont déployés** — tout s'exécute dans votre navigateur. Les collections, les environnements et l'historique sont conservés dans le stockage propre du navigateur, ils appartiennent donc à ce navigateur et non au déploiement.
- **Les fonctionnalités de backend ne fonctionnent pas** : connexion, espaces de travail d'équipe, synchronisation de l'historique et codes courts (shortcodes). En l'absence de backend, la console du navigateur journalise une erreur de connexion au backend ; c'est un comportement attendu.
- **Le frontend pointe sur lui-même.** La configuration de Hoppscotch définit `VITE_BASE_URL`, `VITE_BACKEND_API_URL` (`…/v1`), `VITE_BACKEND_GQL_URL` (`…/graphql`) et `VITE_BACKEND_WS_URL` (`…/graphql`) à partir du paramètre fictif (placeholder) `$(GKE_SERVICE_URL)` du socle, qu'App_GKE remplace par l'URL publique réelle. Sans eux, l'application se replierait sur le cloud de Hoppscotch (`api.hoppscotch.io`) et maintiendrait un WebSocket de reconnexion ouvert vers celui-ci. Sur GKE, la valeur du WebSocket conserve le schéma `https://` au lieu de `wss://`, car le paramètre fictif n'est pas connu au moment où le schéma est réécrit ; la documentation de Hoppscotch indique que cela est sans conséquence — il n'y a aucun backend à joindre, et la valeur doit simplement être définie.

Il s'agit d'un wrapper léger : les éléments spécifiques à Hoppscotch (le build, le port 3000, les valeurs `VITE_*`, les sondes sur `/`) proviennent de la configuration de l'application Hoppscotch partagée, et tout le reste — réseau, stockage, jobs, sécurité et surveillance — provient du socle App_GKE.

> **Hoppscotch ne comporte pas de connexion dans ce déploiement.** Quiconque peut atteindre l'URL peut l'utiliser. Les requêtes sont envoyées depuis le propre navigateur du visiteur, et non depuis le pod, le service n'est donc pas un proxy ouvert — mais placez une connexion Google en amont (Lab 20) si seule votre équipe doit y accéder.

Ce lab concerne l'exploitation du **module GKE et de la plateforme Google Cloud**, et non les tests d'API. C'est de nombreux labs en un : tout le monde déploie et vérifie une base de référence (baseline), puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 à 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, notamment en s'assurant que le frontend communique avec sa propre origine et non avec le cloud de Hoppscotch. Tout le monde réalise cette étape.
- **Partie 2 — Labs thématiques.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après le socle, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun expose son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers configurer → apply → vérifier → explorer → revenir en arrière (revert). Les groupes de base de données, de sauvegarde et de scripts SQL personnalisés n'ont aucune action à mener puisqu'il n'y a pas de base de données ; leurs labs montrent les protections (guards) qui les refusent.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Hoppscotch avec les valeurs par défaut, l'ouvrir en HTTPS, prouver qu'il communique avec sa propre origine et trouver chaque ressource qu'il a créée | 30 à 45 min | Socle | Aucun |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et attribuer des labels d'imputation des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générées | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que les opérateurs voient (tableau de bord, descriptions) sans toucher aux noms des ressources, et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et apprendre quels paramètres de runtime prennent effet uniquement à la création | 30 min | Oui (plus de pods) | Aucun |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets de Secret Manager dans le pod, et observer la conversion automatique des valeurs ressemblant à des identifiants en Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Isoler l'espace de noms avec une NetworkPolicy, ajuster la période de grâce, l'affinité et le délai d'expiration du déploiement (rollout), et maintenir le chemin de la Gateway opérationnel | 25 min | Non | Le service mesh et les Multi-Cluster Services nécessitent des fonctionnalités de plateforme que les projets gérés par RAD ne proposent pas |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en StatefulSet avec un disque persistant par réplica (pod) et **prouver** la persistance avec une séquence écriture–redémarrage–lecture | 35 min | Oui (un disque de 10 Gio par pod) | Aucun |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner ce que l'espace de noms peut consommer avec une ResourceQuota dimensionnée pour que les mises à jour progressives (rolling updates) fonctionnent toujours | 15 min | Non | Aucun |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Maintenir l'application disponible pendant les mises à niveau des nœuds avec un PodDisruptionBudget et répartir les réplicas entre les zones | 20 min | Oui (un deuxième pod) | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes de démarrage, de vivacité et de disponibilité (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité (uptime check) ainsi qu'une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service connexe que l'application joint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Déplacer le montage NFS partagé, prouver que les fichiers survivent à un redémarrage et voir pourquoi NFS est également ce qui fournit Redis | 20 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur applicatif non-root et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucun |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Pointer l'application vers un hôte/port Redis et voir comment la définition d'un mot de passe modifie ce qui est injecté | 15 min | Non | Aucun |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Comprendre la configuration « sans base de données » de Hoppscotch et observer les protections au moment du plan (plan-time guards) refuser les fonctionnalités de base de données | 10 min | Non | Aucun |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Voir pourquoi la sauvegarde du socle n'a rien à sauvegarder sur Hoppscotch, et où se trouvent réellement les données de ses utilisateurs | 10 min | Non | Aucun |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données de l'application | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Placer l'application derrière l'équilibreur de charge Gateway API avec un certificat HTTPS `nip.io` sans configuration (ou votre propre domaine) et contrôler son IP statique | 40 min | Oui (LB global + IP) | Propre domaine optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google en amont de l'application avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les injections SQL et les attaques XSS et applique une limitation du taux de requêtes, et observer le rôle de `enable_cdn` | 35 min | Oui (règle Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Hoppscotch depuis la plateforme RAD, l'ouvrir en HTTPS et localiser chaque ressource qu'il provisionne dans le cluster et le projet.
- Expliquer ce que ce déploiement purement frontal (front-end-only) peut et ne peut pas faire, et prouver qu'il communique avec sa propre origine plutôt qu'avec le cloud de Hoppscotch.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a bien pris effet en relisant la charge de travail, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte automatiquement si le projet cible existe déjà et le provisionne avant ce module si ce n'est pas le cas (voir la section Task 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` complétés.
- Le rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet, afin de pouvoir lire le cluster, Cloud Storage et Monitoring. `kubectl` nécessite au moins le rôle **Développeur Kubernetes Engine**.
- **Vous utilisez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifie ensuite à l'aide du bouton **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` sur votre poste de travail, et un navigateur moderne doté d'outils de développement.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="hoppscotch"         # application_name (Group 3) — change if you chose another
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
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, PDB, NetworkPolicy)
export WL="deploy/$SERVICE"                # Hoppscotch runs as a Deployment by default
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Exécutez à nouveau le bloc de noms dérivés après la Tâche 1, une fois que l'espace de noms existe. Deux variables supplémentaires proviennent du déploiement en cours d'exécution et sont définies lors de la Tâche 1 : `HOST` (le nom d'hôte HTTPS public) et `URL`. Le conteneur de l'application est nommé d'après `application_name`. Les commandes de ce guide lisent la spécification du pod (pod spec) plutôt que d'exécuter des outils à l'intérieur du conteneur Hoppscotch, dont le contenu est celui de l'image amont (upstream image).

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Sécurité des mises à jour (Update-safe ou non).** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées du module. Un champ signalé comme sûr pour la mise à jour (update-safe) peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce fanion affiche un avertissement avant toute modification, car celle-ci peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non signalés sont en lecture seule — il s'agit d'une protection de la plateforme pour un déploiement de production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis procédez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel (bring-your-own project).
- **La validation lors du plan fait partie de l'apprentissage.** Si une combinaison n'est pas valide, la mise à jour échoue à l'étape du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs montrent délibérément un tel cas.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis faites **Revert** (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause de chaque changement.
- **Vérifier en relisant la ressource déployée.** Chaque étape de vérification (Verify) lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'endpoint, ou une séquence écriture–redémarrage–lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres se sont appliqués en vert sans rien modifier (mentionné dans la section *Watch out for* de chaque lab). Un apply réussi (vert) n'est pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

La base (baseline) correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc abordé ici plutôt que dans son propre lab.

Ce que les valeurs par défaut vous apportent : un **Deployment** doté d'un HPA allant d'un à trois pods (`min_instance_count = 1`, `max_instance_count = 3` — sûr, car le front-end ne conserve aucun état), chaque pod exécutant uniquement le conteneur Hoppscotch avec `500m` de CPU / `512Mi` de mémoire — pas de proxy Cloud SQL, pas de sidecar GCS Fuse (aucun bucket n'est monté), pas de NFS et pas de Redis ; la stratégie `RollingUpdate` (rien n'est monté qui nécessiterait `Recreate`) ; un PodDisruptionBudget ; une passerelle (Gateway) avec une IP globale réservée, un certificat géré par Google et un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; et un seul bucket, `gcs-<service>-backups`, toujours créé par le socle et sur lequel rien ne vient écrire ici (`create_cloud_storage = false`).

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Hoppscotch (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel (**Conversational Assistant**) si vous disposez de crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Vérifiez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'a pas, puis compile l'image légère de Hoppscotch avec Cloud Build, la pousse vers l'Artifact Registry partagé, et crée l'espace de noms, le Deployment et la passerelle (Gateway). Il n'y a ni base de données ni job d'initialisation.
   *La durée du premier apply n'a pas été enregistrée lors de l'exécution de référence.*

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les journaux.

3. Lorsque le déploiement indique un succès, relancez le bloc de noms dérivés de la section **Prerequisites** afin que `NS`, `SERVICE` et `PREFIX` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à un Deployment `$SERVICE` avec un pod à l'état Running, un HPA `1–3`, un PDB, aucun Job ni CronJob, et une passerelle (Gateway) `${PREFIX}-gateway`.

4. Recherchez l'adresse publique. Les sorties (**Outputs**) du déploiement affichent `service_url` ; vous pouvez également la déduire de l'adresse de la Gateway :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   La passerelle (Gateway) est le seul point d'entrée public : lorsqu'elle est activée, le service Hoppscotch est créé en tant que `ClusterIP` bien que `service_type` ait pour valeur par défaut `LoadBalancer` (*Vérifié sur Homepage_GKE (exécution représentative du 2026-11-18)*), de sorte que rien n'atteint les pods via Cloud Armor ou IAP.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP où les ressources sont déployées. (ex. 'mon-projet-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Santé.** `/` est le chemin des sondes de vivacité, de disponibilité (readiness) et de démarrage ainsi que du test de disponibilité (health check) de la passerelle (Gateway), qui nécessite un littéral `200`. Il renvoie le squelette de la page :

   ```bash
   curl -s -o /dev/null -w "%{http_code} %{size_download}\n" "${URL}/"     # 200
   ```

   *Le test du 2026-09-08 a enregistré un squelette de 5 192 octets, identique sur les deux plateformes ; la taille varie selon la version de Hoppscotch.*

   > Un certificat géré par Google et une passerelle (Gateway) flambant neufs peuvent prendre **5 à 15 minutes** après la fin du déploiement avant que HTTPS ne réponde, et le certificat jusqu'à une heure. En attendant, accédez au pod via un port-forward : `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`, puis
   > `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8080/`.

2. **URLs auto-référentes.** Lisez ce que le module a injecté, puis vérifiez que la page les intègre (le serveur web de l'image écrit chaque variable `VITE_*` dans le HTML qu'il sert) :

   ```bash
   kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"="}{.value}{"\n"}{end}' \
     | grep -E "^VITE_"
   curl -s "${URL}/" | grep -c "$HOST"          # expect 1 or more
   ```

   Attendez-vous à quatre valeurs `VITE_*` sur `https://<a-b-c-d>.nip.io` — `VITE_BACKEND_WS_URL` inclus, avec `https://` plutôt que `wss://` (voir Vue d'ensemble). Aucune valeur ne doit plus afficher `$(GKE_SERVICE_URL)`.

3. Ouvrez `$URL` dans un navigateur. **Il n'y a pas d'assistant de configuration ni de connexion.** Envoyez une requête (celle pré-remplie va vers le service d'écho public de Hoppscotch, qui est un exemple et non une dépendance), puis ouvrez les outils de développement → **Network** et rechargez. Vous ne devez voir que des requêtes vers votre propre hôte — aucun `api.hoppscotch.io`. Les appels vers `/graphql` ou `/v1/…` sur votre propre hôte échouent ou renvoient 405, car il n'y a pas de backend ; la console affiche une erreur de connexion au backend. *Tout a été enregistré lors du test sur navigateur du 2026-09-08.*

   > **Mise en garde concernant le service-worker.** Hoppscotch est une application Web progressive (PWA). Un navigateur ayant visité un déploiement plus ancien sur le même hôte peut continuer à servir l'ancienne page mise en cache tant que son service-worker n'a pas été mis à jour ; lors du test du 2026-09-08, cela a fait passer un correctif fonctionnel pour défectueux. Désenregistrez le service-worker (outils de développement → **Application → Service workers**) ou utilisez une fenêtre privée.

4. Fermez l'onglet et rouvrez l'URL : votre historique est toujours là. Ouvrez-la dans un autre navigateur : il n'y est pas. C'est le stockage du navigateur — le déploiement n'en conserve aucun.

5. **Consultez ce que la configuration de référence a provisionné :**

   ```bash
   kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'   # hoppscotch only
   kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"  "}{.spec.template.spec.containers[0].imagePullPolicy}{"\n"}'
   kubectl get secretsync -n "$NS"                                                                       # none
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"     # backups only
   gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
   ```

   Attendez-vous à ce que l'image se trouve dans le registre partagé (`…/shared-repo-…/hoppscotch:latest`) avec `imagePullPolicy: Always`, ce que les builds personnalisés obtiennent afin qu'un tag reconstruit soit toujours téléchargé. Le socle injecte également `DB_NAME`, `DB_PORT=0` et un `DB_HOST` vide ; Hoppscotch les ignore. *Aucun proxy, Job ou SecretSync et les valeurs de substitution `DB_*` sont vérifiés sur Homepage_GKE (exécution représentative du 2026-11-18).*

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms (namespace), un Deployment et un compartiment (bucket) **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs auxquels accorder l'accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Oui | Libellés clés-valeurs appliqués à toutes les ressources. (ex. &#123; environment = "dev", team = "platform" }) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que des canaux de notification, deux politiques d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour sur place** sur l'espace de noms (namespace), le Deployment, les objets de compte de service et les compartiments (buckets). Rien n'est remplacé. Environ 5 minutes.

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

Résultat attendu : les deux libellés présents sur les trois éléments ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `App_GKE Application - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification. *Vérifié sur `App_GKE`, Groupe 2 ; non retesté sur Hoppscotch.*

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/" >/dev/null; done`) pour voir les panneaux de requête et de processeur (CPU) bouger.

#### Points de vigilance {#watch-out-for}

- Les clés/valeurs des libellés doivent être en minuscules (règles des libellés GCP). Un libellé non valide provoque l'échec de l'apply sur la première ressource GCP qui le rejette.
- `support_users` est réservé aux alertes. L'accès à l'application est contrôlé par l'IAP (Lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

L'annulation (revert) supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité (uptime check) ou `alert_policies` — maintient la surveillance activée).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, et épingler la version de Hoppscotch.

**Vous allez :** définir un nom d'affichage et une description · épingler `application_version` et observer Cloud Build reconstruire l'image légère et le déploiement des pods · confirmer quel nom ne doit jamais changer.
**Durée :** 15–20 min · **Coût :** aucun (un build) · **Prérequis / configuration externe :** le `support_users` du lab 2 permet d'afficher le tableau de bord de surveillance, là où le nom d'affichage apparaît.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"hoppscotch"` | **Non** | Identifiant interne de l'application. Utilisé dans les noms de déploiement Kubernetes, Artifact Registry et Secret Manager. (par exemple, 'hoppscotch') |
| `application_display_name` | `"Hoppscotch"` | Oui | Nom lisible par l'humain pour l'application. Affiché dans l'interface de la plateforme et les tableaux de bord de surveillance. (par exemple, 'Hoppscotch') |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. (par exemple, 'Plateforme de développement d'API Hoppscotch sur GKE') |
| `application_version` | `"latest"` | Oui | Tag de l'image Hoppscotch pour le suivi des déploiements. 'latest' pointe vers un tag hoppscotch-web validé et épinglé au moment du build. (par exemple, 'latest', 'v1.11.86') |

**Ce que chaque champ fait sur ce module.**

- `application_name` nomme tout (espace de noms, Deployment, chemin de l'image, buckets). Ce paramètre n'est pas
  sécurisé en cas de modification : le changer sur un déploiement en cours crée un nouveau Hoppscotch à une nouvelle adresse
  à côté de l'ancienne. Laissez-le tel quel.
- `application_display_name` modifie le titre du tableau de bord de surveillance ; `application_description`
  fournit le texte descriptif.
- `application_version` devient l'argument de build `HOPPSCOTCH_VERSION`, ce qui sélectionne le
  tag `hoppscotch/hoppscotch-frontend` que le Dockerfile compile `FROM`, et il correspond également au tag de
  l'image construite. Le module convertit `latest` en la version fixe 2026.11.1. Un argument de build spécifique à l'application est utilisé car
  le socle injecte son propre `APP_VERSION` et écraserait celui portant ce nom.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Hoppscotch (lab)"
application_description  = "API client for the platform team (lab)"
application_version      = "<an exact tag>"   # one that exists for hoppscotch/hoppscotch-frontend on Docker Hub
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour**. Cloud Build reconstruit l'image légère sous le nouveau tag, le titre du tableau de bord est
mis à jour, et le Deployment effectue un rollout (`RollingUpdate` : un nouveau pod devient Ready avant que l'ancien ne
s'arrête). ~5–10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Hoppscotch (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'                              # still $SERVICE — names did not move
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'     # …/hoppscotch:<your tag>
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"                                            # 200
```

*Le nom d'affichage et l'incrémentation de version sont vérifiés sur `App_GKE`, Groupe 3 ; le chemin de build personnalisé sur `Odoo_GKE` ; ils ne sont pas réexécutés sur Hoppscotch.*

#### Pour aller plus loin {#explore-further-1}

- Définissez un tag qui n'existe pas : le build échoue et la charge de travail conserve l'image précédente. Lisez
  l'erreur sous **Cloud Build → History**, puis définissez un tag valide.

#### Points de vigilance {#watch-out-for-1}

- Une incrémentation de version déclenche un nouveau build — cela teste Cloud Build autant que le module.
- Après une mise à niveau, les navigateurs qui ont mis en cache l'ancienne application conservent celle-ci jusqu'à ce que le service worker se mette à jour
  (Tâche 2).

#### Rétablir {#revert-1}

```hcl
application_display_name = "Hoppscotch"
application_description  = "Hoppscotch API development platform on GKE Autopilot"
application_version      = "latest"     # or keep the pinned tag (recommended); either triggers a build
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** Contrôler le nombre de pods Hoppscotch en cours d'exécution ainsi que leur dimensionnement, et découvrir quels paramètres d'exécution ne sont appliqués qu'au moment de la création de la charge de travail.

**Vous allez :** augmenter le seuil minimal du HPA pour voir un second pod traiter la même application · allonger le délai d'attente (timeout) de l'équilibreur de charge · modifier la taille du pod et constater son remplacement.
**Durée :** 30 min · **Coût :** chaque pod supplémentaire est facturé pour le CPU/la mémoire demandés (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si la charge de travail Kubernetes est déployée. Définissez sur false pour un provisionnement d'infrastructure seul. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active le dimensionnement automatique vertical des pods (VPA) pour ajuster automatiquement les requêtes de CPU et de mémoire. Recommandé pour GKE Autopilot afin de réduire les coûts. |
| `container_image_source` | `"custom"` | **Non** | Détermine la source de l'image de conteneur. Hoppscotch est fourni sous forme de build CUSTOM léger (FROM hoppscotch/hoppscotch) qui épingle le tag de l'image via un ARG de build spécifique à l'application HOPPSCOTCH_VERSION ; conservez 'custom'. |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods. Doit être d'au moins 1 pour GKE. |
| `max_instance_count` | `3` | Oui | Nombre maximal de réplicas de pods. Sert de plafond de coûts. |
| `container_image` | `""` | Oui | URI de l'image de conteneur. Laissez vide pour utiliser l'image Hoppscotch par défaut. (par exemple, 'us-docker.pkg.dev/my-project/my-repo/hoppscotch:latest') |
| `container_port` | `3000` | Oui | Port TCP sur lequel l'application Web Hoppscotch écoute à l'intérieur du conteneur. La valeur par défaut est 3000. |
| `container_resources` | voir `variables.tf` | Oui | Limites de ressources CPU et mémoire pour le conteneur Hoppscotch. Hoppscotch est léger ; 500m de CPU et 512Mi de mémoire suffisent pour un trafic modéré. |
| `timeout_seconds` | `60` | Oui | Nombre maximal de secondes pendant lesquelles l'équilibreur de charge attend la réponse d'un pod backend. Plage valide : 0–3600. (par exemple, 60) |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Utilisez 'http1' ou 'h2c'. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image de conteneur depuis son registre source vers Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux (rate limits) de Docker Hub. |
| `enable_cloudsql_volume` | `false` | Oui | Injecte un sidecar Cloud SQL Auth Proxy. Hoppscotch n'utilise pas de base de données — laissez à false. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du système de fichiers pour la socket Unix de Cloud SQL Auth Proxy. Non utilisé par Hoppscotch. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués à la ressource Service Kubernetes. |

**How sizing reaches the pod on this module.** `container_resources.cpu_limit` et
`memory_limit` (valeurs par défaut `500m` / `512Mi`) sont transmis à la configuration de l'application
Hoppscotch, qui les transmet au socle en tant que ressources du conteneur ; les champs
de requête de `container_resources` ne sont pas transmis. Le serveur sert uniquement des fichiers statiques et
l'enveloppe de la page, les valeurs par défaut sont donc amples — le travail s'effectue dans le navigateur. `container_port` est fixé
à 3000 par la configuration de l'application ; le champ de formulaire est transmis mais non utilisé.
`container_image_source` doit rester `custom` : la configuration Hoppscotch génère toujours sa propre
image, et `container_image` n'a aucun effet. `enable_cloudsql_volume` est désactivé de force par
la configuration de l'application (et son activation est refusée lors du plan, Lab 16).

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
min_instance_count = 2          # HPA floor: a second pod starts
max_instance_count = 5          # HPA ceiling / cost cap
timeout_seconds    = 600        # LB backend timeout on the Gateway
container_resources = {
  cpu_limit    = "1000m"        # the pod is replaced with this size (see Verify)
  memory_limit = "1Gi"
}
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. L'HPA est mis à jour en place et fait passer le déploiement à 2 pods en une ou deux minutes ;
les pods sont remplacés par la nouvelle taille. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods Running
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.timeoutSec}{"\n"}'   # 600
```

Attendu : deux réplicas ; les colonnes de ressources affichent les tailles que vous avez définies (`1` CPU / `1Gi` ; Autopilot peut
arrondir une taille à la valeur supérieure autorisée) ; les réplicas sont remplacés par la nouvelle taille. *Lu à partir du code
(`App_GKE/container_sizes.tf`).* *`min_instance_count` atteignant le HPA a
été corrigé et confirmé sur ce module le 08/09/2026 ; le HPA
et le délai d'expiration (timeout) sont vérifiés sur `App_GKE`, Groupe 4.*

#### Pour aller plus loin {#explore-further-2}

- `enable_vertical_pod_autoscaling = true` avec `min_instance_count = 2` fait échouer le plan — le VPA
  remplace l'HPA, ce qui ignorerait silencieusement le minimum.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` ne sont modifiables qu'à **la création** sur un
  déploiement en cours d'exécution : apply vert, aucun diff, aucune modification.
- Sur Autopilot, vous payez pour les **requêtes**, et Autopilot peut les arrondir aux valeurs minimales autorisées.

#### Rétablir {#revert-2}

```hcl
min_instance_count  = 1
max_instance_count  = 3
timeout_seconds     = 60
container_resources = { cpu_limit = "500m", memory_limit = "512Mi" }
```

L'HPA redimensionne le déploiement à un seul pod.

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Transmettre des configurations et des secrets au pod en toute sécurité — valeurs en clair sous forme de variables d'environnement, secrets Secret Manager via la synchronisation Secret Manager de GKE, et valeurs en clair ayant l'apparence d'identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement en clair · observer une valeur nommée comme un jeton devenir un `secretKeyRef` · lire le résultat dans la spécification du réplica.
**Temps :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques supplémentaires injectées dans le conteneur Hoppscotch. Utilisez ceci pour injecter des surcharges Hoppscotch supplémentaires (par exemple, &#123; PORT = "3000" }). |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Oui | Planning de rotation des secrets. (par ex., '2592000s' pour 30 jours) |
| `secret_propagation_delay` | `30` | Yes | Secondes à attendre après la création d'un secret avant de continuer. (ex. : 30) |

Hoppscotch lui-même n'a **aucun secret** — la référence de base ne comporte aucun SecretSync. Ce lab ajoute le
premier.

> **Ne mettez jamais de secret dans une variable `VITE_*`.** Le serveur web de l'image copie chaque
> variable `VITE_*` dans la page qu'il sert à chaque visiteur.

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant fait échouer le déploiement). Épinglez le réplica
à votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Puis dans **Update** :

```hcl
environment_variables = {
  LAB_GROUP     = "5"                       # plain config, visible in the pod spec
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/"     # placeholder replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Mise à jour**. Un SecretSync et les Secrets Kubernetes sont créés, et les pods redémarent (rolling update). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secretsync -n "$NS"
kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
```

Un réplica `Running` constitue en soi une preuve ici : un `secretKeyRef` indémarrable empêche un
réplica de démarrer. Hoppscotch ignore les variables `LAB_*` ; elles démontrent uniquement la transmission. *Transmission
vérifiée sur `App_GKE`, Groupe 5 ; non réexécutée sur
Hoppscotch.*

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes prend environ **120 s**, donc en ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en cours d'exécution conserve l'ancienne valeur jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Modifiez `secret_rotation_period` en `"604800s"` et lisez `gcloud secrets describe lab-gke-api-key --project="$PROJECT" --format="yaml(rotation)"` — cela planifie uniquement des notifications.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait aucune rotation — il planifie uniquement des notifications.
- Les valeurs mises à jour atteignent le Secret Kubernetes en ~2 minutes, mais n'atteignent le **pod** qu'en cas de redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — Backend GKE et cluster (Groupe 6) {#lab-6--gke-backend--cluster-group-6}

> **Objectif :** Isoler l'espace de noms Hoppscotch à l'aide d'une NetworkPolicy et ajuster l'affinité, l'arrêt et le délai de déploiement (rollout), tout en maintenant le chemin de la Gateway opérationnel.

**Vous allez :** activer la segmentation réseau et prouver que l'application continue de répondre · basculer l'affinité de session · définir le délai de grâce et le délai d'expiration du déploiement.
**Temps :** 25 min · **Coût :** aucun · **Prérequis / configuration externe :** Multi-Cluster Services nécessite une flotte enregistrée ; le service mesh nécessite Cloud Service Mesh sur le cluster — aucun des deux n'est disponible dans les projets gérés par RAD.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Oui | Active Multi-Cluster Services en créant un ServiceExport. Nécessite la fonctionnalité GKE Hub MCS. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **Non** | Active l'injection de service mesh Istio pour l'espace de noms de l'application. Nécessite Cloud Service Mesh ou Anthos Service Mesh. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de service Kubernetes (par exemple, 'ClusterIP', 'LoadBalancer' ou 'NodePort'). |
| `workload_type` | `null` | **Non** | Type de charge de travail Kubernetes. Hoppscotch est sans état (stateless) ; utilisez 'Deployment'. |
| `termination_grace_period_seconds` | `30` | Oui | Nombre de secondes pendant lesquelles Kubernetes attend après SIGTERM avant de terminer de force le conteneur. Plage valide : 0–3600. |
| `enable_network_segmentation` | `false` | **Non** | Crée des ressources NetworkPolicy Kubernetes pour restreindre le trafic entre réplicas. Recommandé pour les déploiements durcis. |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE dans lequel effectuer le déploiement. Laissez vide pour une découverte automatique. |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes pour les ressources de l'application. Laissez vide pour une génération automatique. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site avec ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `session_affinity` | `"None"` | Oui | Mode d'affinité de session pour le service Kubernetes. Hoppscotch est sans état (stateless) ; utilisez 'None' pour une distribution uniforme de la charge. |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes pendant lesquelles Terraform attend que le déploiement Kubernetes se termine. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de lancer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
enable_network_segmentation      = true        # default-deny with explicit allow rules
termination_grace_period_seconds = 45
deployment_timeout               = 2400
session_affinity                 = "ClientIP"   # harmless here; the front end holds no session
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Mise à jour**. Une NetworkPolicy est créée, le Service est mis à jour sur place et la modification du modèle de réplica déclenche une mise à jour propagée (rolling update). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.spec.type}{" "}{.spec.sessionAffinity}{"\n"}'      # ClusterIP ClientIP
kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 45 RollingUpdate

# The policy did not cut off the Gateway
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"     # 200
```

La NetworkPolicy autorise les plages du répartiteur de charge (load balancer) et des sondes de santé, le DNS, HTTPS vers les API Google, l'adresse IP privée Cloud SQL, le serveur NFS et l'hôte Redis. Le serveur Hoppscotch n'effectue aucun appel sortant de son propre chef, rien de ce dont il a besoin n'est donc bloqué. *Vérifié sur `Odoo_GKE`, Groupe 6 ; non réexécuté sur Hoppscotch.*

#### Pour aller plus loin {#explore-further-4}

- Démarrez un pod jetable dans un autre espace de noms et essayez d'atteindre Hoppscotch directement — cela devrait expirer (timeout) :
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/`
- Les requêtes API que vous composez dans Hoppscotch sont envoyées par votre **navigateur**, et non par le pod, de sorte que la NetworkPolicy n'a aucun effet sur les API qu'Hoppscotch peut atteindre.

#### Points de vigilance {#watch-out-for-4}

- `gke_cluster_name` et `namespace_name` ne tolèrent pas les modifications sans redéploiement : les changer délocalise
  l'application (et recrée la Gateway ainsi que son IP réservée). Si vous deviez les fixer, fixez-les aux
  valeurs dérivées visibles aujourd'hui (`$CLUSTER`, `$NS`).
- `deployment_strategy = "Recreate"` ajouterait une courte interruption à chaque mise à jour ; sans rien
  de monté, le `RollingUpdate` déduit est correct.
- `service_type = "ClusterIP"` ne change rien de visible lorsque le Gateway est actif (le Service est déjà `ClusterIP`).
- Activer `configure_service_mesh` ou `enable_multi_cluster_service` sans la fonctionnalité
  de plateforme sous-jacente fait échouer l'apply ou ne produit aucun effet utile.

#### Rétablir {#revert-4}

`enable_network_segmentation = false`, `termination_grace_period_seconds = 30`, `deployment_timeout = 1800`, `session_affinity = "None"`.

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** Convertir la charge de travail en un StatefulSet avec un disque persistant par pod, et voir pourquoi Hoppscotch n'en retire aucun avantage.

**Vous allez :** activer le PVC · voir le Deployment remplacé par un StatefulSet · écrire un fichier sur le disque à partir d'un pod jetable et le relire après le remplacement d'un pod.
**Temps :** 35 min · **Coût :** un disque persistant par réplica (conservé jusqu'à ce que vous le supprimiez) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **Non** | Active les modèles de PVC (PVC templates) dans le StatefulSet. Hoppscotch est sans état (stateless) — laissez à null. |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille de stockage pour chaque PVC du StatefulSet. Utilisé uniquement lorsque stateful_pvc_enabled est défini sur true. (ex. : '10Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **Non** | Chemin du système de fichiers pour le PVC par pod. Utilisé uniquement lorsque stateful_pvc_enabled est défini sur true. |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes pour les PVC du StatefulSet. (ex. : 'standard-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un Service Kubernetes sans tête (headless) pour le StatefulSet. Laissez à null pour utiliser les valeurs par défaut du module. |
| `stateful_pod_management_policy` | `null` | Oui | Politique de gestion des pods pour le StatefulSet ('OrderedReady' ou 'Parallel'). |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet ('RollingUpdate' ou 'OnDelete'). |
| `stateful_fs_group` | `0` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Définissez sur 0 pour ne pas le définir. |

Hoppscotch ne conserve rien sur disque — les données de ses utilisateurs se trouvent dans leurs navigateurs —, le PVC constitue donc uniquement
un mécanisme. Le disque est monté sur `stateful_pvc_mount_path` (par défaut `/data`), un chemin
sur lequel Hoppscotch n'écrit jamais.

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
stateful_pvc_enabled       = true
stateful_pvc_size          = "10Gi"
stateful_pvc_mount_path    = "/data"
stateful_pvc_storage_class = "rad-hdd-rwo"      # HDD: keeps the small SSD_TOTAL_GB quota free
stateful_headless_service  = true
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Le formulaire prévient : `stateful_pvc_enabled` n'est pas modifiable en toute sécurité. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une courte interruption. Environ 10 minutes. Puis :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE; pvc data-$SERVICE-0 Bound rad-hdd-rwo
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[0].volumeMounts[*]}{.name}{" "}{.mountPath}{"\n"}{end}'   # the data volume at /data
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"                                   # 200
```

*La conversion en StatefulSet et l'opération écriture–redémarrage–lecture sur le PVC sont vérifiées sur `App_GKE`, Groupe 7 ; elles ne sont pas réexécutées sur Hoppscotch.*

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` ne s'applique qu'à la création sur un StatefulSet.
- Un passage à l'échelle à zéro **conserve** les PVC.
- Une mise à jour de StatefulSet échoue parfois avec l'erreur *"Missing Resource Identity After Update"* (un bogue du fournisseur). Relancez un **apply** sans modifier les paramètres.

#### Rétablir {#revert-5}

```hcl
stateful_pvc_enabled       = null
stateful_pvc_size          = "10Gi"
stateful_pvc_storage_class = "standard-rwo"
stateful_headless_service  = null
```

Le StatefulSet est remplacé par un Deployment (`export WL="deploy/$SERVICE"`). **Les PVC ne sont pas supprimés avec le StatefulSet** — supprimez-les : `kubectl delete pvc data-$SERVICE-0 -n "$NS"`.

---

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** Plafonner ce que l'espace de noms peut consommer à l'aide d'une ResourceQuota, et identifier les limites obtenues sur ce module.

**Vous allez :** activer le quota avec des plafonds de CPU et de mémoire · lire les limites avec lesquelles il a été créé · vérifier qu'un déploiement progressif (rollout) tient toujours.
**Temps :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée une ResourceQuota Kubernetes dans l'espace de noms pour limiter la consommation totale de ressources. |
| `quota_cpu_requests` | `""` | Oui | Requêtes CPU totales autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota. (ex. : '4', '4000m') |
| `quota_cpu_limits` | `""` | Oui | Limites CPU totales autorisées sur l'ensemble des pods. Laissez vide pour ne pas appliquer de quota. (ex. : '8', '8000m') |
| `quota_memory_requests` | `""` | Oui | Requêtes de mémoire totales autorisées sur l'ensemble des pods. Laissez vide pour ne pas appliquer de quota. Doit utiliser un suffixe d'unité binaire (ex. : '4Gi', '8192Mi'). |
| `quota_memory_limits` | `""` | Oui | Limites de mémoire totales autorisées sur l'ensemble des pods. Laissez vide pour ne pas appliquer de quota. Doit utiliser un suffixe d'unité binaire (ex. : '8Gi', '16384Mi'). |

**Ce qui se trouve sur le formulaire.** Le commutateur et les plafonds de CPU/mémoire sont transmis ; chaque plafond laissé vide est
simplement non défini. Les plafonds de comptage d'objets (`quota_max_pods`, `quota_max_services`, `quota_max_pvcs`)
sont masqués sur ce module et **ne sont pas transmis** par `Hoppscotch_GKE/main.tf`, de sorte que les valeurs par défaut
du socle s'appliquent : 20 pods, 10 Services, 5 PVC.

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_resource_quota = true
quota_cpu_requests    = "2"       # >= 2x what the app requests, so a surge pod still fits
quota_cpu_limits      = "4"
quota_memory_requests = "2Gi"     # binary suffix: "2Gi", never "2"
quota_memory_limits   = "4Gi"
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Hard: requests.cpu 2, limits.cpu 4, requests.memory 2Gi, limits.memory 4Gi, pods 20, services 10, persistentvolumeclaims 5
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s   # the surge pod still fits
```

*L'objet de quota est vérifié sur `App_GKE`,
Groupe 8 ; les valeurs de comptage d'objets correspondent aux valeurs par défaut du socle lues dans le code, et non mesurées sur
Hoppscotch.*

#### Points de vigilance {#watch-out-for-6}

- Un quota dimensionné pour exactement un pod bloque les mises à jour progressives (deadlock) ; prévoyez au moins deux fois la requête
  par pod. `kubectl get events -n "$NS" | grep -i quota` affiche `exceeded quota` lorsque le problème survient.
- Un nombre brut pour la mémoire est lu comme des octets ; le plan le rejette.

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
quota_cpu_requests    = ""
quota_cpu_limits      = ""
quota_memory_requests = ""
quota_memory_limits   = ""
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** Permettre à Hoppscotch de continuer à desservir du trafic lors de perturbations volontaires telles que les mises à niveau de nœuds Autopilot, et répartir les réplicas entre les zones.

**Vous allez :** exécuter deux réplicas avec un PDB qui autorise exactement une éviction · les répartir entre les zones · observer quelles valeurs de PDB bloquent les transferts (drains).
**Temps :** 15 min · **Coût :** un second pod · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Oui | Crée un PodDisruptionBudget pour limiter l'indisponibilité simultanée des pods lors de perturbations volontaires. |
| `pdb_min_available` | `"1"` | Oui | Nombre minimal de pods qui doivent rester disponibles lors de perturbations volontaires. (ex. : '1', '50%') |
| `enable_topology_spread` | `false` | Oui | Ajoute des TopologySpreadConstraints pour répartir les pods de manière équitable entre les zones. Recommandé pour la production avec min_instance_count > 1. |
| `topology_spread_strict` | `false` | Oui | Lorsque défini sur true, utilise 'DoNotSchedule' si la contrainte de répartition ne peut pas être satisfaite. Utilisé uniquement lorsque enable_topology_spread est true. |

Hoppscotch s'y prête bien : chaque réplica sert la même application statique, de sorte qu'un second pod constitue une véritable
copie de secours. La configuration de base dispose déjà d'un PDB, mais avec un seul pod en cours d'exécution, elle n'autorise aucune éviction volontaire.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
min_instance_count           = 2      # Group 4: two replicas so one can be evicted
enable_pod_disruption_budget = true
pdb_min_available            = "1"    # 1 of 2 must stay up -> 1 disruption allowed
enable_topology_spread       = true
topology_spread_strict       = false  # prefer, do not require, different zones
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour**. Le HPA passe à 2 et le modèle de pod se dote d'une contrainte de répartition topologique. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
kubectl get pdb -n "$NS"                                   # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.topologySpreadConstraints}{"\n"}'
```

*Vérifié sur `App_GKE`, Groupe 9 ; non réexécuté sur
Hoppscotch.*

#### Pour aller plus loin {#explore-further-5}

- Définissez à nouveau `min_instance_count = 1` et relisez le PDB : `ALLOWED DISRUPTIONS 0` — un seul pod
  ne peut pas être évincé volontairement, ce qui entraîne l'attente du drainage du nœud.
- Définissez `pdb_min_available = "3"` avec `max_instance_count = 3` : le plan échoue — un PDB exigeant
  chaque réplica bloquerait définitivement le drainage des nœuds.

#### Points de vigilance {#watch-out-for-7}

- Un PDB dont le minimum est égal au nombre de réplicas bloque tout drainage et toute mise à niveau de GKE. Prévoyez une marge.
- `topology_spread_strict = true` peut laisser un pod `Pending` lorsqu'une zone n'a plus de capacité.

#### Rétablir {#revert-7}

```hcl
min_instance_count     = 1
pdb_min_available      = "1"
enable_topology_spread = false
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Ajuster les sondes qui déterminent quand un pod Hoppscotch est démarré, vivant et prêt, et ajouter une surveillance synthétique et basée sur les métriques.

**Vous allez :** modifier les temporisations des sondes et les observer sur le pod en cours d'exécution ainsi que sur la vérification de santé de la Gateway · créer un test de disponibilité (uptime check) ciblant l'hôte par défaut `nip.io` · ajouter une règle d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions des tests de disponibilité) · **Prérequis / configuration externe :** `support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Configuration de la sonde de vivacité. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Configuration de la sonde de démarrage. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 6 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration du test de disponibilité. Exemple : &#123; enabled = false, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | see `variables.tf` | Yes | Sonde de démarrage transmise à Hoppscotch_Common. |
| `liveness_probe` | see `variables.tf` | Yes | Sonde de vivacité transmise à Hoppscotch_Common. |

**Quels champs de sonde sont actifs sur ce module.** Les sondes de Hoppscotch proviennent de `startup_probe` et
`liveness_probe`, que la configuration de l'application Hoppscotch transmet au socle.
`liveness_probe` pilote la sonde de vivacité et la sonde (readiness) `HealthCheckPolicy` de la Gateway la met en miroir ; la
sonde de disponibilité (readiness) est fixée par la configuration de l'application (HTTP `/`, toutes les 10 s).
`startup_probe_config` et `health_check_config` sont déclarés et transmis mais non lus. Les
valeurs par défaut :

- `startup_probe` — HTTP `GET /`, délai initial de 10 s, délai d'attente (timeout) de 5 s, toutes les 10 s, 6 échecs autorisés.
- `liveness_probe` — HTTP `GET /`, délai initial de 15 s, délai d'attente (timeout) de 5 s, toutes les 30 s, 3 échecs.

Hoppscotch ne dispose pas d'un point de terminaison de santé dédié ; `/` renvoie le squelette de la page avec un code 200 littéral, ce qui
correspond aux besoins de la Gateway.

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/"             # keep it: a literal 200, no auth
  initial_delay_seconds = 20
  timeout_seconds       = 6
  period_seconds        = 20
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/"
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

**Update**. Le modèle de pod est modifié (déploiement d'un nouveau rollout), un test de disponibilité et une règle d'alerte sont créés. ~5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}'
# liveness: httpGet / :3000, initialDelaySeconds 20, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

*Le réglage des sondes, la vérification de santé de la Gateway reflétant la sonde de vivacité, le test de disponibilité et la
règle d'alerte sont vérifiés sur `App_GKE`, Groupe 10 ;
ils ne sont pas réexécutés sur Hoppscotch.*

#### Pour aller plus loin {#explore-further-6}

- Modifiez `health_check_config.path` en y mettant `/nope` et appliquez : les sondes du pod ne changent pas — c'est la démonstration d'un champ inerte.
- Provoquer volontairement une panne de la sonde de vivacité (`liveness_probe.path = "/nope"`) — mais vérifiez d'abord ce que ce chemin renvoie (`curl -s -o /dev/null -w "%{http_code}\n" "$URL/nope"`). Si le frontal répond aux chemins inconnus par un code 200, la sonde ne signalera aucun échec ; il est bon de le savoir avant de faire confiance au chemin d'une sonde.

#### Points de vigilance {#watch-out-for-8}

- Un test de disponibilité n'est créé que lorsque le point de terminaison dispose d'un hôte public stable — la Gateway par défaut avec `enable_custom_domain = true` remplit cette condition.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans générer d'erreur. Vérifiez l'orthographe.
- `/` prouve que le squelette de la page est servi, et non que l'application fonctionne dans un navigateur. Pour cela, ouvrez-la (Tâche 2).

#### Rétablir {#revert-8}

```hcl
liveness_probe = {
  enabled = true, type = "HTTP", path = "/",
  initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs ponctuels dans un ordre contrôlé, un CronJob planifié, et un service compagnon (sibling) aux côtés de Hoppscotch.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'init (Hoppscotch n'en a aucun) · ajouter un CronJob qui vérifie le service Hoppscotch et l'exécuter à la demande · ajouter un compagnon `nginx`.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Jobs Kubernetes à exécuter avant l'application. Hoppscotch ne nécessite aucun job d'initialisation. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND la fin du job (wait_for_completion), et cette valeur est définie par défaut à false ici, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe, plutôt qu'après la réussite de ce dernier — les deux pods s'exécutent alors simultanément. Mesuré : un job de base effectuant une pause (sleep) de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les jobs d'init y s'achèvent avant que le service ne soit créé. |
| `cron_jobs` | `[]` | Yes | Tâches de cluster planifiées (par exemple, pour la gestion périodique du cache). |
| `additional_services` | `[]` | **No** | Services GKE sidecar ou auxiliaires. La suppression d'une entrée disposant d'un persistent_volume entraîne la suppression de ce disque ainsi que de ses données. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
initialization_jobs = [
  {
    name             = "lab-base"
    image            = "curlimages/curl:8.11.1"
    command          = ["sh", "-c"]
    args             = ["echo base start; sleep 45; echo base done"]
    execute_on_apply = true           # Terraform WAITS for it -> dependents start after it COMPLETES
    needs_db         = false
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
  name     = "lab-page"
  schedule = "0 3 * * *"              # daily 03:00 UTC
  image    = "curlimages/curl:8.11.1"
  command  = ["sh", "-c"]
  args     = ["curl -fsS -o /dev/null -w 'page %{http_code}\\n' http://<SERVICE>/"]   # your $SERVICE; the Service listens on 80
}]
additional_services = [{
  name  = "nginx"                     # -> Service <SERVICE>-nginx, env NGINX_URL
  image = "nginx:alpine"
  port  = 80
}]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

**Mise à jour**. Nouveaux jobs, un CronJob, un déploiement + service pour `nginx`, et un déploiement progressif (rollout) de Hoppscotch
(qui intègre `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
# <SERVICE>-lab-dependent START is after <SERVICE>-lab-base DONE

kubectl create job lab-page-manual --from=cronjob/"$SERVICE"-lab-page -n "$NS"
kubectl wait --for=condition=complete job/lab-page-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-page-manual                                # page 200

kubectl get deploy,svc -n "$NS" | grep nginx                             # <SERVICE>-nginx
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"="}{.value}{"\n"}{end}' | grep NGINX_URL
```

Hoppscotch ne lit pas `NGINX_URL`, et comme les requêtes sont envoyées depuis le navigateur, Hoppscotch
ne peut pas non plus appeler le compagnon au sein du cluster — celui-ci n'ayant pas d'adresse publique. *L'ordre des jobs, le CronJob
et le compagnon sont vérifiés sur `App_GKE`, Groupe
11 ; ils ne sont pas réexécutés sur Hoppscotch.*

#### Pour aller plus loin {#explore-further-7}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son paramètre `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` amène Terraform à attendre leur **achèvement**.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Hoppscotch n'a **aucun job d'initialisation par défaut**, il n'y a donc rien à reformuler.
- Les jobs ne sont recréés que lorsque leur définition change ; un apply sans modification laisse les jobs terminés intacts.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-page-manual -n "$NS"`).

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** activer Binary Authorization pour cette application, observer son fonctionnement et comprendre la configuration du pipeline Cloud Build déclenché par GitHub ainsi que du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et consulter les paramètres du cluster ainsi que la politique du projet ; constater que la politique par défaut ne bloque rien ; parcourir les paramètres de CI/CD et de Cloud Deploy.
**Temps :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un token d'accès personnel GitHub (Personal Access Token, `repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite aucun élément externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Active un déclencheur Cloud Build pour les builds et déploiements automatisés. |
| `github_repository_url` | `""` | Yes | URL HTTPS complète du dépôt GitHub. Requis lorsque enable_cicd_trigger est défini à true. |
| `github_token` | `""` | Yes | Jeton d'accès personnel GitHub (Personal Access Token). Requis lorsque enable_cicd_trigger est défini à true. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. Alternative à github_token. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Configuration avancée du déclencheur. Exemple : &#123; branch_pattern = "^main$", included_files = [], ignored_files = [], trigger_name = null, description = "Build trigger", substitutions = &#123;} }. |
| `enable_cloud_deploy` | `false` | **No** | Bascule la CI/CD vers un pipeline Cloud Deploy géré par Google. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Étapes du pipeline de promotion Cloud Deploy. La suppression d'une étape de la liste entraîne la suppression de la base de données et des buckets associés à cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les examine et que la politique du projet exige des attestation (attestations). Ces deux éléments sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` est masqué sur ce module et n'est pas transmis par `Hoppscotch_GKE/main.tf`,
de sorte que la valeur par défaut du socle (`ALWAYS_ALLOW` : chaque image s'exécute) s'applique.

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update** (le formulaire avertit que l'opération n'est pas update-safe). Attendez-vous à ce que l'attestateur, la note (note) et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

*Vérifié sur `App_GKE`, Groupe 12 ; non réexécuté sur Hoppscotch.*

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images sont refusées uniquement lorsque la politique du projet exige des attestation **et** que le cluster examine les images. Ces deux paramètres sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), puis s'appliquent à l'ensemble des pods du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Le build de Hoppscotch se résume à une ligne `FROM`, un déclencheur n'est donc utile que si votre dépôt contient votre propre Dockerfile à cet effet. Avec un dépôt et un jeton, vous configureriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez à l'aide de `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, envoyez un commit (push) et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) ainsi qu'un espace de noms par étape ; les promotions vers `prod` nécessitent une approbation.

#### Pour aller plus loin {#explore-further-8}

- Une politique plus stricte (`REQUIRE_ATTESTATION`) est définie dans `Services_GCP`, et non ici. Elle s'applique à l'ensemble du projet et refuse toute image qui n'a pas été signée par chaque attestateur spécifié dans la politique, y compris lors des retours arrière.

#### Points de vigilance {#watch-out-for-10}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail de chaque espace de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD est rejeté au moment du plan — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms propres à chaque étape.

#### Rétablir {#revert-10}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Monter le partage NFS, vérifier que les fichiers qui y sont écrits survit au remplacement d'un réplica, et comprendre pourquoi Hoppscotch n'en a pas besoin.

**Vous allez :** activer le NFS sur `/srv/shared` · écrire depuis un job jetable, redémarrer l'application et relire les données · observer le changement de stratégie de déploiement.
**Durée :** 20 min · **Coût :** nul (serveur NFS partagé) · **Prérequis / configuration externe :** un serveur NFS Services_GCP en cours d'exécution.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `false` | **No** | Fournit un dossier réseau partagé (NFS). Hoppscotch est sans état (stateless) et ne requiert pas de NFS. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Chemin du système de fichiers pour le montage NFS à l'intérieur du conteneur. Utilisé uniquement lorsque enable_nfs est à true. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (ex. : 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour la machine virtuelle GCE NFS intégrée (inline) lorsqu'aucun serveur existant n'est trouvé. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

Hoppscotch ne conserve rien sur disque, ce lab présente donc uniquement le mécanisme. Malgré le texte du formulaire, le partage n'est pas un service de fichiers géré ici : il s'agit du serveur NFS partagé fourni par Services_GCP.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs      = true
nfs_mount_path  = "/srv/shared"
nfs_volume_name = "lab-nfs-vol"
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Update** (attention : `enable_nfs` n'est pas update-safe). Avec le NFS monté, la stratégie inférée
devient `Recreate`, ce qui fait s'arrêter le réplica avant que le nouveau ne démarre — une courte interruption. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'          # Recreate
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].volumeMounts[*]}{.name}{" "}{.mountPath}{"\n"}{end}'   # lab-nfs-vol /srv/shared
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"="}{.value}{"\n"}{end}' | grep NFS_SERVER_IP
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"                              # 200
```

*Le montage NFS et l'opération d'écriture, redémarrage et lecture sur le partage sont vérifiés sur `App_GKE`, Groupe 13 ; non réexécutés sur Hoppscotch.*

#### Points de vigilance {#watch-out-for-11}

- Un partage vide ne prouve pas que le NFS est inutilisé lorsque `enable_redis = true` sans `redis_host` :
  le serveur NFS fait alors également office d'hôte Redis (Lab 15).
- `job_active_deadline_seconds` est masqué sur ce module et n'est pas transmis.

#### Rétablir {#revert-11}

```hcl
enable_nfs      = false
nfs_mount_path  = "/mnt/nfs"
nfs_volume_name = "nfs-data-volume"
```

La stratégie revient à `RollingUpdate`.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** Activer Cloud Storage, provisionner un bucket et le monter dans le réplica, puis chiffrer les buckets avec une clé gérée par le client.

**Vous allez :** activer `create_cloud_storage` · créer un bucket `lab` et le monter sur `/mnt/lab` · importer un fichier et le consulter depuis la spécification du réplica et le bucket · activer CMEK.
**Durée :** 30 min · **Coût :** faible (stockage dans un bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `false` | **No** | Indique si le module provisionne des buckets GCS. Hoppscotch est sans état (stateless) et ne nécessite généralement aucun stockage persistant. |
| `storage_buckets` | `[]` | **No** | Configurations des buckets Cloud Storage. Utilisé uniquement lorsque create_cloud_storage est à true. |
| `gcs_volumes` | `[]` | **No** | Volumes GCS Fuse à monter à l'intérieur du conteneur. |
| `manage_storage_kms_iam` | `false` | **No** | Crée le trousseau de clés KMS CMEK et accorde le rôle d'chiffreur/déchiffreur au compte de service GCS. |
| `enable_artifact_registry_cmek` | `false` | **No** | Crée une clé KMS pour Artifact Registry et active le chiffrement CMEK des images de conteneurs. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. |
| `delete_untagged_images` | `true` | Yes | Supprime automatiquement les images sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement basé sur un socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas (vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à 30 jours, la valeur par défaut de Services_GCP). |
| `image_retention_days` | `30` | Yes | Nombre de jours après lesquels les images peuvent être supprimées d'Artifact Registry. Définissez à 0 pour désactiver.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement basé sur un socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas (vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à 30 jours, la valeur par défaut de Services_GCP). |

L'état de Hoppscotch réside dans le navigateur de chaque utilisateur. Le module définit donc `create_cloud_storage = false`
et sa configuration ne déclare aucun bucket ni montage. `storage_buckets` n'est pris en compte que lorsque
`create_cloud_storage = true`. L'ajout d'un montage intègre le sidecar GCS Fuse dans le réplica.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
create_cloud_storage = true
storage_buckets = [{
  name_suffix        = "lab"           # -> gs://gcs-<SERVICE>-lab
  versioning_enabled = true
}]
gcs_volumes = [{
  name       = "lab"                   # matches name_suffix, so bucket_name is derived
  mount_path = "/mnt/lab"
  readonly   = true
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne tolèrent pas la mise à jour). Un bucket
et potentiellement une clé KMS sont créés, et les réplicas effectuent un déploiement progressif avec le montage. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-lab" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].volumeMounts[*]}{.name}{" "}{.mountPath}{"\n"}{end}'   # lab /mnt/lab
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.initContainers[*]}{.name}{"\n"}{end}{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'   # now includes the gcsfuse sidecar
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"                                   # 200
```

*Bucket, montage et CMEK vérifiés sur `App_GKE`,
Groupe 14 ; non réexécutés sur Hoppscotch.*

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` **ne** tolère **pas** la mise à jour et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **ainsi que son contenu**.
- Pour une application non root écrivant dans un montage, définissez `mount_options` avec un `uid`/`gid` explicite ; Hoppscotch n'écrivant jamais, un montage en lecture seule suffit ici.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé possède sa propre politique.

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = []           # DELETES gs://gcs-<SERVICE>-lab and its objects
create_cloud_storage   = false
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé demeure (inutilisée) dans le projet.

---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** Découvrir exactement quelles variables Redis le module injecte et confirmer que Hoppscotch ne les utilise pas.

**Vous allez :** activer Redis sans hôte · lire `REDIS_HOST` et le comparer avec le serveur NFS · annuler.
**Durée :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** un serveur NFS Services_GCP en cours d'exécution (qui héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | Yes | Active Redis pour la limitation du taux (rate limiting) et la détection de bots de Hoppscotch. Recommandé pour les déploiements exposés publiquement. Lorsqu'il est à true et qu'aucun redis_host n'est fourni, sa valeur par défaut est 127.0.0.1 (sidecar). |
| `redis_host` | `""` | Yes | Nom d'hôte ou adresse IP du serveur Redis. Laissez vide pour utiliser 127.0.0.1 par défaut lorsque enable_redis est à true (par ex. '10.0.0.5'). |
| `redis_port` | `"6379"` | Oui | Port TCP sur lequel le serveur Redis est à l'écoute (par ex. '6379'). |
| `redis_auth` | `""` | Yes | Mot de passe d'authentification pour le serveur Redis. Laisse vide si Redis ne requiert pas d'authentification. Traité comme sensible. Définir une valeur MODIFIE également ce que le module socle injecte : tant qu'il est vide, le module socle injecte REDIS_URL (redis://host:port) ; une fois défini, le module socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne soit jamais placé dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |

**L'interface front-end de Hoppscotch n'utilise pas Redis.** Le texte du formulaire concernant « la limitation du taux et la détection de bots » ne s'applique pas à ce module, et son affirmation selon laquelle un champ `redis_host` vide signifie `127.0.0.1 (sidecar)` est erronée : le socle (foundation) injecte **l'IP du serveur NFS**
(`App_GKE/main.tf`), et il n'y a pas de sidecar Redis.

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true
redis_host   = ""          # empty -> the NFS server, which co-hosts Redis
enable_nfs   = true        # needed if no NFS server is otherwise discoverable
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Les réplicas effectuent un déploiement progressif avec les variables Redis. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"="}{.value}{"\n"}{end}' \
  | grep -E "^(REDIS_|NFS_SERVER_IP)"
# REDIS_HOST equals NFS_SERVER_IP; REDIS_PORT 6379
```

*Injection Redis vérifiée sur `App_GKE`, Groupe 15 ;
non réexécutée sur Hoppscotch.*

#### Points de vigilance {#watch-out-for-13}

- `redis_port` et `redis_auth` décrivent le serveur ; ils ne le modifient pas.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
redis_host   = ""
enable_nfs   = false
```

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** Comprendre la configuration « sans base de données » de Hoppscotch et observer les sécurisations au moment du plan (plan-time guards) rejeter les fonctionnalités de base de données.

**Vous allez :** confirmer qu'il n'y a pas de base de données, de proxy ou de secret de mot de passe · soumettre une fonctionnalité de base de données et lire le refus · découvrir quels champs de ce groupe n'ont aucun effet.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"NONE"` | **Non** | Type de base de données Cloud SQL. Hoppscotch n'utilise pas de base de données — ce paramètre doit rester sur « NONE ». |
| `application_database_name` | `"hoppscotchdb"` | Oui | Nom de la base de données. Non applicable à Hoppscotch. REMARQUE : cette valeur ne nomme PAS la base de données. Les deux modules Foundation dérivent le vrai nom de la base de données du seul NOM DU SERVICE (database_name_full, avec les tirets remplacés par des traits de soulignement) ; la base de données porte donc toujours le nom du déploiement et jamais celui de cette variable. Conservée pour la compatibilité et SANS EFFET : la modifier ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"hoppscotchuser"` | Yes | Utilisateur de base de données. Non applicable à Hoppscotch. REMARQUE : cette valeur ne nomme PAS l'utilisateur de base de données. Les deux modules socles déduisent le véritable utilisateur du NOM DU SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Non utilisé par Hoppscotch. Plage valide : 16–64. AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données utilise toujours la précédente, et l'ancienne version est détruite, il n'y a donc aucun retour arrière. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est pas le même cheminement que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier apply. |
| `enable_postgres_extensions` | `false` | Oui | Active les extensions PostgreSQL. Non applicable à Hoppscotch. |
| `postgres_extensions` | `[]` | Oui | Extensions PostgreSQL à installer. Non applicable à Hoppscotch. |
| `enable_mysql_plugins` | `false` | Oui | Active les plugins MySQL. Non applicable à Hoppscotch. |
| `mysql_plugins` | `[]` | Oui | Plugins MySQL à installer. Non applicable à Hoppscotch. |
| `enable_auto_password_rotation` | `false` | Oui | Active la rotation automatique des secrets. Non applicable à la clé de session de Hoppscotch. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après une rotation de secret avant de redémarrer les pods (par ex., 90). |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le mot de passe de la base de données. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |

**Ce qui s'applique ici.** La configuration de l'application Hoppscotch fixe le type de base de données à `NONE`, de sorte que le module socle ne crée aucune base de données, aucun utilisateur, aucun secret de mot de passe, aucun sidecar proxy ni aucun job de base de données. Le backend Hoppscotch, qui nécessiterait PostgreSQL, n'est pas déployé. `application_database_name`, `application_database_user`, `database_password_length`, les listes d'extensions et de plugins, `rotation_propagation_delay_sec` et les alias `db_*_env_var_name` n'ont aucun effet.

Contrairement à certains modules sans base de données, ce wrapper **transmet `database_type`** (par défaut `NONE`) afin que les protections du socle fonctionnent, et le module y ajoute les siennes.

#### Step 1 — Configure (to be refused) {#step-1--configure-to-be-refused}

```hcl
enable_auto_password_rotation = true
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Update**. Le plan échoue : *"enable_auto_password_rotation = true requires database_type to be set to a valid database engine (not "NONE")."* Rien n'est modifié. Essayez `enable_postgres_extensions
= true` pour le message de la variante PostgreSQL, ou `database_type = "POSTGRES"` pour celui du module : *"Hoppscotch does not use a database. database_type must be 'NONE'. …"* *Lu dans le code (`App_GKE/validation.tf`, `Hoppscotch_GKE/validation.tf`) ; non exécuté.*

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'   # no cloud-sql-proxy
kubectl get jobs,cronjobs,secretsync -n "$NS"                                                            # none
```

*Vérifié sur Homepage_GKE (exécuté de référence le 18/11/2026) : aucun proxy, aucun job, CronJob ou SecretSync, et aucune base de données sur l'instance Cloud SQL partagée, pour une appli `NONE`.*

#### Points de vigilance {#watch-out-for-14}

- Les éléments `DB_NAME`, `DB_PORT=0` et `DB_HOST` vide (tâche 2) injectés sont des valeurs par défaut du socle, et non une
  base de données.
- Exécuter Hoppscotch complet (connexion, équipes, synchronisation) nécessite son backend et PostgreSQL. Ce module ne les déploie pas, et aucun paramètre ici ne les ajoute.

#### Rétablir {#revert-14}

```hcl
enable_auto_password_rotation = false
enable_postgres_extensions    = false
database_type                 = "NONE"
```

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** Comprendre pourquoi la sauvegarde de la base de données du socle n'a rien à sauvegarder sur Hoppscotch, et où se trouvent réellement les données de ses utilisateurs.

**Vous allez :** confirmer l'absence de CronJob d'export · constater que `backup_retention_days` n'a rien à traiter · observer un refus d'import. **Durée :** 10 min · **Coût :** négligeable · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron pour les jobs de sauvegarde. Hoppscotch est sans état ; ceci s'applique uniquement si des sauvegardes sont configurées. |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket GCS de sauvegarde. |
| `enable_backup_import` | `false` | **Non** | Déclenche un job d'import unique lors du déploiement. Ne s'applique pas à Hoppscotch. |
| `backup_source` | `"gcs"` | Oui | Type de source de sauvegarde. Ne s'applique pas à Hoppscotch. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde. Ne s'applique pas à Hoppscotch. |
| `backup_uri` | `""` | **No** | Inutilisé. L'importation lit `backup_file`, un nom de fichier présent dans le bucket des sauvegardes. |

**Ce qui s'applique ici.** Le CronJob d'export, sa planification et l'import fonctionnent tous sur une base de données Cloud SQL ou, pour un site sans base de données, sur son propre disque, le disque partagé ou ses buckets ; en l'absence de ces éléments, aucun CronJob `db-export` ou `files-export` n'est créé et `backup_schedule` ne modifie rien. Le bucket de sauvegardes `gcs-$SERVICE-backups` est tout de même créé, et `backup_retention_days` n'a aucun effet : il ne s'agit pas d'une règle de cycle de vie du bucket, mais de l'âge après lequel un job de sauvegarde supprime ses propres archives, et ce site ne possède pas de job de sauvegarde. `backup_source` et `backup_format` sont uniquement lus par un import, et `backup_uri` n'est jamais transmis au module socle.

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
backup_retention_days = 21          # no effect here: this site has no backup job
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mise à jour**. Ce site n'a pas de job de sauvegarde, la valeur n'a donc aucun effet sur lequel agir ; la charge de travail n'est pas modifiée. ~2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

```bash
kubectl get cronjobs -n "$NS"                                                        # none
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

Soumettez ensuite `enable_backup_import = true` : la planification échoue avec *"enable_backup_import =
true, but this site has no database, no disk of its own, no shared disk and no bucket of its
own: there is nothing to restore into."* (autrement dit : ce site n'a ni base de données, ni disque propre, ni disque partagé, ni bucket à lui ; il n'y a donc rien vers quoi restaurer la sauvegarde). *Lu dans le code (`App_GKE/validation.tf`) ; non
exécuté.*

**Sauvegardez ce que les utilisateurs ont réellement.** Les collections et environnements de chaque utilisateur résident dans leur propre navigateur. Dans Hoppscotch, exportez-les au format JSON depuis les panneaux **Collections** et **Environnements**. *Comportement du produit Hoppscotch, non testé ici.*

#### Rétablir {#revert-15}

```hcl
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** Comprendre que les scripts SQL personnalisés nécessitent une base de données, ce que Hoppscotch ne possède pas.

**Vous allez :** soumettre la fonctionnalité et lire le refus au moment de la génération du plan (plan-time).
**Durée :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Exécute des scripts SQL personnalisés à partir d'un bucket GCS. Ne s'applique pas à Hoppscotch (pas de base de données). |
| `custom_sql_scripts_bucket` | `""` | Yes | Bucket GCS pour les scripts SQL. Ne s'applique pas à Hoppscotch. |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe de chemin pour les scripts SQL dans le bucket GCS. Ne s'applique pas à Hoppscotch. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécute les scripts SQL en tant qu'utilisateur administrateur de la base de données. Ne s'applique pas à Hoppscotch. |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<any-bucket>"
custom_sql_scripts_path   = "sql"
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Mise à jour**. Le plan échoue : *"enable_custom_sql_scripts = true requires database_type to be set to a valid database engine (not "NONE")."* Rien n'est modifié. *Lu à partir du code (`App_GKE/validation.tf`) ; non exécuté.*

#### Rétablir {#revert-16}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Comprendre le rééquilibreur de charge mondial Gateway API par lequel Hoppscotch est publié par défaut — son certificat `nip.io`, sa sonde de santé et son IP statique — et le déplacer vers votre propre domaine.

**Vous allez :** relire la passerelle (Gateway) déjà créée par le socle · voir sa sonde de santé refléter la sonde de vivacité · ajouter votre propre domaine et observer les URL auto-référentes s'y adapter · apprendre ce que fait le renommage de l'IP statique.
**Temps :** 40 min (l'émission du certificat représente la majeure partie) · **Coût :** un équilibreur de charge d'application externe mondial et une IP statique mondiale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la capacité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Balises réseau appliquées aux nœuds et pods GKE pour le ciblage des règles de pare-feu VPC. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les balises de ses machines. |
| `enable_custom_domain` | `true` | **No** | Provisionne un Ingress Kubernetes pour le routage de domaine personnalisé. Requis pour la terminaison SSL personnalisée. |
| `application_domains` | `[]` | **No** | Noms de domaine personnalisés pour l'Ingress de l'application. Utilisé uniquement lorsque enable_custom_domain est défini sur true. (par ex., ['search.example.com']) |
| `reserve_static_ip` | `true` | Yes | Provisionne une IP externe statique mondiale pour l'équilibreur de charge. Recommandé pour un mappage DNS stable. |
| `static_ip_name` | `""` | **No** | Nom de la ressource d'adresse IP statique. Laissez vide pour une génération automatique. |

#### Étape 1 — Configurer {#step-1--configure-16}

La configuration de base a déjà activé la Gateway (`enable_custom_domain = true`, `application_domains = []`, `reserve_static_ip = true`), commencez donc directement par l'étape 3 pour la relire. Pour ajouter votre propre domaine :

```hcl
enable_custom_domain = true
application_domains  = ["api-client.example.com"]   # your domain
reserve_static_ip    = true
```

#### Étape 2 — Appliquer {#step-2--apply-17}

**Update**. Un certificat Certificate Manager pour votre domaine est ajouté au mappage de certificats de la Gateway ; l'IP de la Gateway ne change pas. Après l'apply, créez un enregistrement `A` pour le domaine pointant vers l'IP de la Gateway et accédez au nouvel hôte une fois que la résolution DNS est effective.

#### Étape 3 — Vérifier {#step-3--verify-16}

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE for the nip.io name; PROVISIONING -> ACTIVE for yours
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"="}{.value}{"\n"}{end}' | grep -E "^(VITE_BASE_URL|DOMAIN)="
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"              # 200
```

Vérifiez quel hôte `VITE_BASE_URL` transporte après l'ajout d'un domaine : il suit l'URL de service du socle. Une nouvelle passerelle peut renvoyer `404`/`502` ou refuser le protocole TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et l'émission du certificat prend généralement 10 à 60 minutes. *La passerelle, `nip.io` 200 et le service ClusterIP pour une application sans base de données sont vérifiés sur Homepage_GKE (exécution représentative du 18-11-2026) ; les domaines personnalisés et le renommage d'IP statique sont vérifiés sur `App_GKE`, Groupe 19.*

#### Pour aller plus loin {#explore-further-9}

- **Désactiver la passerelle** (`enable_custom_domain = false`) : la passerelle, le certificat et l'IP mondiale sont supprimés, une adresse `$SERVICE-lb-ip` régionale est réservée et le service devient un composant L4 `LoadBalancer` sur du HTTP simple. Les valeurs `VITE_*` suivent vers `http://<that-ip>`. Lisez la nouvelle adresse avec `kubectl get svc "$SERVICE" -n "$NS"`, naviguez vers `http://<that-ip>/`, puis réactivez-la. *Code uniquement sur Hoppscotch.*
- **Renommage de l'IP statique (non sécurisé pour les mises à jour) :** `static_ip_name = "lab-gke-ip"` réadresse la passerelle — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat.
- Définissez `network_tags = ["lab-tag", "nfsserver"]` et vérifiez que rien ne change (`kubectl get nodes -o wide` ne montre aucun nouveau tag).

#### Points de vigilance {#watch-out-for-15}

- L'activation ou la désactivation de la passerelle modifie l'adresse publique. Mettez à jour les enregistrements DNS et les favoris ; les navigateurs des utilisateurs conservent leurs données par hôte, de sorte qu'un nouvel hôte démarre avec un espace de travail vide.
- Utilisez la forme **avec tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points résout également l'adresse mais n'a pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-17}

```hcl
enable_custom_domain = true
application_domains  = []          # back to the nip.io host
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

Si vous avez renommé l'IP statique, l'annulation (revert) réattribue à nouveau une adresse à la Gateway — relisez `HOST` et `URL` (Tâche 1, étape 4). Supprimez tout enregistrement DNS que vous auriez créé.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la passerelle · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée réussir.
**Temps :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; la passerelle active (`enable_custom_domain = true` du lab 19, ou `enable_cloud_armor = true` du lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les gardes de la phase de plan de l'étape 2 se déclenchent sans celle-ci.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Active Identity-Aware Proxy pour exiger une authentification par identité Google avant d'accéder à Hoppscotch. Recommandé pour les déploiements internes. |
| `iap_authorized_users` | `[]` | Yes | Liste d'autorisation des utilisateurs IAP. Accorde l'accès aux utilisateurs via IAP. (par ex., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Liste d'autorisation des groupes IAP. Accorde l'accès aux groupes via IAP. (par ex., ['group:devs@example.com']) |
| `iap_oauth_client_id` | `""` | Yes | ID client OAuth 2.0 pour le service backend IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_oauth_client_secret` | `""` | Yes | Secret client OAuth 2.0 pour IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_support_email` | `""` | Yes | Adresse e-mail du support affichée sur l'écran de consentement OAuth. Requis lorsque enable_iap est défini sur true. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → OAuth consent screen** (APIs et services → Écran de consentement OAuth) : configurez-le (type *Internal* (Interne) si votre projet se trouve dans une organisation, sinon *External* (Externe)), avec votre e-mail de support.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID** (APIs et services → Identifiants → Créer des identifiants → ID client OAuth), type **Web application** (Application Web). Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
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

Testez d'abord **sans** l'ID/le secret client : le plan échoue avec le message *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* (Lorsque enable_iap est vrai, iap_oauth_client_id et iap_oauth_client_secret doivent tous deux être fournis. Sans identifiants, l'IAP est désactivée silencieusement et l'application est exposée sans authentification.) — ainsi que la vérification associée pour une identité autorisée. Renseignez-les ensuite et cliquez sur **Update** (Mettre à jour). Comptez environ 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-17}

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion, vous voyez Hoppscotch. Un utilisateur ne figurant pas sur la liste voit une page d'accès refusé d'IAP. L'IAP est le **seul** moyen de connexion pour cet Hoppscotch. Les requêtes étant envoyées par le navigateur, l'IAP contrôle qui peut charger l'application, et non les API qu'elle peut atteindre.

#### Pour aller plus loin {#explore-further-10}

- Le front-end d'Hoppscotch ne lit pas l'assertion d'identité IAP ; la connexion sert purement de filtre en amont.
- Essayez `enable_cdn = true` avec l'IAP activée : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."* (Cloud CDN et IAP ne peuvent pas être activés ensemble.)

#### Points de vigilance {#watch-out-for-16}

- L'IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est activée, un service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de seconde adresse (voir le lab 19 *Pour aller plus loin*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière l'IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il donne donc également accès aux autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée lors du plan plutôt que de bloquer tout le monde.

#### Rétablir {#revert-18}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` vers `https://$HOST/` renvoie à nouveau 200. Supprimez le client OAuth dans la console si vous n'en avez plus besoin.

---

*L'IAP sur le backend de la Gateway, la redirection 302 vers la connexion Google et les contrôles au moment du plan sont vérifiés sur `App_GKE`, groupe 20 ; non réexécutés sur Hoppscotch. Ce module transmet `iap_support_email`, ce qui permet d'activer l'IAP depuis son formulaire.*

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément ce que fait `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor sur la Gateway déjà présente dans le socle · trouver la politique associée au service backend de la Gateway · voir les sondes d'attaque SQLi/XSS passer de 200 à 403 · activer le CDN hors bande.
**Temps :** 35 min (propagation des règles ~5–10 min) · **Coût :** une politique Cloud Armor (frais mensuels + par règle) et l'équilibreur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** (Non) | Attache une règle de sécurité Cloud Armor au backend de l'Ingress GKE pour la protection WAF et DDoS. |
| `admin_ip_ranges` | `[]` | Yes (Oui) | Plages CIDR administrateur autorisées pour l'accès privilégié. (par ex. ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune politique n'est associée. |
| `enable_cdn` | `false` | Yes (Oui) | Active Cloud CDN sur le backend de l'Ingress GKE. S'applique uniquement lorsque enable_custom_domain est défini sur true. |

#### Étape 1 — Configurer {#step-1--configure-17}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Mise à jour** (avertissement : `enable_cloud_armor` ne peut pas être modifié sans redéployer). La politique est créée et associée au backend de la Gateway existant ; l'adresse ne change pas. ~10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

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

*Vérifié sur `Odoo_GKE`, groupe 21 — XSS/SQLi 403 après ~7 min ; non réexécuté sur Hoppscotch.* Les bundles JS/CSS d'Hoppscotch sont des fichiers statiques, leur mise en cache par le CDN est donc particulièrement adaptée.

Activez le CDN vous-même (le module ne peut pas le faire), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-11}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"; done | sort | uniq -c`) — dès que la règle basée sur le taux se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles WAF.

#### Points de vigilance {#watch-out-for-17}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre du module est toujours associée.
- Armor ne protège que la Gateway. Une IP L4 externe restante sur le Service (section *Pour aller plus loin* du Lab 19) n'est pas protégée.
- Un paramètre CDN ajouté hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors de la réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-19}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La politique est dissociée et supprimée. La Gateway reste, car `enable_custom_domain` est toujours `true`.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Temps :** 15 min · **Coût :** volume de Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Yes (Oui) | Applique l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès au réseau VPC-SC. Découverte automatique si vide. |
| `vpc_sc_dry_run` | `true` | Oui | Si vrai, les violations VPC-SC sont consignées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Yes (Oui) | ID d'organisation GCP pour la politique VPC-SC. Découvert automatiquement s'il est vide. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge. |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_audit_logging = true
# Only in a bring-your-own project inside an organisation:
# enable_vpc_sc    = true
# vpc_sc_dry_run   = true
# admin_ip_ranges  = ["<your-ip>/32"]     # Group 21 field; required for VPC-SC
# organization_id  = "<your-org-id>"      # if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-19}

**Mise à jour** (avertissement sur `enable_audit_logging`). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-19}

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"   # a pod start makes the platform read secrets; or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-12}

- Dans **IAM et administration → Journaux d'audit**, consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violations avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-18}

- Les configurations d'audit sont **à l'échelle du projet** : elles affectent la journalisation (et le coût) pour chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux en mode simulation (dry-run) peut bloquer simultanément les récupérations d'images, le proxy Cloud SQL et les lectures Secret Manager.

#### Rétablir {#revert-20}

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — contrôleur, pods, autoscaler et budget de perturbation (disruption budget) :

   ```bash
   kubectl get deploy,sts,pods,hpa,pdb,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Mettre à l'échelle** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** (Mettre à jour) — le
   module gère la spécification de la charge de travail et le HPA, un `kubectl scale` manuel est donc
   écrasé. Le HPA ne descend jamais en dessous d'un réplica ; pour libérer de la capacité
   de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (tâche 6).

3. **Mettre à jour Hoppscotch** en modifiant `application_version` (lab 3) ; Cloud Build reconstruit
   l'image légère et les pods effectuent un roulement un par un (`RollingUpdate`).

4. **Redémarrer les pods** pour intégrer une image `latest` reconstruite ou un secret pivoté :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

   Les pods utilisent `imagePullPolicy: Always`, un redémarrage récupère donc le condensé (digest) actuel du tag.

5. **Rien à sauvegarder côté serveur.** Les données utilisateur résident dans chaque navigateur ; demandez aux utilisateurs d'exporter leurs collections et environnements (lab 17).

6. **Jobs :** `kubectl get jobs,cronjobs -n "$NS"` — uniquement ceux que vous avez ajoutés.

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # the front end's web server log
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="hoppscotch"` pour l'application seule, ou `severity>=ERROR` pour les échecs. Les erreurs de connexion au backend apparaissent dans la console du **navigateur**, et non dans ces logs.

2. **Monitoring** — avec `support_users` activé (Lab 2), ouvrez **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, et consultez **Alerting → Policies** et **Uptime checks** (Lab 10). La page **Kubernetes Engine → Workloads** affiche le CPU, la mémoire et le nombre de redémarrages par réplica (pod).

3. **Vue du répartiteur de charge** — **Network services → Load balancing** (Services réseau → Équilibrage de charge) affiche le taux de requêtes, la latence et l'intégrité du backend pour la Gateway, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes du répartiteur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

- **Le trafic du navigateur va vers `api.hoppscotch.io` :** une valeur `VITE_*` est manquante ou indique toujours
  `$(GKE_SERVICE_URL)`, ou le navigateur exécute une ancienne copie en cache. Vérifiez l'environnement (tâche 2, étape 2) et désenregistrez le service worker.
- **La connexion, les équipes ou la synchronisation ne fonctionnent pas ; la console affiche une erreur de backend :** comportement attendu — ce module ne déploie que le front-end (Vue d'ensemble).
- **Les collections ont disparu :** elles sont stockées par navigateur et par hôte. Un navigateur différent, un autre appareil, une fenêtre de navigation privée, des données de site effacées ou un nouveau nom d'hôte (lab 19) démarrent sur un état vide.
- **La Gateway renvoie 503 / 404 / pas de TLS :** attendez 5 à 15 minutes après `PROGRAMMED` et jusqu'une heure pour le certificat. Si le problème persiste, vérifiez que `/` sur le pod renvoie explicitement un code 200 (`kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`). `gcloud compute backend-services
  get-health` indiquant `EMPTY` n'apporte aucune information utile ; fiez-vous à la réponse HTTP traversant l'équilibreur de charge.
- **Pod en attente (Pending) :** `kubectl describe pod` indique `exceeded quota` (lab 8), `Insufficient
  cpu/memory` pendant qu'Autopilot ajoute un nœud (veuillez patienter), ou `FailedScaleUp` (quota de CPU du projet).
- **Échec du build de l'image :** généralement un tag `application_version` qui n'existe pas pour
  `hoppscotch/hoppscotch-frontend` (lab 3). Examinez **Cloud Build → History** (Cloud Build → Historique) ; la charge de travail conserve
  son image précédente.
- **Un paramètre est « applied » (appliqué) mais rien n'a changé :** consultez la section *Watch out for* (Attention à) du lab —
  `stateful_fs_group`, `service_annotations` /
  `service_labels`, `health_check_config` / `startup_probe_config`, `container_port`,
  `network_tags`, `backup_uri`, `cloud_armor_policy_name`, les paramètres de rétention du registre et les
  clés d'objet mal orthographiées (ignorées silencieusement).
- **Le plan échoue sur une fonctionnalité de base de données :** c'est normal — les gardes-fous les refusent sur une app `NONE` (Labs 16 à 18).

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône **Trash** (Corbeille) (**Delete** (Supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** (Supprimer)) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — la charge de travail Kubernetes
et l'espace de noms, les secrets Secret Manager que vous avez ajoutés, les buckets GCS,
les jobs Kubernetes, la passerelle (Gateway) et les adresses IP statiques, la règle Cloud Armor et les objets de surveillance. Les ressources possédées par **Services_GCP**
(le VPC, le cluster GKE, le serveur Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne sont
pas supprimées ici.

**Ce que laissent les labs de fonctionnalités — supprimez-les vous-même :**

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Job manuel `lab-page-manual` | Supprimé avec l'espace de noms ; supprimez plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées/inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les chez votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** (APIs et services > Identifiants) |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lors de la suppression de la Gateway |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; politique de projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une adresse IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son répartiteur de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

---

### Notes spécifiques à Hoppscotch pour les tâches 3 à 6 {#hoppscotch-specific-notes-for-tasks-36}

- **Interface uniquement.** Aucun backend, tableau de bord d'administration, base de données ou Redis n'est déployé ; la connexion, les équipes,
  la synchronisation et les liens courts ne fonctionnent pas, par conception.
- **Pas de connexion.** L'application est publique via la passerelle (Gateway). Utilisez IAP (Lab 20) si seule votre équipe doit
  y accéder.
- **Les données utilisateur sont dans le navigateur,** par navigateur et par nom d'hôte. Rien côté serveur à sauvegarder.
- **Les URL autoréférentes** proviennent de l'URL de service du socle ; vérifiez les valeurs `VITE_*`
  après toute modification de la passerelle (Gateway), du domaine ou de l'IP statique (Lab 19).
- **Les mises à niveau** consistent en un nouveau build (Lab 3) ; les navigateurs les récupèrent lorsque le service worker se met à jour.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Ceux-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit. Les lignes décrivant des bases de données ou Cloud SQL (`application_database_*`, `sql_instance_*`, `enable_cloudsql_volume`) n'ont aucun effet sur Hoppscotch, qui n'a pas de base de données ; `quota_max_*`, `binauthz_evaluation_mode`, `job_active_deadline_seconds` et `extra_service_ports` ne sont pas transmis par ce module.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **No** (Non) | La description du module. |
| `module_documentation` | voir `variables.tf` | **Non** | L'URL de la documentation du module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Spécifie les services du module. |
| `credit_cost` | `40` | **No** (Non) | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Applique une vérification du solde des crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `container_build_config` | voir `variables.tf` | Yes (Oui) | Dockerfile/Context pour les builds personnalisés. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `resource_creator_identity` | voir `variables.tf` | Yes (Oui) | E-mail du SA (compte de service) créateur utilisé pour les liaisons IAM. (par ex., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `gke_cluster_selection_mode` | `"primary"` | Yes (Oui) | Stratégie de choix du cluster cible. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application de Binary Authorization. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `explicit_secret_values` | `{}` | Yes (Oui) | Valeurs sensibles brutes à injecter directement dans les secrets Kubernetes. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `scripts_dir` | `""` | Yes (Oui) | Chemin d'accès au répertoire contenant les scripts. Utilise par défaut le répertoire de scripts intégré au module s'il est vide. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `ingress_settings` | `"all"` | Yes (Oui) | Paramètres d'entrée (Ingress). Non référencé dans GKE — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes (Oui) | Paramètre de trafic sortant (egress) du VPC. Non référencé dans GKE — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `display_name` | `"Hoppscotch"` | Yes (Oui) | Nom lisible par l'homme pour le déploiement Hoppscotch. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `description` | voir `variables.tf` | Yes (Oui) | Brève description du déploiement Hoppscotch. |
| `network_name` | `""` | Oui | Nom du réseau VPC à utiliser. Laissez vide pour une découverte automatique. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** (Non) | CIDR pour le sous-réseau GKE intégré lorsqu'un VPC existe mais qu'aucun cluster GKE n'est présent. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pods` | `""` | Yes (Oui) | Nombre maximal de pods autorisés dans l'espace de noms. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_services` | `""` | Yes (Oui) | Nombre maximal de services Kubernetes autorisés dans l'espace de noms. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pvcs` | `""` | Yes (Oui) | Nombre maximal de PVC autorisés dans l'espace de noms. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `backup_file` | `"backup.sql"` | Yes (Oui) | Un simple **nom de fichier** dans le bucket de sauvegarde — le module construit lui-même l'URI `gs://`. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend la fin du job de configuration de la base de données (db-create) avant d'avorter, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de rester suspendu jusqu'à l'expiration du délai d'attente global du build. Définissez-le au moins sur la durée d'exécution propre du job augmentée d'une marge. |
| `prereq_subnet_cidr_override` | `""` | **No** (Non) | Remplacement du sous-réseau VPC intégré. Intégré (inline) uniquement. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **No** (Non) | Utiliser une instance Cloud SQL spécifique au lieu de découvrir celle de Services_GCP. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reprend la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc sa modification n'a aucun effet ici. Valeur par défaut : une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré (inline). Intégré (inline) uniquement. |
| `job_active_deadline_seconds` | `3600` | Yes | Budget de temps réel pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non à partir du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, de sorte que le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le socle (Foundation) ; main.tf ne le transmet pas, donc la valeur par défaut propre à App_GKE s'applique - le même schéma inerte que job_execution_wait_timeout. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Acheminez les alertes de surveillance vers des personnes et apposez des libellés d'attribution des coûts sur chaque ressource, puis consultez le tableau de bord et les alertes qui s'affichent |
| Lab 3 — Identité de l'application | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms de ressources, et comprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime et mise à l'échelle | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et apprendre quels paramètres de runtime ne prennent effet qu'à la création |
| Lab 5 — Variables d'environnement et secrets | Injectez une configuration en clair et des secrets Secret Manager dans le pod, et observez les valeurs ayant l'apparence d'identifiants être automatiquement déplacées vers un Secret Kubernetes |
| Lab 6 — Backend et cluster GKE | Verrouillez l'espace de noms avec une NetworkPolicy, ajustez le délai de grâce, l'affinité et le délai d'expiration du déploiement, et maintenez le chemin de la Gateway opérationnel |
| Lab 7 — StatefulSet / PVC | Convertissez la charge de travail en un StatefulSet avec un disque persistant par pod et **prouvez** la persistance avec un enchaînement écriture-redémarrage-lecture |
| Lab 8 — Quota de ressources | Plafonnez la consommation de l'espace de noms avec une ResourceQuota dimensionnée pour que les rolling updates continuent de fonctionner |
| Lab 9 — Fiabilité | Maintenez l'application disponible pendant les mises à niveau des nœuds avec un PodDisruptionBudget et répartissez les réplicas entre les zones |
| Lab 10 — Observabilité | Ajustez les sondes de démarrage, de vivacité et de disponibilité (readiness) (qui pilotent également la sonde de santé de la Gateway), et ajoutez un test de disponibilité et une alerte personnalisée |
| Lab 11 — Automatisation des charges de travail | Exécutez des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application atteint via une URL injectée |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la politique ; parcourez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — Stockage NFS | Déplacez le montage NFS partagé, prouvez que les fichiers survivent à un redémarrage, et découvrez pourquoi le NFS fournit également Redis |
| Lab 14 — Cloud Storage | Provisionnez un bucket, montez-le dans le pod avec GCS Fuse, écrivez-y en tant qu'utilisateur applicatif non root et chiffrez-le avec une clé CMEK |
| Lab 15 — Cache Redis | Pointez l'application vers un hôte/port Redis et observez comment la définition d'un mot de passe modifie ce qui est injecté |
| Lab 16 — Backend de base de données | Comprenez la configuration « sans base de données » de Hoppscotch et observez les gardes au moment du plan refuser les fonctionnalités de base de données |
| Lab 17 — Sauvegarde et maintenance | Découvrez pourquoi la sauvegarde du socle n'a rien à sauvegarder sur Hoppscotch, et où se trouvent réellement les données de ses utilisateurs |
| Lab 18 — Scripts SQL personnalisés | Exécutez vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données de l'application |
| Lab 19 — Accès et réseau | Placez l'application derrière l'équilibreur de charge Gateway API avec un certificat HTTPS `nip.io` sans configuration (ou votre propre domaine) et contrôlez son IP statique |
| Lab 20 — Identity-Aware Proxy | Exigez une connexion Google en amont de l'application avec IAP |
| Lab 21 — Cloud Armor et CDN | Attachez un WAF Cloud Armor qui bloque les injections SQL/XSS et limite le débit, et observez ce que `enable_cdn` fait et ne fait pas |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activez la journalisation d'audit du projet ; parcourez un périmètre de contrôles de service VPC en mode simulation (dry-run) |
