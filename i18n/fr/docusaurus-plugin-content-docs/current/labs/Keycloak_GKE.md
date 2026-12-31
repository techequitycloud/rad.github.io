---
title: "Keycloak sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Keycloak sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/Keycloak_GKE.md @ ce7fdd13 sha256:2c618fbc1eca -->

# Keycloak sur GKE Autopilot — Guide de lab {#keycloak-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Keycloak_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45–90 minutes

Keycloak est une plateforme open source de gestion des identités et des accès qui fournit l'authentification unique (SSO), OIDC et SAML à vos applications. Ce lab vous fait parcourir tout le cycle de vie opérationnel du module **Keycloak on GKE Autopilot** sur Google Cloud : le déployer, y accéder et le vérifier, l'exploiter au quotidien, l'observer, diagnostiquer les problèmes courants et le supprimer.

Le lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Keycloak. Pour la liste complète des services provisionnés et de chaque paramètre de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Keycloak_GKE) — ce lab ne reprend volontairement pas ce détail afin de rester exact dans la durée.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et repérer les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution.
- Accéder à la console d'administration de Keycloak avec l'identifiant d'amorçage stocké dans Secret Manager et vérifier le service.
- Effectuer les opérations du jour 2 — inspecter, mettre à l'échelle, mettre à jour, gérer les secrets et la base de données.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Démanteler proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact
  Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas
  besoin de le déployer vous-même au préalable : la plateforme détecte automatiquement
  s'il existe déjà dans le projet cible et, sinon, le provisionne avant ce module (voir
  la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et
  `gcloud auth application-default login` effectués.
