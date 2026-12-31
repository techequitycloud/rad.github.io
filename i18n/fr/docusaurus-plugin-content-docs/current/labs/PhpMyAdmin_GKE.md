---
title: "PhpMyAdmin sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez PhpMyAdmin sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/PhpMyAdmin_GKE.md @ ce7fdd13 sha256:83226743397b -->

# PhpMyAdmin sur GKE Autopilot — Guide de lab {#phpmyadmin-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/PhpMyAdmin_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 90 minutes

phpMyAdmin est l'outil Web open source le plus populaire pour administrer des bases de données MySQL et MariaDB via le navigateur — parcourir et modifier des tables, exécuter du code SQL, gérer des utilisateurs, et importer ou exporter des données. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **phpMyAdmin sur GKE Autopilot** sur Google Cloud : déploiement, accès et vérification, exploitation au quotidien, observabilité, diagnostic des problèmes courants et suppression.

Contrairement à la plupart des modules de ce dépôt, phpMyAdmin ne possède ni ne provisionne de base de données — c'est un *client* qui se connecte à un serveur MySQL ou MariaDB existant ailleurs (l'instance Cloud SQL partagée de la plateforme, une autre instance Cloud SQL, ou tout autre hôte joignable). « Déployer » phpMyAdmin signifie mettre en place l'interface Web et son chemin de connectivité vers ce serveur externe, et non créer un nouveau stockage de données.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit phpMyAdmin. Pour consulter la liste complète des services provisionnés et tous les paramètres de configuration (organisés par groupe), reportez-vous au [Guide de configuration](https://docs.radmodules.dev/docs/modules/PhpMyAdmin_GKE) — ce lab évite délibérément de dupliquer ces détails afin de rester précis dans le temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail phpMyAdmin en cours d'exécution.
- Confirmer le serveur MySQL ou MariaDB visé par la configuration de phpMyAdmin.
- Effectuer des opérations de type day-2 — inspecter, mettre à l'échelle, mettre à jour la version, et épingler ou élargir la cible MySQL.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend — ainsi que, si vous souhaitez qu'phpMyAdmin l'administre, l'instance MySQL partagée de la plateforme). Vous n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé pour vous par RAD, guère plus que le nom du locataire et la région). Tout autre paramètre du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches day-2 — se modifie ensuite à l'aide de **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- L'**accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- L'accès (ou les identifiants) à un **serveur MySQL/MariaDB** que vous prévoyez d'administrer — phpMyAdmin ne crée aucune base de données propre.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **PhpMyAdmin (GKE)** depuis la liste des **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous possédez des crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Configurez uniquement ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/PhpMyAdmin_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Décidez dès le départ si vous souhaitez `pma_arbitrary = "1"` (par défaut — les utilisateurs saisissent n'importe quel hôte MySQL lors de la connexion) ou un paramètre `pma_host` fixe avec `pma_arbitrary = "0"` (serveur unique épinglé, par exemple l'IP privée Cloud SQL de la plateforme). Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet apporté, terminez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement affichant les logs en temps réel.

2. La plateforme construit l'image de conteneur personnalisée légère (`FROM phpmyadmin/phpmyadmin`), la met en miroir dans Artifact Registry et déploie la charge de travail dans le cluster GKE Autopilot sous forme de `Deployment` sans état (pas de StatefulSet — phpMyAdmin ne conserve aucun état par pod) derrière une Gateway. Il n'y a **aucune instance Cloud SQL, aucun secret Secret Manager et aucun job d'initialisation de base de données** — phpMyAdmin ne provisionne aucun stockage de données propre. Les premiers déploiements ne prennent généralement que **5 à 10 minutes** (construction de l'image, planification et provisionnement de la Gateway — aucun des temps de provisionnement Cloud SQL qu'exigent d'autres modules d'application).

3. Connectez-vous au cluster et découvrez l'espace de noms (namespace) à l'aide d'un filtre indépendant du nom :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep phpmyadmin | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accès et vérification [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail s'exécute et trouvez son adresse :

   ```bash
   kubectl get pods,svc -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   Un nouveau certificat peut prendre jusqu'à une heure. Jusque-là, `https` ne répond pas ; utilisez `kubectl port-forward` vers le Service si vous ne souhaitez pas attendre.

2. Confirmez que la charge de travail est active. phpMyAdmin sert sa page de connexion sur `/` avec un code `200` dès qu'Apache/PHP est prêt — il n'y a aucune dépendance de connectivité à une base de données à attendre, puisque phpMyAdmin ne détient aucune base de données propre :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/"   # expect 200
   ```

