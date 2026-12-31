---
title: "Chibisafe sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer Chibisafe sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Chibisafe_GKE.md @ 2ea88681 sha256:b12297fe3b44 -->

# Chibisafe sur GKE Autopilot — Guide de lab {#chibisafe-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Chibisafe_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 90 minutes

Chibisafe est un outil auto-hébergé de téléchargement de fichiers et d'images doté du glisser-déposer, d'albums et d'une API publique. Ce module déploie la **pile Chibisafe complète** — le backend chibisafe-server, l'interface web Next.js et un proxy inverse Caddy, regroupés dans une seule image personnalisée écoutant sur le port 8000 — sous forme de charge de travail unique sur **GKE Autopilot**. Par défaut, il s'agit d'un StatefulSet adossé à un PersistentVolumeClaim de type bloc de 20 Gio monté sur `/data`, ce qui est plus adapté que GCS Fuse pour une application SQLite à écriture unique. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Chibisafe sur GKE Autopilot** : déploiement, accès et vérification, exploitation au jour le jour, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Chibisafe. Pour consulter la liste complète des services provisionnés et chaque paramètre de configuration (organisés par groupe), reportez-vous au [Guide de configuration](https://docs.radmodules.dev/docs/modules/Chibisafe_GKE) — ce lab ne duplique délibérément pas ces détails afin de rester précis dans le temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à l'interface web de Chibisafe.
- Comprendre pourquoi les sondes de santé ciblent `/api/health` au lieu de `/`, et quelles variables de sonde contrôlent réellement le pod déployé.
- Effectuer des opérations de jour 2 — inspecter le StatefulSet, gérer le secret administrateur optionnel et comprendre les contraintes de stockage et de mise à l'échelle.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir un code de vérification** (**Get verification code**), exécutez les commandes affichées en tant que propriétaire du projet, puis cliquez sur **Vérifier** (**Verify**)) et d'attribuer le rôle **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de jour 2 — se modifient ensuite via **Mettre à jour** (**Update**) sur la page du déploiement après avoir coché **Activer le mode avancé** (**Enable advanced mode**), accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Catalogue de solutions → Modules RAD** (**Solutions → Solution Catalog → RAD modules**), puis ouvrez **Chibisafe (GKE)** depuis la liste **Modules de la plateforme** (**Platform Modules**). Choisissez **Formulaire de configuration** (**Configuration Form**) sous *Comment souhaitez-vous configurer ce déploiement ?* (*How would you like to configure this deployment ?* — le formulaire s'ouvre sur l'**Assistant conversationnel** (**Conversational Assistant**) si vous possédez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Chibisafe_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Déployer le module** (**Deploy Module**), examinez le coût estimé dans la boîte de dialogue de **Confirmation du déploiement** (**Deployment Confirmation**) lorsqu'elle apparaît et cliquez sur **Soumettre** (**Submit**) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirmer** (**Confirm**)). Cela ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme build et pousse l'image personnalisée chibisafe-server (épinglée sur `v6.7.0` sauf si vous définissez une version spécifique), et la déploie dans le cluster GKE Autopilot. Étant donné que `stateful_pvc_enabled = true` par défaut, le type de charge de travail se résout automatiquement en un **StatefulSet** avec un PVC de bloc `standard-rwo` de 20 Gio monté sur `/data`. Un bucket Cloud Storage `storage` est également toujours provisionné, mais il reste **non monté** tant que le PVC par défaut est actif (il ne se monte sur `/data` que si vous désactivez le PVC). Un secret de mot de passe administrateur est également créé dans Secret Manager (`enable_api_key =
   true`, par défaut) et transmis sous forme de Secret Kubernetes natif. `enable_custom_domain
   = true` par défaut, de sorte qu'une passerelle Kubernetes (Gateway) est provisionnée avant même que vous ne définissiez un domaine. Aucune instance Cloud SQL n'est créée — `database_type` est figé sur `NONE`. Les premiers déploiements prennent généralement **10 à 20 minutes** (le build de l'image personnalisée domine ; il n'y a pas d'instance Cloud SQL à provisionner).

3. Connectez-vous au cluster et découvrez l'espace de noms à l'aide de filtres agnostiques quant aux noms :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep chibisafe | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail est en cours d'exécution. Notez qu'il s'agit d'un **StatefulSet**, et non d'un Deployment :

   ```bash
   kubectl get pods,svc,statefulset,pvc -n "$NS"
   ```

2. **Chemin de la sonde de santé — figé, mais comprenez la structure.** Les variables `startup_probe`/`liveness_probe` de `Chibisafe_GKE` (Groupe 10) ont pour valeur par défaut **`/api/health`**, ce qui correspond à la variante CloudRun : la requête traverse le proxy Caddy intégré pour atteindre le backend et renvoie un littéral 200 `{"status":"yes"}`, tandis que `/` est servi par l'interface web et ne sollicite pas le backend. Un déploiement frais sur une version de module actuelle doit atteindre `Ready` sans aucune modification. Deux points à retenir :
   - C'était *un bug latent* — une version antérieure de `Chibisafe_GKE` laissait `startup_probe`/`liveness_probe` sur la valeur par défaut héritée `/` et, lorsque l'image expédiait le backend seul (aucune route sur `/`), les pods restaient dans une boucle perpétuelle de non-disponibilité (not-Ready) / plantage-redémarrage. Le problème a depuis été corrigé au niveau de la valeur par défaut de la variable ; vous ne devriez pas avoir besoin de contournement.
   - `health_check_config`/`startup_probe_config` (également dans le Groupe 10) ont toujours pour valeur par défaut `/` et l'auront toujours — elles sont déclarées uniquement pour la mise en miroir du socle et ne sont **jamais transmises** à `App_GKE`. Les surcharger n'a **aucun effet** sur la sonde déployée ; les variables qui comptent réellement sont `startup_probe`/`liveness_probe`.

   Si vous observez toujours le symptôme ci-dessous lors d'un déploiement frais, traitez-le comme une véritable régression plutôt que comme le problème connu historique — vérifiez les valeurs réelles de `startup_probe`/`liveness_probe` du pod avec `kubectl describe` :

   ```bash
   kubectl describe pod -n "$NS" <pod-name>
   # Events will show: Readiness probe failed / Liveness probe failed:
   # HTTP probe failed with statuscode: <non-200>
   # -> compare against the pod spec's actual probe path:
   kubectl get pod -n "$NS" <pod-name> -o jsonpath='{.spec.containers[0].livenessProbe.httpGet.path}'
   ```

3. Une fois que le pod est `Ready`, trouvez l'adresse du site. Par défaut (`enable_custom_domain = true`), une Gateway le publie ; sans votre propre `application_domains`, l'adresse est `https://<ip-with-dashes>.nip.io` :

   ```bash
   kubectl get svc,gateway,httproute -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   Un nouveau certificat peut prendre jusqu'à une heure. Jusque-là, `https` ne répond pas ; utilisez `kubectl port-forward` vers le Service si vous ne souhaitez pas attendre.

4. Vérifiez l'endpoint de santé (le port 8000 correspond à Caddy, qui fait proxy pour `/api/*` vers le backend) et l'interface web, depuis l'intérieur du cluster ou une fois accessible de l'extérieur :

   ```bash
   kubectl exec -n "$NS" <pod-name> -- wget -qO- http://localhost:8000/api/health
   # or, once externally reachable:
   curl -s "$URL/api/health"   # expect HTTP 200, {"status":"yes"}
   curl -s -o /dev/null -w '%{http_code}\n' "$URL/"   # expect 200 — the Chibisafe web UI
   ```

5. Ouvrez l'adresse de la charge de travail dans un navigateur — l'interface web de Chibisafe se charge (tableau de bord, connexion, téléchargements, albums). L'API REST se trouve sous `/api` (la sortie `api_url` du module) et les fichiers téléchargés sont servis par leur nom. Le compte propriétaire est `admin`. Son mot de passe est généré (`enable_api_key = true`, par défaut). Les **Sorties** (**Outputs**) du déploiement affichent `chibisafe_api_key_secret_id`, le nom du secret Secret Manager qui le contient :

   ```bash
   gcloud secrets versions access latest --secret=<chibisafe_api_key_secret_id> --project="$PROJECT"
   ```

   Connectez-vous en tant que `admin` avec ce mot de passe. Vous pourrez ensuite le modifier dans le tableau de bord.

---

## Tâche 3 — Exploiter et maintenir en fonctionnement (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — StatefulSet, pods et PVC :

   ```bash
   kubectl get statefulset,pods,pvc -n "$NS"
   kubectl describe statefulset -n "$NS"
   ```

2. **Ne pas dépasser un réplica.** `min_instance_count = max_instance_count
   = 1` par défaut et il s'agit d'une exigence absolue : Chibisafe est une application SQLite à écriture unique, et même si chaque réplica du StatefulSet obtient son propre PVC, la mise à l'échelle risque de provoquer des écritures divisées et un état incohérent.

3. **Mettre à jour la version de l'application** en modifiant le paramètre `application_version` dans la plateforme RAD et en l'appliquant via **Mettre à jour** (**Update**) ; l'image est reconstruite avec l'argument de build `CHIBISAFE_VERSION` épinglé et le pod du StatefulSet est remplacé.

4. **Gérer le secret administrateur optionnel et inspecter l'état stocké** — SQLite, les téléchargements et les logs résident directement sur le PVC du pod (il n'y a pas de client de base de données auquel se connecter) :

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~chibisafe"
   kubectl exec -n "$NS" <pod-name> -- ls -la /data/database /data/uploads /data/logs
   kubectl exec -n "$NS" <pod-name> -- df -h /data
   ```

5. **Remarquer le bucket de stockage non monté.** Un bucket Cloud Storage `storage` est toujours provisionné aux côtés du PVC, mais il reste non monté tant que `stateful_pvc_enabled = true` (par défaut) — c'est le comportement attendu et non une erreur :

   ```bash
   gcloud storage buckets list --project="$PROJECT" --filter="name~chibisafe"
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) (notez la nomenclature du StatefulSet, différente d'un Deployment) :

   ```bash
   kubectl logs -n "$NS" statefulset/"$(kubectl get statefulset -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods, les nombres de redémarrages (surveillez si le problème de sonde de santé décrit ci-dessus se manifeste par des redémarrages répétés) et l'utilisation du disque du PVC. Gardez un œil sur le quota régional `SSD_TOTAL_GB` si vous exécutez d'autres modules avec état aux côtés de Chibisafe — `standard-rwo` utilise des SSD par défaut. Un test de disponibilité (uptime check) est disponible mais **désactivé par défaut** (`uptime_check_config.enabled = false`).

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Chibisafe.

- **Pod bloqué en état non-Ready / boucle de plantage-redémarrage :** `startup_probe`/`liveness_probe` ont pour valeur par défaut `/api/health` (voir la Tâche 2), ce qui ne devrait donc pas se produire lors d'un déploiement frais. Si `kubectl describe pod` indique des échecs de sonde sur le chemin `/`, quelque chose a écrasé `startup_probe`/`liveness_probe` — rétablissez-les à `/api/health`, ce qui sollicite le proxy et le backend. Vérifiez les surcharges de `environment_variables`/sonde dans votre configuration de déploiement ; ne prenez **pas** la peine de surcharger `health_check_config`/`startup_probe_config`, elles sont inertes et n'atteignent jamais la spécification du pod.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows probe failures
  kubectl logs -n "$NS" <pod> --previous       # confirm the process actually started
  kubectl get pod -n "$NS" <pod> -o jsonpath='{.spec.containers[0].livenessProbe.httpGet.path}'
  ```
- **PVC bloqué `Pending` / `Quota 'SSD_TOTAL_GB' exceeded` :** la StorageClass par défaut `standard-rwo` utilise des SSD et consomme un quota régional strict. Remplacez `stateful_pvc_storage_class = "rad-hdd-rwo"` par HDD — le modèle d'écriture SQLite/média de Chibisafe n'a pas besoin des IOPS des SSD. La récupération du quota nécessite la suppression du PVC ou de l'espace de noms ; la mise à l'échelle à zéro ne le libère pas.
- **La Gateway / le certificat géré ne se fixe jamais :** confirmez que `application_domains` est renseigné — `enable_custom_domain = true` est activé par défaut, mais la Gateway n'a aucun nom d'hôte auquel lier un certificat tant que vous n'en définissez pas un.
- **Les données semblent être réinitialisées après un redéploiement :** confirmez que `stateful_pvc_enabled` est toujours `true` et que `stateful_pvc_mount_path` est toujours `/data` — les liens symboliques de relocalisation du point d'entrée sont codés en dur vers ce chemin.
- **Erreurs de tirage d'image (image pull errors) :** confirmez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la tirer.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du Guide de configuration pour connaître les subtilités spécifiques aux paramètres (y compris la structure des variables de sonde de santé ci-dessus, le compromis de quota SSD et les variables inertes `enable_redis` / `container_port`).

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Déploiements** (**Deployments**), ouvrez le déploiement et cliquez sur l'icône de **Corbeille** (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purger** (**Purge**) (depuis la même boîte de dialogue **Supprimer** (**Delete**)) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé — la charge de travail StatefulSet et son espace de noms, son PVC, le bucket Cloud Storage et le secret de mot de passe administrateur. Il n'y a pas de base de données Cloud SQL à supprimer — aucune n'a jamais été créée. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, Artifact Registry) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module build l'image personnalisée et déploie un StatefulSet avec un PVC de bloc de 20 Gio sur `/data`, un bucket GCS non monté et un secret de mot de passe administrateur — pas de Cloud SQL |
| 2 — Accéder et vérifier | Manual | Connexion au cluster ; confirmation que les sondes `/api/health` permettent au pod d'atteindre l'état Ready ; l'interface web de Chibisafe se charge sur `/` ; connexion en tant que `admin` avec le mot de passe généré |
| 3 — Exploiter | Manual | Inspection du StatefulSet/PVC, mise à jour de la version, gestion du secret admin, inspection de SQLite/téléchargements/journaux sur le PVC ; ne jamais dépasser 1 réplica |
| 4 — Observer | Manual | Interrogation de Cloud Logging ; examen des métriques des pods/PVC et du test de disponibilité optionnel |
| 5 — Dépanner | Manual | Diagnostic des régressions de chemin de sonde, du quota PVC/SSD, de la Gateway/du certificat et des problèmes de tirage d'image |
| 6 — Supprimer | Automated | La suppression (Corbeille) supprime le StatefulSet, le PVC, le bucket et le secret optionnel |
