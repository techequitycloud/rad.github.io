---
title: "Istio sur GKE — Guide de lab"
description: "Lab pratique : déployer Istio sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Istio_GKE.md @ 2ea88681 sha256:9d281116b72a -->

# Istio sur GKE — Guide de lab {#istio-on-gke--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Istio_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

Istio est le **service mesh** open-source de référence — une couche d'infrastructure transparente qui gère, sécurise et observe le trafic de service à service dans un cluster Kubernetes sans aucune modification du code applicatif. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Istio on GKE** sur Google Cloud : déploiement, vérification de l'installation du maillage et de l'enrôlement des charges de travail, opérations au jour le jour, observabilité, diagnostic des problèmes courants et suppression.

Le module installe **l'Istio open-source** (via `istioctl`) sur un cluster **GKE Standard** selon l'un des deux modes de plan de données — **sidecar** (un Envoy par pod) ou **ambient** (ztunnel par nœud) —, ainsi que la stack d'observabilité Prometheus, Grafana, Jaeger et Kiali.

Ce lab se concentre sur l'exploitation du **module et de la plateforme Google Cloud**, et non sur l'exhaustivité des fonctionnalités d'Istio. Pour obtenir la liste complète des services provisionnés et tous les paramètres de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Istio_GKE) — ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et confirmer que le maillage est installé et sain.
- Enrôler une charge de travail dans le maillage et vérifier le comportement des modes sidecar et ambient.
- Effectuer des opérations de jour 2 — inspecter le plan de contrôle, l'Inbound Gateway (Ingress Gateway) et les outils d'observabilité.
- Observer le maillage avec Cloud Logging, Cloud Monitoring et les outils Istio intégrés au cluster.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- Un projet Google Cloud avec la **facturation activée**.
- Les outils **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- **istioctl** installé localement (ou utiliser la copie téléchargée par le module sur l'hôte de déploiement) — `curl -L https://istio.io/downloadIstio | sh -`.
- Le rôle IAM **Propriétaire du projet** (Project Owner) (ou `container.admin` + `compute.networkAdmin` + `iam.serviceAccountAdmin` + `resourcemanager.projectIamAdmin` + `serviceusage.serviceUsageAdmin` — ces deux derniers étant requis car le module active les API du projet et crée des attributions IAM au niveau du projet pour le compte de service des nœuds).
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation de déploiement vous demande de prouver que vous le contrôlez (**Obtenir le code de vérification** [Get verification code], d'exécuter les commandes indiquées en tant que Propriétaire du projet, puis de cliquer sur **Vérifier** [Verify]) et d'attribuer le rôle **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres. Tous les autres paramètres du Guide de configuration — y compris les paramètres de dimensionnement et de version des tâches de jour 2 — se modifient ensuite à l'aide du bouton **Mettre à jour** (Update) sur la page du déploiement, après avoir coché **Activer le mode avancé** (Enable advanced mode), accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
export CLUSTER="gke-cluster"          # matches the gke_cluster input
```

---

## Tâche 1 — Déployer le module [Automatisé] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Catalogue de solutions → Modules RAD** (Solutions → Solution Catalog → RAD modules) dans la navigation supérieure de la plateforme RAD, ouvrez **Istio (GKE)** depuis la liste **Modules de la plateforme** (Platform Modules) pour lancer la configuration, choisissez **Formulaire de configuration** (Configuration Form) sous *Comment souhaitez-vous configurer ce déploiement ?* (*How would you like to configure this deployment?* — le formulaire s'ouvre sur l'**Assistant conversationnel** [Conversational Assistant] si vous disposez de crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Les choix clés sont `install_ambient_mesh` (`false` pour le mode sidecar, `true` pour le mode ambient) et `istio_version`. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Istio_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Déployer le module** (Deploy Module), examinez le coût estimé dans la boîte de dialogue de **Confirmation de déploiement** (Deployment Confirmation) lorsqu'elle apparaît et cliquez sur **Soumettre** (Submit) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirmer** [Confirm]), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme crée un VPC et Cloud NAT, provisionne un cluster GKE Standard (un pool de nœuds régional de 2 nœuds préemptifs `e2-standard-2` **par zone** — soit 8 nœuds dans une région à 4 zones comme `us-central1`), puis exécute l'étape d'installation d'Istio : elle télécharge `istioctl`, installe Istio avec le profil sélectionné, étiquette l'espace de noms `default` pour l'enrôlement dans le maillage, et installe les add-ons Prometheus, Grafana, Jaeger et Kiali. Les premiers déploiements prennent environ **15 à 25 minutes** (la création du cluster et l'installation du maillage constituent l'essentiel du temps).

3. Connectez-vous au cluster (la sortie `cluster_credentials_cmd` vous donne la commande exacte) :

   ```bash
   gcloud container clusters get-credentials "$CLUSTER" --region "$REGION" --project "$PROJECT"
   kubectl get nodes -o wide
   kubectl get all -n istio-system
   ```

---

## Tâche 2 — Accéder et vérifier [Manuel] {#task-2--access--verify-manual}

1. Confirmez que le plan de contrôle et la stack d'observabilité sont en cours d'exécution :

   ```bash
   kubectl get pods -n istio-system
   istioctl version
   istioctl analyze -A
   istioctl proxy-status            # proxies synced to istiod
   ```

2. Confirmez le mode de plan de données qui a été installé :

   ```bash
   # Sidecar mode — default namespace labelled istio-injection=enabled
   kubectl get namespace default --show-labels | grep istio-injection

   # Ambient mode — default namespace labelled istio.io/dataplane-mode=ambient
   kubectl get namespace default --show-labels | grep dataplane-mode
   kubectl get daemonset ztunnel -n istio-system           # ambient only
   ```

3. Recherchez l'adresse IP externe de l'Ingress Gateway (ne vous fiez pas à la sortie `external_ip` — lisez-la depuis le Service) :

   ```bash
   INGRESS_IP=$(kubectl get svc istio-ingressgateway -n istio-system \
     -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
   echo "Ingress Gateway IP: ${INGRESS_IP}"   # may take 1–2 minutes to appear
   ```

4. Le module installe le maillage mais **ne déploie pas d'application d'exemple**. Enrôlez une charge de travail pour vérifier que l'enrôlement fonctionne. L'espace de noms `default` est déjà étiqueté, déployez donc l'exemple Istio Bookinfo (inclus dans la version d'Istio téléchargée ou récupéré directement) :

   ```bash
   kubectl apply -n default \
     -f https://raw.githubusercontent.com/istio/istio/release-1.32/samples/bookinfo/platform/kube/bookinfo.yaml

   # Sidecar mode: pods show 2/2 (app + istio-proxy). Ambient mode: pods show 1/1.
   kubectl get pods -n default
   ```

---

## Tâche 3 — Exploiter et maintenir en fonctionnement (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le plan de contrôle et la gateway :**

   ```bash
   kubectl get deploy,svc,hpa -n istio-system
   kubectl describe deploy istiod -n istio-system
   istioctl proxy-status
   ```

2. **Modifier le mode ou la version d'Istio** en éditant `install_ambient_mesh` ou `istio_version` et en cliquant sur **Mettre à jour** (Update) sur la page des détails du déploiement. Le module gère l'installation, il s'agit donc d'une modification de configuration. Ces deux modifications désinstallent Istio puis le réinstallent — prévoyez une fenêtre de maintenance. Appliquez ensuite à nouveau vos propres objets Istio, redémarrez vos charges de travail et utilisez la nouvelle adresse IP de l'Ingress Gateway.

3. **Appliquer un mTLS strict** une fois que toutes les charges de travail d'un espace de noms sont enrôlées, puis vérifiez :

   ```bash
   kubectl apply -f - <<'EOF'
   apiVersion: security.istio.io/v1
   kind: PeerAuthentication
   metadata:
     name: default
     namespace: default
   spec:
     mtls:
       mode: STRICT
   EOF
   kubectl get peerauthentication -n default
   ```

4. **Inspecter la configuration du proxy / plan de données :**

   ```bash
   # Sidecar mode
   istioctl proxy-config all <pod> -n default
   # Ambient mode
   istioctl ztunnel-config workloads
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Observabilité intégrée au cluster** — effectuez un transfert de port (port-forward) vers les add-ons (ils ne sont pas exposés à l'extérieur) :

   ```bash
   kubectl port-forward svc/kiali 20001:20001 -n istio-system      # http://localhost:20001 — service graph + mTLS padlocks
   kubectl port-forward svc/grafana 3000:3000 -n istio-system      # http://localhost:3000 — Istio dashboards
   kubectl port-forward svc/tracing 16686:80 -n istio-system       # Jaeger — distributed traces
   kubectl port-forward svc/prometheus 9090:9090 -n istio-system   # raw metrics / PromQL
   ```

2. **Cloud Logging** — interrogez les journaux du plan de contrôle du maillage et du cluster :

   ```bash
   gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="istio-system"' \
     --project "$PROJECT" --limit 50
   ```

3. **Cloud Monitoring** — ouvrez les tableaux de bord GKE / Kubernetes pour consulter le CPU/mémoire des nœuds et des pods, les compteurs de redémarrage et les métriques de requêtes. Les métriques Istio (par exemple `istio_requests_total`) sont également disponibles via Managed Prometheus dans **Surveillance → Explorateur de métriques (PromQL)** (Monitoring → Metrics Explorer (PromQL)).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous risquez le plus de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas selon les versions d'Istio.

- **L'Ingress Gateway n'a pas d'adresse IP externe :** cela peut prendre 1 à 2 minutes ; si elle reste `<pending>`, vérifiez `kubectl describe svc istio-ingressgateway -n istio-system` et le quota de l'équilibreur de charge du projet.
- **L'installation d'Istio a échoué pendant le déploiement :** consultez les journaux de la page d'état du déploiement. La cause la plus fréquente est une valeur `istio_version` invalide (le téléchargement de `istioctl` échoue) ou des nœuds qui ne deviennent pas Prêts (Ready) à temps (les nœuds préemptifs ont été récupérés). Relancez la **Mise à jour** (Update) après avoir corrigé la version.
- **`ImagePullBackOff` :** lisez le message avec `kubectl describe pod -n <ns> <pod>`. `toomanyrequests` provient de Docker Hub, qui limite les téléchargements sans connexion pour chaque adresse IP Internet ; les nœuds situés derrière la même adresse Cloud NAT partagent cette limite. Kubernetes réessaye de lui-même, veuillez donc patienter ou conserver une copie des images dans Artifact Registry. `Project ... has been deleted` ou `403 Forbidden` provenant de `registry.istio.io` signifie qu'une ancienne version d'Istio utilise toujours le registre fermé d'Istio : définissez `istio_version` sur `1.32.2` et exécutez **Mettre à jour** (Update).
- **Le pod n'a pas de sidecar (mode sidecar) :** confirmez l'étiquette de l'espace de noms `istio-injection=enabled` et n'oubliez pas que **les pods existants doivent être redémarrés** (`kubectl rollout restart`) pour recevoir un sidecar.
- **Charge de travail non enrôlée (mode ambient) :** confirmez `istio.io/dataplane-mode=ambient` sur l'espace de noms et vérifiez que le DaemonSet `ztunnel` possède un pod sur chaque nœud (`kubectl get pods -n istio-system -l app=ztunnel -o wide`).
- **Problèmes de mTLS / connectivité :** exécutez `istioctl analyze -A` pour valider la configuration et `istioctl proxy-status` pour confirmer que les proxys sont synchronisés avec `istiod`.
- **Pod CrashLoopBackOff :** `kubectl describe pod -n <ns> <pod>` (Événements) et `kubectl logs -n <ns> <pod> --previous`.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du Guide de configuration pour connaître les spécificités liées à certains paramètres.

---

## Tâche 6 — Supprimer [Automatisé] {#task-6--tear-down-automated}

Sur la page **Déploiements** (Deployments), ouvrez le déploiement et cliquez sur l'icône de **Corbeille** (Trash) (**Supprimer** [Delete]). La suppression exécute `terraform destroy` : elle désinstalle proprement Istio et les add-ons d'observabilité, supprime l'espace de noms `istio-system`, puis supprime le cluster GKE, le pool de nœuds, le compte de service, le VPC, les règles de pare-feu et le Cloud NAT créés par ce module. La suppression est irréversible (l'enregistrement du déploiement est conservé dans l'historique).

Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purger** (Purge) (depuis la même boîte de dialogue **Supprimer** [Delete]) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait « oublier » le déploiement à RAD). Après une purge, nettoyez manuellement toutes les ressources restantes.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module provisionne le VPC + le cluster GKE Standard et installe Istio (sidecar ou ambient) ainsi que la stack d'observabilité |
| 2 — Accéder et vérifier | Manuel | Connexion au cluster ; plan de contrôle sain ; mode de plan de données confirmé ; enrôlement d'une charge de travail dans le maillage |
| 3 — Exploiter | Manuel | Inspection du plan de contrôle et de la gateway, modification de la version/du mode via Mettre à jour, application d'un mTLS strict, inspection de la configuration du proxy |
| 4 — Observer | Manuel | Utilisation de Kiali / Grafana / Jaeger / Prometheus ; interrogation de Cloud Logging et Cloud Monitoring |
| 5 — Dépanner | Manuel | Diagnostic de l'IP d'entrée, de l'installation, de l'enrôlement sidecar/ambient, du mTLS et des problèmes de pods |
| 6 — Supprimer | Automatisé | La suppression (Corbeille) désinstalle Istio et supprime toutes les ressources du module |
