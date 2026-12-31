---
title: "Appsmith sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer Appsmith sur GKE Autopilot dans votre propre projet Google Cloud — installation guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Appsmith_GKE.md @ ce7fdd13 sha256:1da1e1444dd7 -->

# Appsmith sur GKE Autopilot — Guide de lab {#appsmith-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Appsmith_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 90 minutes

Appsmith est une plateforme low-code open-source permettant de créer des outils internes, des panneaux d'administration et des tableaux de bord — une alternative auto-hébergée à Retool. L'édition communautaire (Community Edition) est fournie sous la forme d'un conteneur unique et lourd ("fat" container) qui intègre une base de données MongoDB, Redis, le backend Java et le client React derrière Caddy, tout en persistant l'ensemble de l'état de l'application sur un seul PersistentVolumeClaim. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Appsmith sur GKE Autopilot** sur Google Cloud : déploiement, accès et vérification, exploitation quotidienne, observation, diagnostic des problèmes courants et suppression.

Ce lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Appsmith. Pour obtenir la liste complète des services provisionnés et l'ensemble des paramètres de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Appsmith_GKE) — ce lab évite délibérément de dupliquer ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution.
- Effectuer des opérations de jour 2 — inspecter le pod StatefulSet et ses données persistantes, mettre à jour la version et gérer les secrets.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de dimensionnement et de version dans les tâches de jour 2 — se modifient ensuite à l'aide de **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, qui est accessible à tous les comptes tant que les builds sont compris dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises d'à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Appsmith (GKE)** depuis la liste **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Appsmith_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement affichant les logs en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot sous forme de **StatefulSet** (sélectionné automatiquement car `stateful_pvc_enabled = true`), provisionne un PersistentVolumeClaim de 20Gi monté sur `/appsmith-stacks`, génère les secrets Secret Manager (`APPSMITH_ENCRYPTION_PASSWORD`, `APPSMITH_ENCRYPTION_SALT`, `APPSMITH_SUPERVISOR_PASSWORD` et le mot de passe de l'administrateur), et build une image légère par-dessus `appsmith/appsmith-ce` avec Cloud Build. Il n'y a **aucune instance Cloud SQL et aucun job d'initialisation de base de données** — Appsmith CE exécute son propre MongoDB et son propre Redis intégrés et s'auto-initialise au premier démarrage. Prévoyez **10 à 20 minutes** pour le premier déploiement ; le conteneur lourd est lui-même lent à démarrer (MongoDB intégré + Redis + backend Java démarrent tous à l'intérieur d'un seul pod).

3. Connectez-vous au cluster et découvrez l'espace de noms à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep appsmith | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail s'exécute et trouvez son adresse. Comme Appsmith est un **StatefulSet** à réplica unique, attendez-vous à trouver exactement un pod (doté d'un nom stable suffixé par un ordinal) :

   ```bash
   kubectl get statefulset,pods,svc -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   Un nouveau certificat peut prendre jusqu'une heure. Jusqu'à ce qu'il soit prêt, `https` ne répond pas ; utilisez `kubectl port-forward` vers le Service si vous ne souhaitez pas attendre.

2. Confirmez que le service est sain. Appsmith expose un point de terminaison de santé qui répond une fois que le MongoDB intégré, Redis et le backend Java ont tous démarré — cela peut prendre plusieurs minutes lors du premier démarrage, c'est pourquoi la sonde de démarrage (startup probe) autorise une fenêtre d'environ 10 minutes :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/v1/health"   # expect 200
   ```

3. Connectez-vous en tant qu'administrateur. Le module a créé le compte avant que le site ne soit ouvert, de sorte que personne d'autre ne peut le revendiquer. Lisez le mot de passe (le nom du secret correspond également à la sortie de déploiement `admin_password_secret`) :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~appsmith AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Ouvrez `$URL` dans un navigateur, connectez-vous avec l'e-mail indiqué dans `admin_email` (par défaut `admin@example.com`) et ce mot de passe, puis modifiez le mot de passe dans votre profil.

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — StatefulSet, pod et PVC :

   ```bash
   kubectl get statefulset,pods,pvc -n "$NS"
   kubectl describe statefulset -n "$NS"
   ```

2. **Ne pas mettre à l'échelle au-delà d'un réplica.** `min_instance_count` et `max_instance_count` ont tous deux pour valeur par défaut `1` et doivent impérativement rester à cette valeur — le MongoDB intégré n'est pas en cluster, et chaque pod StatefulSet supplémentaire provisionnerait son propre PVC **vide** et exécuterait une base de données divergente et non synchronisée sans état partagé. `max_instance_count > 1` n'est pas bloqué au moment du plan (plan-time), l'augmenter constitue donc un piège majeur ("footgun") et non un chemin de mise à l'échelle horizontal pris en charge.

3. **Mettre à jour la version de l'application** en modifiant `application_version` sur la plateforme RAD et en l'appliquant via **Update**. Cloud Build re-build l'image légère sur le nouveau tag `appsmith/appsmith-ce`, et une mise à jour par roulement (rolling update) remplace le pod unique.

4. **Gérer les secrets :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~appsmith"
   ```

   Ne faites jamais pivoter `APPSMITH_ENCRYPTION_PASSWORD` ou `APPSMITH_ENCRYPTION_SALT` indépendamment d'une réinitialisation complète des données — ils chiffrent les identifiants de source de données et les clés SSH Git au repos, et toute modification de l'un ou l'autre rendrait les secrets précédemment enregistrés définitivement illisibles.

5. **Inspecter les données persistantes** sur le PVC — les fichiers de données du MongoDB intégré, le dump Redis, les ressources téléchargées ou de plugins, et la configuration des applications connectées à Git résident tous sous `/appsmith-stacks` :

   ```bash
   POD=$(kubectl get pods -n "$NS" -o jsonpath='{.items[0].metadata.name}')
   kubectl exec -n "$NS" "$POD" -- du -sh /appsmith-stacks
   kubectl exec -n "$NS" "$POD" -- env | grep APPSMITH
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" statefulset/"$(kubectl get statefulset -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=100
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation CPU et mémoire des pods (le conteneur lourd nécessite au moins 2 vCPU / 2Go), les nombres de redémarrages et les métriques de requêtes. Le module peut provisionner un **test de disponibilité** (uptime check, lorsqu'il est activé) ; consultez Monitoring → Uptime checks et Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas selon les versions d'Appsmith.

- **Pod bloqué dans l'état `Pending` / non Ready pendant le démarrage :** c'est le comportement attendu pendant plusieurs minutes lors d'un démarrage à froid — le conteneur lourd démarre séquentiellement le MongoDB intégré, Redis et le backend Java. La sonde de démarrage (startup probe) autorise une fenêtre d'environ 10 minutes (`initial_delay_seconds = 120`, `failure_threshold = 40`) avant d'abandonner ; ne concluez pas à un plantage (crash) tant que cette fenêtre ne s'est pas écoulée.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from a crashed container, if any
  ```
- **`/api/v1/health` reste à `503` :** le site ne s'ouvre que lorsqu'il dispose d'un administrateur. Recherchez les lignes `[admin-first]` dans le journal du pod.
- **CrashLoopBackOff après la fenêtre de démarrage :** vérifiez si le PVC est corrompu ou sous-dimensionné (`stateful_pvc_size`), ou si un secret `APPSMITH_ENCRYPTION_*` ne correspond plus aux données chiffrées précédemment persistées.
- **Problèmes de PVC / de stockage :** confirmez que le PVC est `Bound` et non bloqué à l'état `Pending` (généralement dû à une insuffisance de quota SSD régional sur la StorageClass par défaut `standard-rwo` — remplacez `stateful_pvc_storage_class` par `rad-hdd-rwo` (HDD) le cas échéant) :
  ```bash
  kubectl get pvc -n "$NS"
  kubectl describe pvc -n "$NS"
  ```
- **Mise à l'échelle multi-réplica accidentelle :** si `max_instance_count` a été augmenté au-delà de `1`, réduisez-le immédiatement et inspectez quel PVC de pod détient les données que vous souhaitez conserver — le PVC de l'autre pod correspond à un MongoDB divergent initialisé à vide et doit être considéré comme jetable, et non fusionné.
- **Pod en attente (Pending) / pas d'adresse :** vérifiez les événements `kubectl describe pod` pour identifier les problèmes de ressources ou de quotas, et confirmez que la passerelle (Gateway) possède bien une adresse (`kubectl get gateway -n "$NS"`).
- **Erreurs de tirage d'image (Image pull errors) :** confirmez que l'exécution de Cloud Build a réussi, que l'image existe dans Artifact Registry et que le compte de service du nœud peut la récupérer.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres (notamment la règle critique de ne jamais modifier `APPSMITH_ENCRYPTION_PASSWORD` / `APPSMITH_ENCRYPTION_SALT` après le premier démarrage, et de ne jamais augmenter `max_instance_count` au-delà de `1`).

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cette action supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (elle fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — la charge de travail Kubernetes, l'espace de noms et le PersistentVolumeClaim (ainsi que toutes les données MongoDB/Redis intégrées qu'il contient), les secrets Secret Manager et les images d'Artifact Registry.
Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le dépôt Artifact Registry, les comptes de service partagés) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module déploie la charge de travail StatefulSet GKE, un PVC de 20Gi, le chiffrement, les secrets du superviseur et de l'administrateur, ainsi qu'une image personnalisée légère — pas de Cloud SQL, pas de job d'initialisation de base de données |
| 2 — Accéder et vérifier | Manual | Connexion au cluster ; le test de santé réussit ; connexion en tant qu'administrateur avec le mot de passe provenant de Secret Manager |
| 3 — Exploiter | Manual | Inspection du pod StatefulSet unique, mise à jour de la version, gestion des secrets, inspection des données persistantes du PVC — ne pas mettre à l'échelle au-delà d'1 réplica |
| 4 — Observer | Manual | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manual | Diagnostic d'un démarrage lent par rapport à un véritable CrashLoop, des problèmes de PVC/quota et de téléchargement d'image |
| 6 — Supprimer | Automated | Delete (Corbeille) supprime toutes les ressources du module |