- Le rôle IAM **Project Owner** (ou équivalent) sur le projet.
- **Vous utilisez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Le mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet que RAD crée pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches du jour 2 — se modifient ensuite avec **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, ouvert à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Un accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez une fois ces variables shell ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automatisé] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la barre de navigation supérieure de la plateforme RAD, ouvrez **Keycloak (GKE)** dans la liste **Platform Modules** pour commencer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur le **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et passez en revue les
   paramètres. Ne configurez que ce dont vous avez besoin — le
   [Guide de configuration](https://docs.radmodules.dev/docs/modules/Keycloak_GKE)
   documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, comme la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot,
   provisionne une base de données Cloud SQL (PostgreSQL 15) avec ses secrets Secret
   Manager (mot de passe de la base de données + mot de passe de l'administrateur
   d'amorçage), construit avec Cloud Build l'image de conteneur Keycloak optimisée pour
   la production (`kc.sh build` → `start --optimized`) et exécute un Job ponctuel
   `db-init` qui crée la base de données et le rôle Keycloak. Sur GKE, Keycloak atteint
   Postgres via un **sidecar Cloud SQL Auth Proxy** à l'écoute sur `127.0.0.1:5432` —
   un véritable port d'écoute TCP en boucle locale, et non le montage de socket Unix
   qu'utilise Cloud Run ; le pilote JDBC
   (`KC_DB_URL=jdbc:postgresql://127.0.0.1:5432/<db>`) se connecte donc sans
   contournement lié au socket. Un premier déploiement prend environ
   **20–35 minutes** (la création de Cloud SQL en représente l'essentiel).

3. Connectez-vous au cluster et repérez l'espace de noms à l'aide de filtres indépendants des noms :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep keycloak | head -1 | cut -d/ -f2)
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

2. Confirmez que le service est sain. Le document de découverte OIDC du realm intégré `master` est public et prouve que Keycloak est opérationnel **et** communique avec sa base de données :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" \
     "$URL/realms/master/.well-known/openid-configuration"   # expect 200
   curl -s "$URL/realms/master/.well-known/openid-configuration" | head -c 300
   ```

   Remarque : l'endpoint `/health` de Keycloak se trouve sur le port de gestion distinct 9000, qui n'est pas exposé par le Service Kubernetes — les sondes de vivacité et de disponibilité (readiness) réellement utilisées par la plateforme sont de simples **vérifications TCP sur le port 8080**, et le document de découverte OIDC ci-dessus est la vérification externe correcte à exécuter.

3. Ouvrez `$URL/admin` dans un navigateur pour accéder à la console d'administration. Connectez-vous avec l'**administrateur bootstrap** (nom d'utilisateur `admin`, mot de passe récupéré dans Secret Manager) :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~keycloak-admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

4. **Durcissement immédiat :** l'administrateur bootstrap est temporaire par conception. Dans la console d'administration, créez un administrateur permanent (Users → Add user, attribuez le rôle `admin`), connectez-vous avec cet utilisateur, puis supprimez ou désactivez l'utilisateur bootstrap `admin`.

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez la charge de travail** — déploiement, pods et événements :

   ```bash
   kubectl get deploy,pods,pvc -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Mettez à l'échelle (scale)** en modifiant les entrées d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement. Le module gère la spécification de la charge de travail, la mise à l'échelle relève donc d'une modification de configuration et non d'un `kubectl scale` manuel (une modification manuelle serait annulée lors du prochain apply). Notez que le `main.tf` de `Keycloak_GKE` impose en dur des limites effectives de réplicas à `min_instance_count = 1` / `max_instance_count = 5` pour cette charge de travail, indépendamment des valeurs définies sur les deux entrées de premier niveau (consultez la section Pièges du guide de configuration avant de vous fier à ces variables pour le contrôle des coûts). Vérifiez également la réplication de session/cache avant de vous fier à `max_instance_count > 1` pour la continuité des sessions : la pile de cache Infinispan de l'image déployée n'a pas été confirmée pour répliquer l'état des sessions entre les pods (documenté comme un TODO en suspens dans le guide de configuration). `session_affinity` est `ClientIP` par défaut pour maintenir un client sur le même pod.

3. **Mettez à jour la version de l'application** en modifiant l'entrée de version dans la plateforme RAD et en l'appliquant via **Update** ; une nouvelle image est construite et une mise à jour propagée (rolling update) remplace les pods. **Ne rétrogradez jamais (never downgrade)** — les migrations de schémas Keycloak sont à sens unique.

4. **Gérez les secrets et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~keycloak"
   kubectl get jobs -n "$NS"          # db-init job
   ```

5. **Ouvrez une session de base de données** pour inspection ou maintenance (Keycloak conserve tous les realms, clients et utilisateurs dans PostgreSQL) :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~keycloak" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer). Le
   point d'entrée affiche un résumé de la configuration (`KC_DB_URL`, `KC_HOSTNAME`,
   paramètres du proxy) à chaque démarrage :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=100
   ```

   Filtre du Logs Explorer :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance** — ouvrez les tableaux de bord GKE / Kubernetes et examinez
   l'utilisation du CPU et de la mémoire des pods (surveillez la mémoire de près —
   Keycloak est une JVM, 4Gi par défaut), le nombre de redémarrages et les métriques de
   requêtes. Le module peut provisionner un **test de disponibilité** (uptime check,
   désactivé par défaut) ciblant la page d'accueil publique de Keycloak sur `/` ;
   activez `uptime_check_config` via **Update** et vérifiez qu'il est au vert sous
   Monitoring → Uptime checks et Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous risquez le plus de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas selon les versions de Keycloak.

- **Pod not Ready / CrashLoopBackOff :** la sonde de disponibilité (readiness) est **TCP sur le port 8080** avec une marge généreuse (délai initial de 30 s, 30 échecs ≈ jusqu'à ~330 s) pour le démarrage de la JVM et la migration du schéma au premier démarrage ; la sonde de vivacité est également en TCP (délai initial de 60 s, 3 échecs). Inspectez les événements et les logs avant de conclure à un échec de la charge de travail :
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Database connection errors :** confirmez que l'instance Cloud SQL (PostgreSQL 15) est `RUNNABLE`, que le job `db-init` est terminé, et que les logs du pod affichent un `KC_DB_URL`
  pointant vers `127.0.0.1:5432`. Sur GKE, `enable_cloudsql_volume` doit rester
  `true` — il provisionne le sidecar Cloud SQL Auth Proxy qui fournit au pilote JDBC un véritable écouteur de bouclage TCP ; sans lui, aucun chemin vers la base de données n'est possible.
- **Initialisation job failed :** inspectez le job et les logs de son pod :
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<db-init-job-name>
  ```
- **Pending pod / no address :** vérifiez les événements `kubectl describe pod` pour
  détecter des problèmes de ressources ou de quotas, et confirmez que la Gateway dispose d'une adresse
  (`kubectl get gateway -n "$NS"`).
- **Image pull errors :** confirmez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la récupérer. `imagePullPolicy=Always` est défini pour
  les images personnalisées, de sorte qu'un nouveau build suivi d'un nouveau déploiement récupère toujours les dernières couches.
- **App-specific — OIDC redirects go to the wrong host :** `entrypoint.sh`
  détecte automatiquement l'URL publique comme étant `KC_HOSTNAME` via le serveur de métadonnées GCP,
  en se repliant sur `SERVICE_URL` injecté par le socle. Si vous placez Keycloak
  derrière un domaine personnalisé, définissez explicitement `KC_HOSTNAME` dans `environment_variables`
  afin que les URL d'émetteur et les redirections de connexion correspondent au nom d'hôte réellement visité par les utilisateurs. (Une
  404 sur `/health` au port 8080 n'est **pas** un échec — les points de terminaison de santé/métriques se trouvent sur le port de gestion distinct et non exposé 9000.)

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges spécifiques à certains paramètres — en particulier les limites de réplicas en dur `1`/`5`,
le masquage `db_name`/`db_user` vs. `application_database_name`/`application_database_user`,
ainsi que le masquage `cpu_limit`/`memory_limit` vs. `container_resources`,
qui peuvent tous rendre silencieusement une modification d'entrée sans effet.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône **Trash** (**Delete**). Delete exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cette action retire le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (RAD oublie le déploiement). La suppression retire tout ce que le module a créé — la charge de travail Kubernetes
et son espace de noms, la base de données Cloud SQL, les secrets Secret Manager
(administrateur d'amorçage + mot de passe de la base de données) et les images Artifact
Registry. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le
Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Récapitulatif {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module déploie la charge de travail GKE, Cloud SQL (PostgreSQL 15), les secrets, construit l'image optimisée et exécute `db-init` |
| 2 — Accéder et vérifier | Manuel | Connexion au cluster ; la découverte OIDC renvoie 200 ; connexion avec l'administrateur d'amorçage ; création d'un administrateur permanent |
| 3 — Exploiter | Manuel | Inspecter la charge de travail, mettre à l'échelle (en tenant compte des bornes de réplicas 1/5 codées en dur), mettre à jour la version, gérer les secrets, accéder à la base |
| 4 — Observer | Manuel | Interroger Cloud Logging ; examiner les métriques Cloud Monitoring et le test de disponibilité |
| 5 — Dépanner | Manuel | Diagnostiquer les problèmes de pod, de base de données, de job d'initialisation, de planification, de récupération d'image et de nom d'hôte |
| 6 — Démanteler | Automatisé | Delete (Trash) supprime toutes les ressources du module |
