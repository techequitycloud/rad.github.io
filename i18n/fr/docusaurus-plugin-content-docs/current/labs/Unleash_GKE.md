---
title: "Unleash sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Unleash sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---
<!-- translated-from: docs/labs/Unleash_GKE.md @ 2ea88681 sha256:51eca39bc1db -->

# Unleash sur GKE Autopilot — Guide de lab {#unleash-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Unleash_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

Unleash est une plateforme open-source de gestion de bascules (feature flags) et de toggles pour la diffusion progressive, les tests A/B et les déploiements progressifs, pilotée par une API REST et une interface d'administration. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **Unleash sur GKE Autopilot** sur Google Cloud : déploiement, accès et vérification, création et évaluation d'un feature flag, exploitation quotidienne, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Unleash. Pour la liste complète des services provisionnés et chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Unleash_GKE) — ce lab évite délibérément de dupliquer ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution.
- Créer un feature flag et l'évaluer via l'API Unleash à l'aide d'un jeton.
- Effectuer des opérations de jour 2 : inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et le stockage.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- La **CLI gcloud** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir un code de vérification** (**Get verification code**), d'exécuter les commandes indiquées en tant que propriétaire du projet, puis de cliquer sur **Vérifier** (**Verify**)) et d'attribuer le rôle de **Propriétaire** (**Owner**) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifient ensuite à l'aide du bouton **Update** sur la page du déploiement après avoir coché la case **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- L'**accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Unleash (GKE)** dans la liste **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** (**Conversational Assistant**) si vous détenez des crédits achetés ou êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Configurez uniquement ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Unleash_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot, provisionne une base de données Cloud SQL (PostgreSQL 15) avec ses secrets Secret Manager (le jeton d'API administrateur de bootstrap et le mot de passe de la base de données), build l'image conteneur et exécute un job d'initialisation de base de données à exécution unique qui crée la base de données `unleash` et l'utilisateur. Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL représente la majeure partie du temps).

3. Connectez-vous au cluster et découvrez l'espace de noms à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep unleash | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accès et vérification [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail est en cours d'exécution et trouvez son adresse :

   ```bash
   kubectl get pods,svc -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   export SERVICE_URL="$URL"
   echo "URL: $SERVICE_URL"
   ```

   Un nouveau certificat peut prendre jusqu'une heure. Jusqu'à ce qu'il soit prêt, `https` ne répond pas ; utilisez `kubectl port-forward` vers le Service si vous ne souhaitez pas attendre.

   > Unleash écoute sur le port **4242** à l'intérieur du cluster ; la passerelle (Gateway) le dessert sur le port HTTPS normal.

2. Confirmez que le service est sain. Unleash expose un point de terminaison de santé public qui renvoie 200 uniquement lorsque le serveur est entièrement initialisé et que PostgreSQL est joignable :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"   # expect 200
   ```

3. Ouvrez `$SERVICE_URL` dans un navigateur. Connectez-vous à l'interface d'administration en tant que **`admin`** avec le mot de passe généré par le déploiement : `gcloud secrets versions access latest --secret=<admin_password_secret>` (le nom du secret se trouve dans les sorties du déploiement).

---

## Tâche 3 — Exemple pratique : créer et évaluer un feature flag [Manual] {#task-3--worked-example-create-and-evaluate-a-feature-flag-manual}

Unleash stocke chaque flag dans PostgreSQL et l'évalue via son API. Cette tâche crée un flag et l'évalue avec un jeton d'API — le même flux qu'utilise le SDK d'une application.

1. **Récupérez le jeton d'API administrateur de bootstrap** que le module a injecté dans Secret Manager. Il dispose de droits d'administration complets (`*:*`) :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~admin-token" --format="value(name)" --limit=1)
   ADMIN_TOKEN=$(gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT")
   echo "Admin token: $ADMIN_TOKEN"
   ```

2. **Créez un feature flag** dans le projet `default` via l'API Admin (ou faites-le dans l'interface sous **Projects → default → New feature flag**) :

   ```bash
   curl -s -X POST "$SERVICE_URL/api/admin/projects/default/features" \
     -H "Authorization: $ADMIN_TOKEN" -H "Content-Type: application/json" \
     -d '{"name":"welcome-banner","type":"release"}'
   ```

3. **Activez le flag** dans l'environnement `development` :

   ```bash
   curl -s -X POST \
     "$SERVICE_URL/api/admin/projects/default/features/welcome-banner/environments/development/on" \
     -H "Authorization: $ADMIN_TOKEN"
   ```

