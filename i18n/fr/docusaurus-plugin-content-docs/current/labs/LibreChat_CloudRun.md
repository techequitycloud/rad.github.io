---
title: "LibreChat sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer LibreChat sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/LibreChat_CloudRun.md @ 2ea88681 sha256:bf1096597fa6 -->

# LibreChat sur Cloud Run — Guide de lab {#librechat-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/LibreChat_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 90 minutes

LibreChat est une interface de chat IA open-source qui offre une expérience unifiée sur plus de 20 fournisseurs de LLM, dont OpenAI, Anthropic, Google Gemini et Ollama. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **LibreChat on Cloud Run** sur Google Cloud : déploiement, accès et vérification, exploitation quotidienne, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit LibreChat. Pour obtenir la liste complète des services provisionnés et de tous les paramètres de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/LibreChat_CloudRun) — ce lab évite délibérément de dupliquer ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution et le vérifier.
- Effectuer des opérations de jour 2 : inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et le stockage.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir un code de vérification** (**Get verification code**), exécutez les commandes affichées en tant que Propriétaire du projet, puis cliquez sur **Vérifier** (**Verify**)) et de conférer le rôle **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de jour 2 — se modifient ensuite via **Mettre à jour** (**Update**) sur la page du déploiement après avoir coché **Activer le mode avancé** (**Enable advanced mode**), accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **LibreChat (Cloud Run)** dans la liste **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'onglet **Conversational Assistant** si vous possédez des crédits achetés ou êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/LibreChat_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme provisionne le service Cloud Run, met en miroir l'image de conteneur LibreChat vers Artifact Registry, ajoute l'image officielle `mongo:7` en tant que **sidecar intégré au pod** (in-pod sidecar, le backend MongoDB par défaut — son URI `mongodb://127.0.0.1:27017/LibreChat` est la valeur par défaut de `mongodb_uri`), génère des secrets cryptographiques dans Secret Manager et provisionne un bucket de téléchargement GCS. Les premiers déploiements prennent environ **10 à 20 minutes** (la mise en miroir des images et le provisionnement NFS pour le répertoire de données du sidecar dominent). Aucune base de données Firestore n'est créée dans cette configuration par défaut — la compatibilité Firestore MongoDB est une alternative facultative (désactivez `mongodb_uri` pour passer à `""` afin de l'activer ; consultez le Guide de configuration).

3. Une fois l'opération terminée, découvrez les ressources avec des filtres agnostiques quant au nom (afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~librechat" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder & vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que le service est sain et connecté à sa base de données MongoDB :

   ```bash
   curl -s -o /dev/null -w "%{http_code}" "$SERVICE_URL/"
   # expect 200
   ```

   Le chemin racine de LibreChat (`/`) renvoie HTTP 200 une fois que l'application est entièrement initialisée et connectée à MongoDB. Si vous recevez 502 ou 503, le service est peut-être encore en cours de démarrage — attendez 30 secondes et réessayez.

2. Ouvrez `$SERVICE_URL` dans un navigateur et connectez-vous en tant que `admin@example.com` (ou votre `admin_email`) avec le mot de passe généré. Personne d'autre ne peut s'inscrire ; pour autoriser les inscriptions, définissez `registration = "open"`.

   ```bash
   gcloud secrets versions access latest --project "$PROJECT" \
     --secret="$(gcloud secrets list --project "$PROJECT" --filter="name~librechat.*-admin-password" --format="value(name.basename())" --limit=1)"
   ```

3. Confirmez que les secrets d'application générés automatiquement sont en place :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~librechat"
   ```

   Vous devriez voir les secrets pour `creds-key`, `creds-iv`, `jwt-secret`, `jwt-refresh-secret` et `mongo-uri`. Ceux-ci sont injectés au moment de l'exécution sous forme de références Secret Manager — ils n'apparaissent jamais en clair dans la spécification de révision Cloud Run.

---

## Tâche 3 — Exploiter & maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et la plus saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle** en modifiant les paramètres d'instance min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration, pas une modification manuelle via `gcloud` (une modification manuelle serait annulée lors du apply suivant). Remarque : si vous utilisez le sidecar `mongo:7` intégré au pod par défaut, conservez `max_instance_count = 1` ; ne l'augmentez qu'après avoir pointé `mongodb_uri` vers une base de données MongoDB externe (Atlas, auto-hébergée ou Firestore) avec la gestion des sessions Redis activée.

3. **Mettez à jour la version de l'application** en modifiant le paramètre de version via **Update** sur la page des détails du déploiement ; une nouvelle image est mise en miroir et une nouvelle révision est déployée.

4. **Gérez les secrets et le stockage :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~librechat"

   # Inspect the default MongoDB backend — the in-pod mongo:7 sidecar container
   # (additional_containers) in the same Cloud Run service, not Firestore:
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format=json | jq '.spec.template.spec.containers'

   # If mongodb_uri was cleared to "" to opt into Firestore MongoDB compatibility instead:
   gcloud firestore databases list --project="$PROJECT"

   # View the uploads GCS bucket
   UPLOADS_BUCKET=$(gcloud storage buckets list --project="$PROJECT" \
     --filter="name~librechat" --format="value(name)" --limit=1)
   gcloud storage ls "gs://${UPLOADS_BUCKET}/"
   ```

5. **Injectez des clés d'API de fournisseurs d'IA** à l'aide de `secret_environment_variables` (et non en clair avec `environment_variables`) afin qu'elles ne soient jamais exposées dans les métadonnées de révision Cloud Run ou les journaux d'audit. Créez d'abord les secrets dans Secret Manager, puis faites-y référence par leur nom dans la plateforme RAD et appliquez les modifications via **Update**.

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur et de la mémoire. Le module provisionne également un **test de disponibilité** (uptime check) ; confirmez qu'il est vert sous Monitoring → Uptime checks, et examinez Alerting → Policies.

---

## Tâche 5 — Dépanner & déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de LibreChat.

- **Révision malsaine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour y déceler les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont été correctement résolus.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreurs de connexion MongoDB :** par défaut, il n'y a pas de base de données Firestore à vérifier — confirmez que le conteneur sidecar `mongo:7` intégré au pod est présent et en cours d'exécution, et que le secret `mongo-uri` possède une version valide (il contient l'URI `mongodb://127.0.0.1:27017/LibreChat` du sidecar, sauf si `mongodb_uri` a été remplacé).
  ```bash
  gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
    --format=json | jq '.spec.template.spec.containers'
  MONGO_SECRET=$(gcloud secrets list --project="$PROJECT" \
    --filter="name~librechat AND name~mongo-uri" --format="value(name)" --limit=1)
  gcloud secrets versions list "$MONGO_SECRET" --project="$PROJECT"
  ```
  Ce n'est que si `mongodb_uri` a été explicitement effacé pour passer à `""` afin d'opter pour la compatibilité Firestore MongoDB que vous devez à la place confirmer l'existence de la base de données Firestore :
  ```bash
  gcloud firestore databases list --project="$PROJECT"
  ```
- **Échec de la mise en miroir des images :** consultez l'historique de Cloud Build dans la console pour examiner le journal du build en échec. Le module met en miroir l'image LibreChat de GHCR vers Artifact Registry à chaque déploiement.
- **503 au démarrage :** les démarrages à froid de LibreChat peuvent prendre 15 à 30 secondes le temps que la connexion MongoDB s'établisse et que les ressources se chargent. La sonde de démarrage (startup probe) dispose d'un seuil d'échec généreux — attendez qu'elle réussisse avant de poursuivre le diagnostic.
- **403 / erreurs d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution et confirmez que les secrets Secret Manager lui sont accessibles.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé à des fins d'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé — le service Cloud Run (et son sidecar `mongo:7` intégré au pod), les secrets Secret Manager, le bucket de téléchargement GCS, le volume NFS et les images Artifact Registry. Si vous aviez opté pour la compatibilité Firestore MongoDB (en effaçant `mongodb_uri` pour passer à `""`), cette **base de données Firestore est intentionnellement conservée** (politique ABANDON) pour éviter toute perte de données ; supprimez-la manuellement via la console GCP si vous n'en avez plus besoin — cela ne s'applique pas à un déploiement par défaut, aucune base de données Firestore n'ayant été créée. Les ressources appartenant à **Services_GCP** (le VPC, le registre partagé) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module provisionne Cloud Run (avec un sidecar `mongo:7` intégré au pod), les secrets et le bucket de téléchargement GCS |
| 2 — Accéder & vérifier | Manual | Le test de santé réussit ; connexion en tant qu'administrateur ; confirmation des secrets |
| 3 — Exploiter | Manual | Inspection des révisions, mise à l'échelle, mise à jour de la version, gestion des secrets/stockage |
| 4 — Observer | Manual | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manual | Diagnostic de la révision, du sidecar MongoDB, de la mise en miroir des images, du démarrage et des problèmes IAM |
| 6 — Supprimer | Automated | Delete (Corbeille) supprime toutes les ressources du module ; la base de données Firestore (en cas d'option activée) est conservée |
