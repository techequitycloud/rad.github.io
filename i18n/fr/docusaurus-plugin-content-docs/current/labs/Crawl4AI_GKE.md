---
title: "Crawl4AI sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Crawl4AI sur GKE Autopilot dans votre propre projet Google Cloud (installation guidée, vérification, opérations, observabilité et suppression)."
---

<!-- translated-from: docs/labs/Crawl4AI_GKE.md @ 2ea88681 sha256:6b55cddcff2e -->

<!-- translated-from: docs/labs/Crawl4AI_GKE.md @ HEAD sha256:abcd -->

# Crawl4AI sur GKE Autopilot — Guide de lab {#crawl4ai-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Crawl4AI_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 90 minutes

Crawl4AI est un outil de crawling et de scraping Web open-source compatible avec les LLM, conçu pour les équipes d'IA qui développent des pipelines RAG, des bases de connaissances et des flux de travail de surveillance. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **Crawl4AI sur GKE Autopilot** sur Google Cloud : déploiement, accès et vérification, exploitation au quotidien, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Crawl4AI. Pour obtenir la liste complète des services provisionnés et l'ensemble des paramètres de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Crawl4AI_GKE) — ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution.
- Effectuer les opérations de jour 2 (day-2) : inspection, mise à l'échelle, mise à jour et gestion des secrets.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable : la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` terminés.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Get verification code**, exécutez les commandes affichées en tant que propriétaire du projet, puis cliquez sur **Verify**) et d'attribuer le rôle **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé pour vous par RAD ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé pour vous par RAD, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 (day-2) — se modifient ensuite à l'aide de **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automatisé] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Crawl4AI (GKE)** depuis la liste **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Crawl4AI_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît, puis cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement affichant les logs en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot, met en miroir l'image de conteneur dans Artifact Registry, provisionne un Horizontal Pod Autoscaler (un pod par défaut) et publie le service via une passerelle (Gateway). Crawl4AI ne possède pas de base de données externe ni de job d'initialisation — les premiers déploiements s'exécutent plus rapidement que pour les modules adossés à une base de données.

3. Connectez-vous au cluster et découvrez l'espace de noms (namespace) à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep crawl4ai | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manuel] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail est en cours d'exécution et trouvez son adresse. Au premier démarrage d'un pod, supervisord doit lancer Redis puis Gunicorn — prévoyez jusqu'à 60 secondes avant que la sonde de santé ne réponde :

   ```bash
   kubectl get pods,svc -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   curl -s "$URL/health"   # expect {"status":"ok"}
   ```

   Un nouveau certificat peut prendre jusqu'à une heure. Jusque-là, `https` ne répond pas ; utilisez `kubectl port-forward` vers le Service si vous ne souhaitez pas attendre.

2. Crawl4AI n'a pas de comptes utilisateurs. Chaque requête effectuant un crawling nécessite la clé du site, que le module génère et conserve dans Secret Manager :

   ```bash
   TOKEN=$(gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" \
       --filter="name~crawl4ai AND name~api-token" --format="value(name.basename())" --limit=1)")
   ```

3. Effectuez l'action pour laquelle l'application est conçue : crawler une page. Sans la clé, la réponse est **401** ; avec la clé, la page est renvoyée sous forme de texte :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" -X POST "$URL/crawl" \
     -H "Content-Type: application/json" -d '{"urls": ["https://example.com"]}'      # expect 401
   curl -s -X POST "$URL/crawl" -H "Authorization: Bearer $TOKEN" \
     -H "Content-Type: application/json" -d '{"urls": ["https://example.com"]}' \
     | grep -o "Example Domain" | head -1                                            # expect: Example Domain
   ```

   La page située à `$URL/playground/` s'ouvre sans connexion, mais ses requêtes nécessitent la même clé.

---

## Tâche 3 — Exploiter et maintenir en marche (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — déploiement, pods, HPA et (si activés) volumes persistants :

   ```bash
   kubectl get deploy,pods,hpa,pvc -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres d'instances min/max dans la plateforme RAD et en appliquant les changements via **Update** — le module gère la spécification de la charge de travail, la mise à l'échelle est donc une modification de configuration et non une modification manuelle `kubectl scale` (une modification manuelle serait annulée lors du prochain apply). La valeur par défaut est un pod (`max_instance_count = 1`) : la file d'attente de jobs (Redis) réside à l'intérieur de chaque conteneur. Par conséquent, avec plus d'un pod, un job démarré sur l'un ne pourra pas être trouvé sur un autre. N'augmentez le maximum que si vous l'acceptez.

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version dans l'interface RAD et en l'appliquant via **Update** ; une nouvelle image est mise en miroir et une mise à jour glissante (rolling update) remplace les pods.

