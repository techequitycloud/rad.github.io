---
title: "Bank of Anthos on GKE — Guide de lab"
description: "Lab pratique : déployer Bank of Anthos sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Bank_GKE.md @ ce7fdd13 sha256:68c89ce3a398 -->

# Bank of Anthos on GKE — Guide de lab {#bank-of-anthos-on-gke--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Bank_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 60 à 120 minutes

Bank of Anthos est l'application bancaire de référence open-source de Google Cloud — une démo de microservices polyglottes (services Python et Java avec deux bases de données PostgreSQL) qui imite une banque de détail avec des comptes, un ledger (registre) de transactions et un frontend Web. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Bank of Anthos on GKE** sur Google Cloud : le déployer, y accéder et le vérifier, l'exploiter au quotidien, l'observer, diagnostiquer les problèmes courants et le supprimer.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud** — le cluster, le service mesh géré, la flotte et l'observabilité —, et non sur les fonctionnalités du produit bancaire. Pour obtenir la liste complète des services provisionnés et chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Bank_GKE) — ce lab évite délibérément de dupliquer ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE, atteindre l'interface de Bank of Anthos et confirmer que les pods et les sidecars du mesh s'exécutent.
- Effectuer des opérations de jour 2 — inspecter, mettre à l'échelle, mettre à jour et faire pivoter des charges de travail.
- Observer la charge de travail avec les tableaux de bord du service mesh, Cloud Monitoring et Cloud Logging.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Nettoyer et supprimer le déploiement proprement.

## Prérequis {#prerequisites}

- Un projet Google Cloud avec la **facturation activée** (il s'agit d'un module autonome — il n'y a pas de module de plateforme séparé à déployer au préalable).
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Votre propre projet uniquement.** Ce module masque l'option **GCP Project on RAD** (`enable_rad_gcpproject = false`) car il active des API que les politiques du palier géré par RAD interdisent ; il se déploie donc toujours dans un projet que vous fournissez. Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie. Tous les autres paramètres du Guide de configuration — y compris les paramètres de dimensionnement et de version dans les tâches de jour 2 — se modifient ensuite à l'aide du bouton **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
export CLUSTER="gke-cluster"         # matches the gke_cluster input
export NS="bank-of-anthos"           # the application namespace
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Bank of Anthos (GKE)** depuis la liste **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur), configurez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Bank_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous fournissez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme crée un VPC et un sous-réseau dédiés, un cluster GKE Autopilot, enregistre le cluster dans la flotte, active Cloud Service Mesh, puis déploie les charges de travail `v0.6.12` de Bank of Anthos dans l'espace de noms `bank-of-anthos` et configure les services Cloud Monitoring et les SLO. Étant donné que l'apply attend que le plan de contrôle du mesh devienne actif avant de déployer l'application, les premiers apply prennent environ **30 à 45 minutes**.

3. Connectez-vous au cluster et vérifiez que l'espace de noms existe :

   ```bash
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"
   kubectl get ns "$NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Vérifiez que chaque charge de travail s'exécute avec son sidecar de mesh. Chaque pod doit afficher **2/2 READY** (le conteneur d'application plus le sidecar Envoy) :

   ```bash
   kubectl get pods -n "$NS"
   kubectl get namespace "$NS" --show-labels      # expect istio.io/rev=asm-managed
   ```

2. Recherchez l'adresse externe du frontend et accédez à l'interface utilisateur de Bank of Anthos dans un navigateur. Le frontend est exposé via un service LoadBalancer sur du HTTP en clair :

   ```bash
   FRONTEND_IP=$(kubectl get svc frontend -n "$NS" \
     -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
   echo "Open: http://${FRONTEND_IP}"
   curl -sI "http://${FRONTEND_IP}/" | head -1     # expect HTTP 200
   ```

   Ouvrez `http://${FRONTEND_IP}` et connectez-vous avec les identifiants de démonstration intégrés (`testuser` / `bankofanthos`), puis consultez un solde, effectuez un dépôt et transférez des fonds.

3. Vérifiez que le mesh géré est actif pour le cluster :

   ```bash
   gcloud container fleet mesh describe --project="$PROJECT"
   # Look for controlPlaneManagement.state: ACTIVE under the cluster's membership
   ```

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter les charges de travail** — déploiements, pods, StatefulSets et volumes persistants :

   ```bash
   kubectl get deploy,statefulset,pods,pvc -n "$NS"
   kubectl describe deploy frontend -n "$NS"
   ```

2. **Mettre à l'échelle un service** pour ajouter de la capacité et observer le déploiement progressif :

   ```bash
   kubectl scale deployment balancereader -n "$NS" --replicas=3
   kubectl get pods -n "$NS" -l app=balancereader -w
   ```

3. **Déclencher une mise à jour glissante (rolling update)** et observer le cycle des pods un par un :

   ```bash
   kubectl rollout restart deployment/frontend -n "$NS"
   kubectl rollout status deployment/frontend -n "$NS"
   ```

4. **Appliquer des modifications au niveau de l'infrastructure** (mode de cluster, région, activation/désactivation du mesh, de la surveillance et de l'application) en modifiant les paramètres et en cliquant sur **Update** sur la page des détails du déploiement — le module gère le cluster et la configuration des fonctionnalités, il s'agit donc de modifications de configuration plutôt que de modifications manuelles `gcloud`/`kubectl`.

