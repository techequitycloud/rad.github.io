---
title: "Excalidraw sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer Excalidraw sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Excalidraw_GKE.md @ 2ea88681 sha256:b02540a18715 -->

<!-- translated-from: docs/labs/Excalidraw_GKE.md @ commit sha256:hash -->

# Excalidraw sur GKE Autopilot — Guide de lab {#excalidraw-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Excalidraw_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 90 minutes

Excalidraw est un tableau blanc virtuel open source permettant de dessiner des diagrammes au style esquissé, des wireframes et des dessins collaboratifs rapides. La distribution auto-hébergée est une **application monopage statique servie par nginx** — il n'y a pas de backend, de base de données ni de comptes utilisateurs. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Excalidraw on GKE Autopilot** sur Google Cloud : déploiement, accès et vérification, exploitation au quotidien, observabilité, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Excalidraw. Pour obtenir la liste complète des services provisionnés et de chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Excalidraw_GKE) — ce lab omet délibérément ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution.
- Effectuer des opérations de jour 2 : inspecter, mettre à l'échelle et mettre à jour le déploiement.
- Observer la charge de travail à l'aide de Cloud Logging et de Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- La **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- Le rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir le code de vérification**, exécuter les commandes affichées en tant que Propriétaire du projet, puis **Vérifier**) et d'attribuer le rôle de **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifient ensuite à l'aide de **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, qui est accessible à tous les comptes tant que les builds sont compris dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Excalidraw (GKE)** depuis la liste des **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur le **Conversational Assistant** si vous possédez des crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Excalidraw_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît, puis cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme compile une image personnalisée légère (`FROM excalidraw/excalidraw`), la met en miroir dans Artifact Registry et déploie la charge de travail dans le cluster GKE Autopilot sous la forme d'un simple `Deployment` derrière une passerelle (Gateway). Il n'y a **aucune instance Cloud SQL, aucun secret Secret Manager, aucun bucket GCS, aucun NFS et aucun Redis** — Excalidraw est un frontend statique entièrement sans état (stateless), ce qui fait de ce déploiement l'un des plus rapides du catalogue (généralement **10 à 15 minutes**, principalement consacrées au build de l'image et au provisionnement de la passerelle).

3. Connectez-vous au cluster et découvrez l'espace de noms à l'aide de filtres agnostiques quant au nom :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep excalidraw | head -1 | cut -d/ -f2)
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
   ```

   Un nouveau certificat peut prendre jusqu'à une heure. D'ici là, `https` ne répond pas ; utilisez `kubectl port-forward` vers le Service si vous ne souhaitez pas attendre.

2. Confirmez que le service est sain. nginx répond au chemin racine avec `200` dès qu'un pod est Ready — il n'y a pas de base de données ni de backend à attendre :

   ```bash
   curl -sI "$URL/" | head -1     # expect: HTTP/1.1 200 OK
   ```

3. Ouvrez `$URL` dans un navigateur. Le tableau blanc se charge immédiatement — il n'y a pas de connexion, pas de compte administrateur et pas de configuration au premier lancement. Dessinez quelque chose et utilisez **Export** (menu → Export) pour enregistrer un fichier `.excalidraw`, PNG ou SVG ; c'est le seul mécanisme de persistance, les dessins ne vivant sinon que dans le stockage local du navigateur.

4. Notez que la fonctionnalité de collaboration en temps réel "shareable link" (lien partageable) n'est **pas** disponible — elle dépend d'un serveur WebSocket `excalidraw-room` séparé que ce module ne déploie pas. L'édition monoposte fonctionne pleinement dès la sortie de la boîte.

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — déploiement, pods et autoscaler horizontal :

   ```bash
   kubectl get deploy,pods,hpa -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Mettre à l'échelle** en modifiant le paramètre du nombre maximal d'instances et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail, la mise à l'échelle est donc une modification de configuration et non une action manuelle `kubectl scale` (une modification manuelle serait annulée lors du apply suivant). `min_instance_count` est codé en dur à `1` dans `excalidraw.tf` quelle que a été la valeur du paramètre — GKE ne proposant pas de mise à l'échelle à zéro (scale-to-zero), un pod résident maintient toujours le tableau blanc accessible. Chaque pod est identique et sans état, de sorte que la mise à l'échelle horizontale ne nécessite aucune affinité de session ni coordination.

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version sur la plateforme RAD et en l'appliquant via **Update** ; une nouvelle image est construite à partir d'un nouveau tag `excalidraw/excalidraw` et une mise à jour propagée (rolling update) remplace les pods. Notez qu'Excalidraw ne publie pas de versions numérotées de son image. `latest` désigne ici le build testé de `excalidraw/excalidraw:latest`, figé par son condensé (digest), afin qu'un site ne change pas de lui-même. En l'absence d'état côté serveur, les mises à niveau et les retours arrière (rollbacks) sont triviaux et non destructifs.