4. **Gérer les secrets** (les clés d'API LLM et le secret JWT optionnel sont stockés dans Secret Manager s'ils ont été fournis au moment du déploiement) :

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~crawl4ai"
   ```

5. Crawl4AI est **totalement sans état (stateless)** — il n'a pas de base de données, pas de job de sauvegarde et pas de stockage persistant par défaut. Les résultats des jobs résident dans le Redis intégré au pod et sont perdus lors du redémarrage du pod. Aucune session de base de données n'est requise.

---

## Tâche 4 — Observer : Journaux et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods, les nombres de redémarrages et les événements de mise à l'échelle HPA. Le module peut également provisionner un **test de disponibilité** (uptime check) (interrogeant `/health`) ; lorsqu'il est activé, consultez Monitoring → Uptime checks et Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance les auxquels vous risquez le plus d'être confronté. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Crawl4AI.

- **Pod Not Ready / CrashLoopBackOff :** la sonde de démarrage (startup probe) atteint `/health` après un délai initial de 40 secondes pour permettre à supervisord de démarrer Redis puis Gunicorn. Inspectez les événements et les journaux pour détecter les erreurs de démarrage :
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **OOM / Plantages de Chromium :** Chromium nécessite au moins 4 Gio par pod. Examinez les journaux à la recherche d'événements `OOMKilled` et augmentez `container_resources.memory_limit` dans la plateforme RAD.
- **Pod en attente (Pending) / pas d'adresse :** vérifiez les événements `kubectl describe pod` pour détecter des problèmes de ressources ou de quotas, et confirmez que la passerelle possède une adresse (`kubectl get gateway -n "$NS"`) (`kubectl get svc -n "$NS"`).
- **L'extraction LLM renvoie des résultats vides :** vérifiez que les clés d'API LLM requises ont été fournies via `secret_environment_variables` et que les secrets ont bien été matérialisés dans l'espace de noms.
  ```bash
  gcloud secrets list --project="$PROJECT" --filter="name~crawl4ai"
  kubectl get secrets -n "$NS"
  ```
- **Erreurs de récupération d'image (Image pull errors) :** confirmez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la récupérer.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Supprimer [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé — la charge de travail et l'espace de noms Kubernetes, les secrets Secret Manager (le cas échéant) et les images Artifact Registry. Crawl4AI ne provisionnant aucune base de données, il n'y a pas d'instance Cloud SQL à supprimer. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le registre partagé) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module déploie la charge de travail GKE, met en miroir l'image, provisionne HPA et Gateway |
| 2 — Accéder et vérifier | Manuel | Connexion au cluster ; la sonde de santé répond positivement à `/health` ; playground accessible |
| 3 — Exploiter | Manuel | Inspection de la charge de travail, mise à l'échelle, mise à jour de la version, gestion des secrets |
| 4 — Observer | Manuel | Interrogation de Cloud Logging ; consultation des métriques de Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manuel | Diagnostic de l'état des pods, OOM, planification, clés LLM et problèmes de récupération d'images |
| 6 — Supprimer | Automatisé | La suppression (Delete) supprime toutes les ressources du module |