5. **Examiner l'état de la flotte et de l'adhésion :**

   ```bash
   kubectl get nodes -o wide
   gcloud container fleet memberships list --project="$PROJECT"
   ```

---

## Tâche 4 — Observer : télémétrie du mesh, tableaux de bord et logs [Manual] {#task-4--observe-mesh-telemetry-dashboards--logs-manual}

1. **Télémétrie du service mesh** — ouvrez Kubernetes Engine → Service Mesh pour afficher la topologie des services en direct, les taux de requêtes, les taux d'erreur et la latence P99 par service. Le service `loadgenerator` génère du trafic synthétique continu afin que ces graphiques disposent toujours de données.

2. **Surveillance et SLO** — ouvrez Monitoring → Services pour voir chaque microservice de Bank of Anthos enregistré en tant que service surveillé, chacun disposant d'un SLO basé sur l'utilisation des limites de CPU. Inspectez la valeur du SLI, le budget d'erreur et le taux d'épuisement (burn rate) par service :

   ```bash
   gcloud monitoring services list --project="$PROJECT"
   ```

3. **Logs** — depuis `kubectl` ou l'explorateur de logs (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" deploy/frontend --tail=50
   ```

   Filtre de l'explorateur de logs :
   `resource.type="k8s_container" AND resource.labels.namespace_name="bank-of-anthos"`.

4. **Traces distribuées** — ouvrez Trace → Trace list. Les sidecars du mesh exportent automatiquement les traces, de sorte qu'une requête de connexion ou de transfert apparaît sous la forme d'un graphique en cascade multi-service (`frontend` → `userservice`/`ledgerwriter` → bases de données).

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Bank of Anthos.

- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les logs :
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Pod bloqué en Pending :** sur Autopilot, il s'agit généralement d'un quota régional ou d'une spécification de pod non prise en charge. Vérifiez les événements `kubectl describe pod` et essayez une autre région si le quota est en cause.
- **Les pods affichent 1/1 au lieu de 2/2 (pas de sidecar) :** vérifiez que l'étiquette d'espace de noms `istio.io/rev=asm-managed` est présente et que le mesh est `ACTIVE` (`gcloud container fleet mesh describe`). Redémarrez les pods concernés une fois que le mesh est prêt.
- **Frontend inaccessible / pas d'IP externe :** vérifiez que le service `frontend` possède une adresse IP LoadBalancer attribuée (`kubectl get svc frontend -n "$NS"`) et que la règle de pare-feu HTTP existe.
- **Le mesh ne devient jamais actif pendant le déploiement :** le provisionnement du mesh est asynchrone et peut prendre 10 à 20 minutes ; si l'apply a expiré, relancer le déploiement permet généralement de le terminer une fois que la fonctionnalité de la flotte s'est stabilisée.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Nettoyer et supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Cela supprime tout ce que le module a créé — les charges de travail et l'espace de noms de Bank of Anthos (y compris toutes les données `accounts-db` et `ledger-db`), le cluster GKE, l'adhésion à la flotte et la fonctionnalité Cloud Service Mesh, les services de surveillance et les SLO, l'adresse IP statique réservée, ainsi que le VPC avec son sous-réseau, Cloud NAT, le routeur et les règles de pare-feu.

Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Après une purge, nettoyez manuellement toutes les ressources restantes.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module crée le VPC, le cluster GKE, l'adhésion à la flotte, le mesh et déploie Bank of Anthos |
| 2 — Accéder et vérifier | Manual | Atteindre l'interface utilisateur via l'IP du LoadBalancer ; confirmer que les pods sont en 2/2 et que le mesh est actif |
| 3 — Exploiter | Manual | Inspecter les charges de travail, mettre à l'échelle, faire pivoter et appliquer les modifications de configuration via Update |
| 4 — Observer | Manual | Examiner la télémétrie du mesh, les SLO de Cloud Monitoring, les logs et les traces |
| 5 — Dépanner | Manual | Diagnostiquer les problèmes de pods, d'injection de sidecars, de mise en réseau et de disponibilité du mesh |
| 6 — Nettoyer | Automated | Delete (Corbeille) détruit toutes les ressources du module ; Purge les supprime de RAD uniquement |