4. **Confirmer qu'il n'y a rien d'autre à gérer :** contrairement à la plupart des modules, Excalidraw ne possède aucun secret, aucun PVC ni aucune base de données à inspecter :

   ```bash
   kubectl get secrets,pvc -n "$NS"                                            # no app secrets/PVCs
   gcloud secrets list --project="$PROJECT" --filter="name~excalidraw"          # (none)
   gcloud sql instances list --project="$PROJECT" --filter="name~excalidraw"    # (none)
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer, journaux d'accès/d'erreur nginx) :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods, les nombres de redémarrages et les métriques de requêtes. L'application étant un serveur de fichiers statiques, l'utilisation des ressources doit rester constamment faible. Le module peut provisionner un **test de disponibilité** (uptime check, lorsqu'il est activé) ; consultez Monitoring → Uptime checks et Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions d'Excalidraw.

- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les journaux. La sonde de vivacité cible la racine `/`, à laquelle nginx doit répondre en une seconde ou deux — une sonde qui échoue de manière persistante indique presque toujours un problème de conteneur ou d'image, et non une dépendance applicative (il n'y a pas de base de données à attendre).
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **La sonde de démarrage (startup probe) ne réussit jamais / mauvais port :** confirmez que le port d'écoute du pod correspond au port nginx intégré (`80`) — il est figé dans l'image et ne doit pas être modifié via `container_port`.
- **`build_and_push_application_image` échoue sans Dockerfile / chemin d'image non construit :** confirmez que `container_image_source` est défini sur `custom` (valeur par défaut).
- **Le pod exécute un contenu obsolète après un nouveau build :** confirmez que `imagePullPolicy: Always` est défini sur le conteneur (App_GKE le configure automatiquement pour les images personnalisées) et comparez le condensé (digest) de l'image en cours d'exécution à celui qui vient d'être compilé :
  ```bash
  kubectl get pod -n "$NS" -o jsonpath='{.items[0].status.containerStatuses[0].imageID}'
  ```
- **Pod en attente (Pending) / pas d'adresse :** vérifiez les événements `kubectl describe pod` pour détecter des problèmes de ressources ou de quotas, et confirmez que la passerelle (Gateway) dispose d'une adresse (`kubectl get gateway -n "$NS"`) :
  ```bash
  kubectl get svc -n "$NS"
  ```
- **La collaboration en temps réel ne fonctionne pas :** c'est normal — le module ne déploie pas le serveur WebSocket `excalidraw-room` séparé requis par la fonctionnalité "shareable link".

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres (notamment le port fixe, la valeur codée en dur `min_instance_count = 1` et la signification du tag `latest`).

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé — la charge de travail Kubernetes, l'espace de noms, le Service et l'image Artifact Registry. Il n'y a pas de base de données Cloud SQL, de secret Secret Manager, de bucket GCS ni de PVC à nettoyer, puisqu'aucun n'a été créé. Les ressources possédées par **Services_GCP** (le VPC, le cluster GKE, le registre partagé) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module compile et met en miroir l'image statique, déploie un Deployment + Gateway sans état — pas de base de données, de secrets ni de stockage |
| 2 — Accéder et vérifier | Manual | Connexion au cluster ; le test de santé réussit instantanément ; le tableau blanc se charge sans connexion ni configuration |
| 3 — Exploiter | Manual | Inspection de la charge de travail, mise à l'échelle (min=1 codé en dur), mise à jour/fixation de version — pas de secrets/PVC/BDD à gérer |
| 4 — Observer | Manual | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manual | Diagnostic des problèmes de pod, de port, d'image et de passerelle |
| 6 — Supprimer | Automated | La suppression (Trash) retire toutes les ressources du module |
