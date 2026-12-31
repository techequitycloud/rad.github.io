---
title: "LibreChat sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer LibreChat sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/LibreChat_GKE.md @ ce7fdd13 sha256:44cbb02edcf4 -->

# LibreChat sur GKE Autopilot — Guide de lab {#librechat-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/LibreChat_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

LibreChat est une interface de chat IA open-source qui offre une expérience unifiée à travers plus de 20 fournisseurs de LLM, dont OpenAI, Anthropic, Google Gemini et Ollama. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **LibreChat on GKE Autopilot** sur Google Cloud : déploiement, accès et vérification, exploitation au jour le jour, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit LibreChat. Pour obtenir la liste complète des services provisionnés et l'ensemble des paramètres de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/LibreChat_GKE) — ce lab évite délibérément de dupliquer ces détails afin de rester précis au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution.
- Effectuer les opérations de jour 2 : inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et le stockage.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` terminés.
- Le rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifient ensuite à l'aide du bouton **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **LibreChat (GKE)** depuis la liste **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur), configurez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/LibreChat_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot, met en miroir l'image conteneur LibreChat dans Artifact Registry, injecte un service sidecar MongoDB intégré à l'espace de noms (lorsqu'aucun `mongodb_uri` externe n'est fourni), génère des secrets cryptographiques dans Secret Manager et provisionne un bucket GCS pour les transferts. Les premiers déploiements prennent environ **20 à 35 minutes** (le provisionnement des nœuds GKE Autopilot et la mise en miroir des images représentent la majeure partie de ce temps).

3. Connectez-vous au cluster et découvrez l'espace de noms à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep librechat | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail est en cours d'exécution et trouvez son adresse :

   ```bash
   kubectl get pods,svc -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   curl -s -o /dev/null -w "%{http_code}" "$URL/"
   # expect 200
   ```

   Un nouveau certificat peut prendre jusqu'à une heure. D'ici là, `https` ne répond pas ; utilisez `kubectl port-forward` vers le Service si vous ne souhaitez pas attendre.

   Le chemin racine de LibreChat (`/`) renvoie le code HTTP 200 une fois que l'application est entièrement initialisée et connectée à MongoDB. Si vous recevez une réponse autre que 200, les pods sont peut-être encore en cours de démarrage — attendez que tous les pods atteignent l'état `Running 1/1` avant de pousser plus loin le diagnostic.

2. Ouvrez `$URL` dans un navigateur et connectez-vous en tant que `admin@example.com` (ou votre `admin_email`) avec le mot de passe généré. Personne d'autre ne peut s'inscrire ; pour autoriser les inscriptions, définissez `registration = "open"`.

   ```bash
   gcloud secrets versions access latest --project "$PROJECT" \
     --secret="$(gcloud secrets list --project "$PROJECT" --filter="name~librechat.*-admin-password" --format="value(name.basename())" --limit=1)"
   ```

3. Confirmez que les secrets d'application générés automatiquement sont bien en place :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~librechat"
   ```

   Vous devriez voir les secrets pour `creds-key`, `creds-iv`, `jwt-secret`, `jwt-refresh-secret` et `mongo-uri`. Ceux-ci sont injectés au moment de l'exécution via le pilote Secret Store CSI — ils n'apparaissent jamais en clair dans les spécifications des pods.

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — déploiement, pods et (si activé) l'autoscaler horizontal et les volumes persistants :

   ```bash
   kubectl get deploy,pods,hpa,pvc -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres de nombre min/max d'instances et en cliquant sur **Update** sur la page des détails du déploiement — le module possède la spécification de la charge de travail, la mise à l'échelle constitue donc une modification de configuration, et non une modification manuelle via `kubectl scale` (une modification manuelle serait annulée lors du prochain apply). Activez Redis lorsque vous exécutez plus d'un réplica afin de maintenir la cohérence des sessions entre les pods.

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version via **Update** sur la page des détails du déploiement ; une nouvelle image est mise en miroir et une mise à jour propagée (rolling update) remplace les pods.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~librechat"

   # Inspect the GCS uploads bucket
   UPLOADS_BUCKET=$(gcloud storage buckets list --project="$PROJECT" \
     --filter="name~librechat" --format="value(name)" --limit=1)
   gcloud storage ls "gs://${UPLOADS_BUCKET}/"

   kubectl get jobs -n "$NS"          # any custom initialization jobs
   ```