4. **Créez un jeton d'API client** associé à l'environnement `development` — il s'agit de l'identifiant qu'un SDK utiliserait (ne livrez jamais le jeton administrateur aux clients) :

   ```bash
   curl -s -X POST "$SERVICE_URL/api/admin/api-tokens" \
     -H "Authorization: $ADMIN_TOKEN" -H "Content-Type: application/json" \
     -d '{"tokenName":"lab-client","type":"client","environment":"development","projects":["default"]}'
   # copy the "secret" field from the response into CLIENT_TOKEN:
   export CLIENT_TOKEN="<secret-from-response>"
   ```

5. **Évaluez le flag via l'API** à l'aide du jeton client — l'API Client renvoie les définitions de flags par rapport auxquelles un SDK évalue son contexte :

   ```bash
   curl -s "$SERVICE_URL/api/client/features" -H "Authorization: $CLIENT_TOKEN" \
     | python3 -c "import sys,json; [print(f['name'], f['enabled']) for f in json.load(sys.stdin)['features']]"
   # expect: welcome-banner True
   ```

   Vous avez maintenant créé un flag et l'avez évalué via le même chemin d'API que celui que vos applications utiliseront.

---

## Tâche 4 — Exploitation et maintien en conditions opérationnelles (Jour 2) [Manual] {#task-4--operate--keep-it-running-day-2-manual}

1. **Inspectez la charge de travail** — déploiement, pods et l'autoscaler horizontal :

   ```bash
   kubectl get deploy,pods,hpa -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Mettez à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module possède la spécification de la charge de travail, la mise à l'échelle est donc une modification de configuration, pas une modification manuelle `kubectl scale` (une modification manuelle serait annulée lors du prochain apply). Unleash est sans état (`session_affinity = None`), n'importe quel pod peut donc traiter n'importe quelle requête — la mise à l'échelle horizontale ne nécessite ni Redis ni affinité de session (sticky sessions).

3. **Mettez à jour la version de l'application** en modifiant le paramètre de version sur la plateforme RAD et en l'appliquant via **Update** ; une nouvelle image est buildée et une mise à jour par roulement (rolling update) remplace les pods. Unleash applique toutes les migrations de schéma au démarrage.

4. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~unleash"
   kubectl get jobs -n "$NS"          # DB-init and any scheduled jobs
   ```

5. **Ouvrez une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. unleashdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^unleash" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 5 — Observation : Journaux et surveillance [Manual] {#task-5--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods, les compteurs de redémarrage et les métriques de requêtes. Le module peut provisionner un **test de disponibilité** (uptime check) sur `/health` (lorsqu'il est activé) ; consultez Monitoring → Uptime checks et Alerting → Policies.

---

## Tâche 6 — Dépannage et débogage [Manual] {#task-6--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous risquez le plus de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions d'Unleash.

- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les logs. La sonde de vivacité cible `/health` ; un échec de connexion à PostgreSQL empêchera le pod de devenir Ready.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données a bien été matérialisé dans l'espace de noms et que le job d'initialisation s'est terminé.
- **Échec du job d'initialisation :** inspectez le job et les logs de son pod :
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<job-name>
  ```
- **Pod en attente (Pending) / pas d'adresse :** vérifiez les événements `kubectl describe pod` pour détecter des problèmes de ressources ou de quotas, et confirmez que la passerelle (Gateway) dispose d'une adresse (`kubectl get gateway -n "$NS"`).
- **Erreurs de téléchargement d'image (Image pull) :** confirmez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la télécharger.

Consultez la section *Configuration Pitfalls* (Pièges de configuration) du Guide de configuration pour connaître les pièges spécifiques à certains paramètres (notamment conserver les chemins de sondes sur `/health` et ne jamais activer IAP lorsque les clients SDK doivent atteindre l'API directement).

---

## Tâche 7 — Suppression [Automated] {#task-7--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé — la charge de travail et l'espace de noms Kubernetes, la base de données Cloud SQL, les secrets Secret Manager et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le cluster GKE, le Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module déploie la charge de travail GKE, Cloud SQL (PostgreSQL 15), les secrets et exécute l'init de la BDD |
| 2 — Accès et vérification | Manual | Connexion au cluster ; le contrôle de santé réussit ; connexion en tant que `admin` avec le mot de passe généré |
| 3 — Exemple pratique | Manual | Création d'un feature flag et évaluation via l'API Unleash avec un jeton |
| 4 — Exploitation | Manual | Inspection de la charge de travail, mise à l'échelle, mise à jour de version, gestion des secrets/stockage, accès BDD |
| 5 — Observation | Manual | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 6 — Dépannage | Manual | Diagnostic des problèmes de pod, de base de données, de job d'init, de planification et de téléchargement d'image |
| 7 — Suppression | Automated | Delete (Corbeille) supprime toutes les ressources du module |
