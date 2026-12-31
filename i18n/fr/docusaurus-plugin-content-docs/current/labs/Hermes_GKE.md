---
title: "Agent Hermes sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez l'agent Hermes sur GKE Autopilot dans votre propre projet Google Cloud — installation guidée, vérification, opérations, observabilité et suppression."
---
<!-- translated-from: docs/labs/Hermes_GKE.md @ 2ea88681 sha256:30daedfffc9c -->

# Agent Hermes sur GKE Autopilot — Guide de lab {#hermes-agent-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Hermes_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 60 minutes

L'agent Hermes est l'agent IA personnel auto-hébergé et auto-améliorant de Nous Research —
il apprend des compétences par l'expérience, conserve sa mémoire d'une session à l'autre et expose une
API compatible OpenAI ainsi que des connecteurs de messagerie à partir d'un processus de passerelle unique.
Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Hermes sur GKE
Autopilot** sur Google Cloud : déploiement, accès et vérification, exécution
au quotidien, observation, diagnostic des problèmes courants et suppression. Étant donné qu'Hermes
**ne possède pas de base de données Cloud SQL**, les déploiements sont sensiblement plus rapides que pour la plupart des modules de ce catalogue.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**,
et non sur les fonctionnalités du produit Hermes. Pour obtenir la liste complète des services provisionnés et
chaque paramètre de configuration (organisé par groupe), consultez le
[Guide de configuration](https://docs.radmodules.dev/docs/modules/Hermes_GKE) —
ce lab ne duplique volontairement pas ces détails afin de rester précis dans le temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et appeler l'API compatible OpenAI de la passerelle avec
  le jeton du porteur (bearer token) généré automatiquement.
- Accéder au tableau de bord web d'Hermes via `kubectl port-forward`.
- Effectuer des opérations de jour 2 — mettre à jour la version, faire pivoter les clés et vérifier que
  l'état d'Hermes stocké sur NFS survit à un redéploiement.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement en comprenant ce qu'il advient de l'état
  de l'agent.

## Prérequis {#prerequisites}

- **Services_GCP**, avec la VM du serveur NFS (`create_network_filesystem = true`)
  — fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés, et Hermes stocke toute son identité sur le partage NFS partagé, de sorte que la VM du serveur NFS est **requise**. Vous n'avez pas besoin de déployer ou de configurer cela vous-même au préalable : `create_network_filesystem` est activé par défaut
  pour chaque déploiement automatisé, de sorte que le composant Services_GCP provisionné automatiquement par la plateforme satisfait déjà ce besoin. Si vous déployez Services_GCP manuellement
  à la place, ne le désactivez pas. Pour confirmer que la VM du serveur NFS est `RUNNING`
  après le déploiement :
  ```bash
  gcloud compute instances list --project="$PROJECT" \
    --filter="name~nfs" --format="table(name,zone,status)"
  ```
- Un projet Google Cloud avec la **facturation activée**.
- Une **clé API Anthropic** (ou une clé OpenAI) — l'agent ne peut pas exécuter de tour
  sans au moins une clé de fournisseur de modèle.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et
  `gcloud auth application-default login` terminés.
- Les droits IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Get verification code** [Obtenir le code de vérification], d'exécuter les commandes indiquées en tant que Propriétaire du projet, puis **Verify** [Vérifier]) et d'attribuer le rôle **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire (tenant) et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de jour 2 — se modifient ensuite à l'aide du bouton **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Hermes (GKE)**
   depuis la liste **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel (**Conversational Assistant**) si vous disposez de crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id`
   et collez votre `anthropic_api_key`. Ne configurez que ce dont vous avez besoin — le
   [Guide de configuration](https://docs.radmodules.dev/docs/modules/Hermes_GKE)
   documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue de confirmation du déploiement (**Deployment Confirmation**) lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement
   avec les journaux en temps réel.

2. La plateforme déploie la charge de travail de la passerelle à réplica unique (`min=1`, `max=1`)
   dans le cluster GKE Autopilot, provisionne les secrets Secret Manager (votre
   clé de fournisseur ainsi que `API_SERVER_KEY` généré automatiquement et le mot de passe du tableau de bord),
   met en miroir l'image officielle `nousresearch/hermes-agent` dans Artifact Registry,
   l'expose via une passerelle (Gateway) avec une adresse IP statique réservée et
   monte le NFS partagé sur `/opt/data`. Il n'y a **pas d'instance Cloud SQL, pas de
   job d'initialisation de base de données et pas de build d'image**, de sorte que les premiers déploiements se terminent généralement en
   **10 à 20 minutes**.

3. Connectez-vous au cluster et découvrez l'espace de noms (namespace) avec des filtres indépendants du nom :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep hermes | head -1 | cut -d/ -f2)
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

   Un nouveau certificat peut prendre jusqu'à une heure. D'ici là, `https` ne répond pas ; utilisez
   `kubectl port-forward` vers le Service si vous ne souhaitez pas attendre.

2. Le serveur d'API de la passerelle, compatible avec OpenAI, authentifie chaque requête avec
   le jeton du porteur (bearer token) `API_SERVER_KEY` généré automatiquement. Récupérez-le depuis Secret
   Manager et appelez l'API :

   ```bash
   API_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~hermes AND name~api-server-key" \
     --format="value(name)" --limit=1)
   KEY=$(gcloud secrets versions access latest --secret="$API_SECRET" --project="$PROJECT")

   curl -s -H "Authorization: Bearer $KEY" "$URL/v1/models"
   curl -s -H "Authorization: Bearer $KEY" "$URL/v1/models" | wc -c  # expect a non-zero byte count
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/v1/models"  # expect 401/403
   ```

   Une liste de modèles au format JSON confirme que la passerelle est active. Confirmez également que le corps de la réponse
   est **non vide** (la vérification `wc -c`) — un code 200 avec un corps de longueur nulle signifie
   que le point de terminaison a été répondu par le mauvais processus, et non par la passerelle.

3. Accédez au **tableau de bord web** (gestion des clés API, configuration du profil) via
   un transfert de port (port-forward) — il s'exécute sur le port 9119 derrière une authentification basique (basic auth) et n'est délibérément pas
   exposé par le Service :

   ```bash
   DASH_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~hermes AND name~dashboard-password" \
     --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$DASH_SECRET" --project="$PROJECT"; echo

   DEPLOY=$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')
   kubectl port-forward -n "$NS" deploy/"$DEPLOY" 9119:9119
   # In a browser: http://localhost:9119 — user `admin`, password from the secret above
   ```

   Si vous avez activé Telegram (`enable_telegram` + jeton de bot), envoyez un message à votre bot —
   le connecteur utilise le polling long (long-polling) sortant, il fonctionne donc sans webhook ni URL de rappel publique.

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — déploiement, pod et montage NFS :

   ```bash
   kubectl get deploy,pods -n "$NS"
   kubectl describe deploy -n "$NS"
   kubectl exec -n "$NS" deploy/"$DEPLOY" -- df -h /opt/data
   ```

2. **Mettre à jour la version de l'application** en modifiant le paramètre de version dans la plateforme
   RAD et en l'appliquant via **Update**. Étant donné qu'Hermes repose sur NFS, le socle utilise la stratégie `Recreate` — l'ancien pod s'arrête avant que le nouveau ne
   démarre (une brève interruption de disponibilité est attendue et protège la base de données SQLite
   contre un chevauchement à deux écriture). Ne relevez **pas** `max_instance_count` — une
   validation au moment du plan rejette toute valeur supérieure à 1.

3. **Faire pivoter les clés.** Fournissez une nouvelle valeur pour `api_server_key` (ou
   `anthropic_api_key`) dans la plateforme RAD et cliquez sur **Update** — une nouvelle version de secret
   Manager est créée et le pod redémarre avec celle-ci. Laisser un identifiant
   vide lors d'une mise à jour préserve la version stockée :

   ```bash
   gcloud secrets versions list "$API_SECRET" --project="$PROJECT"
   kubectl get secrets -n "$NS"
   ```

4. **Vérifier que l'état survit à un redéploiement.** L'identité de l'agent (configuration SQLite,
   sessions, compétences apprises, mémoires) réside sur `/opt/data` sur le NFS partagé,
   et non dans le pod. Après la mise à jour de la version à l'étape 2, listez le répertoire d'état
   depuis le nouveau pod et confirmez qu'il est alimenté (et non qu'il s'agit d'un répertoire neuf et vide) :

   ```bash
   kubectl exec -n "$NS" deploy/"$DEPLOY" -- ls -la /opt/data
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" deploy/"$DEPLOY" --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.
   Recherchez les lignes d'initialisation de s6-overlay et les messages de démarrage de la passerelle et du serveur d'API.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la
   mémoire des pods ainsi que le nombre de redémarrages (attendez-vous à un pod unique et stable — ce
   module est intentionnellement à réplica unique). Le test de disponibilité (uptime check) est désactivé par
   défaut (le serveur d'API nécessite une authentification), les alertes sont donc basées sur les métriques — consultez Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit
de diagnostics au niveau de la plateforme qui ne changent pas avec les versions d'Hermes.

- **La VM du serveur NFS n'est pas `RUNNING` → le pod est bloqué dans `ContainerCreating`.** Si la
   VM NFS partagée est arrêtée ou en rupture de stock (`ZONE_RESOURCE_POOL_EXHAUSTED` — un
   problème de capacité, et non de quota), le volume NFS ne peut pas se monter, ou la découverte ne trouve aucun
   serveur et le module tente de créer un NFS intégré (inline)
   (collisions `409 already exists`). Confirmez d'abord la VM, attendez `RUNNING`,
   puis redéployez :
  ```bash
  gcloud compute instances list --project="$PROJECT" \
    --filter="name~nfs" --format="table(name,zone,status)"
  kubectl describe pod -n "$NS" <pod>    # Events show mount failures explicitly
  ```
- **Clé de fournisseur de modèle manquante → l'agent ne peut pas exécuter de tours.** Le pod peut être Ready
  (la sonde TCP réussit) alors que chaque tour de l'agent échoue. Vérifiez les journaux pour détecter les erreurs
  d'authentification du fournisseur et confirmez que le secret Anthropic possède une version :
  ```bash
  gcloud secrets versions list "$(gcloud secrets list --project="$PROJECT" \
    --filter='name~hermes AND name~anthropic' --format='value(name)' --limit=1)" \
    --project="$PROJECT"
  ```
- **Pod non Ready / déploiement bloqué (rollout stuck) :** inspectez les événements et les journaux. Les sondes par défaut
  sont de type TCP ; si quelqu'un les a basculées vers un chemin HTTP sur le serveur d'API authentifié,
  elles renvoient indéfiniment des erreurs 401 et le pod ne devient jamais Ready — revenez à TCP.
  ```bash
  kubectl describe pod -n "$NS" <pod>
  kubectl logs -n "$NS" <pod> --previous
  ```
- **Échecs d'authentification du connecteur (Telegram) :** un jeton de bot erroné ou révoqué apparaît sous la forme
  d'erreurs 401 répétées provenant de `api.telegram.org` dans les journaux. Mettez à jour `telegram_bot_token`
  dans la plateforme et redéployez ; le connecteur utilise le polling long, aucune
  enregistrement de webhook n'est donc impliqué.
- **Erreurs de récupération d'image (Image pull errors) :** confirmez que l'image mise en miroir existe dans Artifact Registry
  et que le compte de service du nœud peut la récupérer.

Consultez la section *Configuration Pitfalls* (Pièges de configuration) du Guide de configuration pour connaître
les pièges spécifiques à certains paramètres (y compris les règles critiques selon lesquelles `max_instance_count`
reste à 1 et `enable_nfs` reste à true).

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la corbeille
(**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement
du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD
ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état
Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements
de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — la charge de travail Kubernetes
et l'espace de noms, les secrets Secret Manager et les images Artifact Registry mises en miroir.
Les ressources détenues par **Services_GCP** (le VPC, le cluster GKE, le serveur NFS,
le registre) sont gérées séparément et ne sont pas supprimées ici — en particulier,
**le répertoire d'état de l'agent sur l'export NFS partagé est conservé**, de sorte qu'un redéploiement ultérieur sur le même locataire se rattache à l'identité de l'agent existante.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module déploie la charge de travail GKE à réplica unique, les secrets Secret Manager, le miroir d'images, la passerelle et le montage NFS — pas de Cloud SQL, pas de build |
| 2 — Accéder et vérifier | Manuel | L'appel `/v1/models` authentifié réussit avec le jeton du porteur Secret Manager ; tableau de bord accessible via le transfert de port 9119 |
| 3 — Exploiter | Manuel | Mettre à jour la version (stratégie Recreate), faire pivoter les clés, vérifier que l'état `/opt/data` survit à un redéploiement |
| 4 — Observer | Manuel | Interroger Cloud Logging ; examiner le pod unique stable et les métriques |
| 5 — Dépanner | Manuel | Diagnostiquer la disponibilité NFS, la clé de fournisseur, les sondes, le connecteur et les problèmes de récupération d'image |
| 6 — Supprimer | Automatisé | La suppression (Trash) supprime les ressources du module ; l'état de l'agent sur le NFS partagé est conservé |