5. **Injecter les clés d'API des fournisseurs d'IA** à l'aide de `secret_environment_variables` (et non de simples `environment_variables`) afin qu'elles ne soient jamais exposées dans les spécifications des pods ou les journaux d'audit. Créez d'abord les secrets dans Secret Manager, puis faites-y référence par leur nom dans la plateforme RAD et appliquez les modifications via **Update**.

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods, les compteurs de redémarrage et les métriques de requêtes. Le module provisionne également un **test de disponibilité** (lorsqu'il est activé) ; consultez Monitoring → Uptime checks et Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour faire face aux modes de défaillance les plus probables. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas selon les versions de LibreChat.

- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux :
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Erreurs de connexion MongoDB :** confirmez que le service sidecar MongoDB intégré à l'espace de noms est en cours d'exécution (ou que le `mongodb_uri` externe est joignable) et que le secret `mongo-uri` dispose d'une version valide matérialisée dans l'espace de noms.
  ```bash
  kubectl get svc -n "$NS" | grep mongo
  gcloud secrets list --project="$PROJECT" --filter="name~librechat AND name~mongo-uri"
  ```
- **Échecs de la sonde de démarrage (startup probe) :** les démarrages à froid de LibreChat peuvent prendre 15 à 30 secondes le temps que la connexion MongoDB s'établisse et que les ressources se chargent. La sonde de démarrage dispose d'un seuil d'échec généreux — confirmez avec `kubectl describe pod` que la sonde comptabilise les échecs mais n'a pas encore dépassé le seuil avant de pousser plus loin le diagnostic.
- **Pod en attente / pas d'adresse :** vérifiez les événements `kubectl describe pod` pour des problèmes de ressources ou de quotas, et confirmez que la passerelle (Gateway) possède une adresse (`kubectl get gateway -n "$NS"`).
- **Erreurs de récupération d'image (image pull) :** confirmez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la récupérer.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Supprimer (Tear down) [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé — la charge de travail Kubernetes et l'espace de noms (y compris le service d'assistance MongoDB intégré à l'espace de noms qui constitue le backend de base de données par défaut), les secrets Secret Manager, le bucket GCS de transferts, le volume NFS et les images Artifact Registry. Si vous aviez à la place contourné `mongodb_uri` pour opter pour la compatibilité MongoDB avec Firestore, cette **base de données Firestore est intentionnellement conservée** (politique ABANDON) pour éviter toute perte de données ; supprimez-la manuellement via la console GCP si elle n'est plus nécessaire — cela ne s'applique pas à un déploiement par défaut, dans la mesure où aucune base de données Firestore n'a été créée. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le registre partagé) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module déploie la charge de travail GKE, le sidecar MongoDB, les secrets et le bucket GCS de transferts |
| 2 — Accéder et vérifier | Manual | Connexion au cluster ; le test de santé réussit ; connexion en tant qu'administrateur |
| 3 — Exploiter | Manual | Inspection de la charge de travail, mise à l'échelle, mise à jour de version, gestion des secrets/stockage |
| 4 — Observer | Manual | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manual | Diagnostic des problèmes de pod, de MongoDB, de sonde de démarrage, de planification et de récupération d'image |
| 6 — Supprimer | Automated | La suppression (Trash) supprime toutes les ressources du module, y compris le sidecar MongoDB par défaut ; la base de données Firestore (en cas d'option activée) est conservée |