3. Confirmez le serveur MySQL ou MariaDB visé par la configuration de phpMyAdmin en inspectant les variables d'environnement injectées `PMA_*` sur le pod en cours d'exécution :

   ```bash
   kubectl exec -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" \
     -- env | grep PMA_
   ```

4. Ouvrez `$URL` dans un navigateur.
   - Si `PMA_ARBITRARY = "1"` est configuré (par défaut), la page de connexion affiche une zone de saisie du serveur — saisissez l'hôte MySQL ou MariaDB, puis votre nom d'utilisateur et votre mot de passe pour ce serveur.
   - Si un paramètre fixe `pma_host` est défini (`PMA_ARBITRARY = "0"`), seuls le nom d'utilisateur et le mot de passe sont affichés, restreints à ce serveur unique.
   Dans les deux cas, **authentifiez-vous avec le compte propre du serveur MySQL cible** — phpMyAdmin n'a pas de compte administrateur propre à créer et ne stocke rien entre les requêtes en dehors du cookie de session.

5. Pour administrer l'instance Cloud SQL MySQL partagée de la plateforme, recherchez d'abord son IP privée :

   ```bash
   gcloud sql instances list --project="$PROJECT" --filter="databaseVersion~MYSQL"
   gcloud sql instances describe <instance-name> --project="$PROJECT" \
     --format='value(ipAddresses[0].ipAddress)'
   ```

   Entrez cette IP comme serveur (mode arbitraire) ou confirmez qu'elle correspond au paramètre `pma_host` configuré (mode épinglé). Les pods atteignent un serveur MySQL à IP privée directement via le réseau VPC du cluster — aucun sidecar Auth Proxy n'est utilisé (`enable_cloudsql_volume = false`, puisque phpMyAdmin n'utilise pas la propre intégration Cloud SQL de la plateforme).

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspect the workload** — déploiement, pods et autoscaler horizontal :

   ```bash
   kubectl get deploy,pods,hpa -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Scale** (mettre à l'échelle) en modifiant les valeurs d'instance min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail, le dimensionnement constitue donc une modification de configuration et non un `kubectl scale` manuel (une modification manuelle serait annulée lors du prochain apply). Contrairement à la variante Cloud Run, GKE ne propose pas de mise à l'échelle à zéro (scale-to-zero), `min_instance_count` prend donc par défaut la valeur `1` — conservez-le à 1 au minimum pour que la console reste accessible.

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version dans la plateforme RAD et en l'appliquant via **Update** ; une nouvelle image est compilée et une mise à jour propagée (rolling update) remplace les pods. Étant donné que phpMyAdmin ne contient aucun schéma ni clé cryptographique, les mises à jour propagées et les montées de version n'impliquent aucun des risques de migration ou de rotation de clés propres aux autres modules avec état (stateful), et comme le Deployment est sans état (sans `stateful_pvc_enabled`), les pods ne partagent aucun volume ni verrou susceptible de provoquer un interblocage (deadlock).

4. **Rediriger ou élargir la cible MySQL** en modifiant `pma_host` / `pma_arbitrary` / `pma_port` dans la plateforme RAD et en appliquant **Update** — aucune migration de données n'est nécessaire puisque phpMyAdmin ne détient aucune donnée.

5. **Gérer l'ingress et le contrôle d'accès** — étant donné que phpMyAdmin accorde une administration complète de la base de données à quiconque y accède avec des identifiants MySQL valides, examinez qui peut atteindre l'adresse publique (une Gateway la publie par défaut) et envisagez d'ajouter IAP en amont (`enable_iap`) avant de le laisser en service :

   ```bash
   kubectl get svc,ingress -n "$NS"
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods ainsi que le nombre de redémarrages. Le module peut provisionner un **test de disponibilité** (uptime check) (lorsqu'il est activé) ; consultez Surveillance (Monitoring) → Tests de disponibilité (Uptime checks) et Alertes (Alerting) → Règles (Policies).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour faire face aux modes de défaillance les plus fréquents. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas selon les versions de phpMyAdmin.

- **Pod not Ready / CrashLoopBackOff :** examinez les événements et les logs. La sonde de vivacité (liveness) cible `/` avec un court délai initial (10s) et jusqu'à environ 6 tentatives espacées de 10s — phpMyAdmin démarre en quelques secondes, une défaillance de sonde indique donc presque toujours un problème lié au conteneur lui-même et non à une dépendance lente (il n'en a pas).
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **La page de connexion se charge mais toutes les connexions échouent :** il s'agit d'un problème d'identifiants ou d'accessibilité côté MySQL, et non d'un problème phpMyAdmin ou GKE — phpMyAdmin ne stocke aucun identifiant propre. Vérifiez que l'hôte cible est correct, que le compte existe sur ce serveur MySQL et que les privilèges de l'hôte (host-grants) du compte (`user@host`) autorisent une connexion depuis la plage d'adresses IP des nœuds/pods du cluster.
- **« Cannot connect » / délai d'attente (timeout) à la connexion :** vérifiez que l'adresse IP privée du serveur MySQL cible est correcte et accessible depuis le VPC du cluster, et que ses règles de pare-feu ou ses réseaux autorisés autorisent la plage du cluster. Depuis `enable_cloudsql_volume =
  false`, il n'y a plus de sidecar Auth Proxy dans le pod à vérifier — la connectivité est directe.
- **Hôte MySQL erroné ou inattendu proposé à la connexion :** revérifiez les variables d'environnement injectées `PMA_*` sur le pod en cours d'exécution — un ancien pod issu d'un déploiement précédent peut encore traiter du trafic :
  ```bash
  kubectl exec -n "$NS" deploy/<service-name> -- env | grep PMA_
  ```
- **Pod en attente (Pending) / pas d'adresse :** vérifiez les événements `kubectl describe pod` pour identifier d'éventuels problèmes de ressources ou de quotas, et confirmez que la Gateway dispose d'une adresse (`kubectl get gateway -n "$NS"`).
- **Erreurs de téléchargement d'image (image pull) :** vérifiez que l'image existe dans Artifact Registry et que le compte de service du nœud est autorisé à la télécharger.

Consultez la section *Configuration Pitfalls & Sensible Defaults* du guide de configuration pour connaître les pièges spécifiques à certains paramètres (notamment pourquoi une adresse publique non authentifiée sans IAP constitue une mauvaise configuration à risque **Critique** pour un outil d'administration de bases de données, pourquoi `database_type` autre que `NONE` est bloqué par une règle de validation au moment de la planification (plan-time), et pourquoi `PMA_ARBITRARY = "1"` élargit le rayon d'impact d'une session compromise).

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait « oublier » le déploiement à RAD). Cette action supprime tout ce que le module a créé : la charge de travail Kubernetes, l'espace de noms (namespace), la Gateway et l'image Artifact Registry. Étant donné que phpMyAdmin ne provisionne aucune base de données, aucun secret Secret Manager ni aucun bucket de stockage propre, ce module n'a rien d'autre à nettoyer — le serveur MySQL/MariaDB vers lequel il pointait n'est **pas** touché (il est géré ailleurs, généralement par Services_GCP ou un autre module d'application). Les ressources possédées par **Services_GCP** (le VPC, le cluster GKE, le Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Deploy | Automated | Le module compile/met en miroir l'image et déploie uniquement la charge de travail GKE + Gateway — aucune base de données, aucun secret ni aucun bucket de stockage n'est créé |
| 2 — Access & verify | Manual | Connexion au cluster ; la page de connexion renvoie 200 ; confirmation de la cible MySQL configurée ; authentification avec les identifiants propres de ce serveur |
| 3 — Operate | Manual | Inspection de la charge de travail, dimensionnement (min 1, pas de scale-to-zero sur GKE), mise à jour de la version, redéfinition de la cible MySQL, réexamen de l'ingress/IAP |
| 4 — Observe | Manual | Interrogation de Cloud Logging ; consultation des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Troubleshoot | Manual | Diagnostic des problèmes de pod, de connectivité MySQL, de planification/rééquilibrage de charge et de récupération d'image |
| 6 — Tear down | Automated | La suppression (Trash) supprime la charge de travail, l'espace de noms et l'image ; le serveur MySQL externe n'est pas affecté |
