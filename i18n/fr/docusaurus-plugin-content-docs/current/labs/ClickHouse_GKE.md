---
title: "ClickHouse sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer ClickHouse sur GKE Autopilot dans votre propre projet Google Cloud — installation guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/ClickHouse_GKE.md @ ce7fdd13 sha256:3b3ea5f535dc -->

# ClickHouse sur GKE Autopilot — Guide de lab {#clickhouse-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/ClickHouse_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 30–60 minutes

ClickHouse est une base de données OLAP orientée colonne open-source (Apache-2.0) pour l'analytique en temps réel. Ce module la déploie en tant qu'**instance unique StatefulSet sur GKE Autopilot** — il s'agit du magasin d'événements obligatoire pour le module Plausible Analytics (`Plausible_GKE`) : le PostgreSQL de Plausible ne conserve que les comptes et la configuration, tandis que chaque événement analytique réside dans cette instance ClickHouse.

Ce lab vous guide à travers le déploiement du module, la connexion et l'interrogation de la base avec `clickhouse-client` et `curl` en utilisant le mot de passe de Secret Manager, les opérations de jour 2 qui comptent pour une base de données stateful (journaux, redémarrage, vérification de la persistance, épinglage de version), ainsi que la suppression. Pour obtenir la liste complète des services provisionnés et chaque paramètre de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/ClickHouse_GKE) — ce lab évite délibérément de dupliquer ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Récupérer le mot de passe ClickHouse généré automatiquement depuis Secret Manager et interroger le serveur via HTTP (`curl`) et avec le client natif `clickhouse-client`.
- Effectuer des opérations de jour 2 — lire les journaux, redémarrer le pod, prouver la persistance du PVC et comprendre l'épinglage de version.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tout autre paramètre du Guide de configuration — y compris les paramètres de dimensionnement et de version des tâches de jour 2 — est modifié par la suite avec **Update** (mettre à jour) sur la page du déploiement après avoir coché **Enable advanced mode** (activer le mode avancé), qui est accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises poultes n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **ClickHouse (GKE)** depuis la liste **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous possédez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id` et examinez les paramètres. Les valeurs par défaut sont judicieuses pour la production : un StatefulSet avec un PVC de 30 Go à `/var/lib/clickhouse` (`stateful_pvc_enabled = true` par défaut — inutile de le définir), une image épinglée `24.12-alpine` (`"latest"` est rejetée lors du plan), une base de données `plausible_events_db` et un utilisateur `plausible` initialisés, ainsi qu'un mode instance unique (`max_instance_count = 1`, appliqué lors du plan). Sur les projets soumis à un quota strict d'adresses IP statiques globales externes, lorsque le seul consommateur est interne au cluster (Plausible dans le même cluster), définissez `service_type = "ClusterIP"`, `reserve_static_ip = false` et `enable_custom_domain = false` afin que la base de données ne consomme aucune adresse IP externe statique globale. Cliquez sur **Deploy Module** (déployer le module), examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (soumettre) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme met l'image `clickhouse/clickhouse-server` en miroir dans Artifact Registry, génère le mot de passe de l'utilisateur ClickHouse dans Secret Manager et lance le StatefulSet. Il n'y a pas de job d'initialisation de base de données — l'image initialise elle-même la base de données et l'utilisateur lors du premier démarrage du répertoire de données vide. Sur un cluster Autopilot neuf, prévoyez jusqu'à **environ 10 minutes** avant que le pod ne soit Ready (approvisionnement du nœud + attachement du PVC + récupération de l'image ; la sonde de vivacité est dimensionnée exactement pour cela).

3. Connectez-vous au cluster et découvrez les ressources à l'aide de filtres agnostiques quant aux noms :

   ```bash
   gcloud container clusters list --project "$PROJECT"
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   kubectl get statefulset,pvc,svc -A | grep clickhouse
   NS=$(kubectl get ns -o name | grep clickhouse | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all,pvc -n "$NS"
   ```

   Confirmez que le StatefulSet affiche `1/1`, que le PVC est `Bound` et que la passerelle (Gateway) possède une adresse (`kubectl get gateway -n "$NS"`).

---

## Tâche 2 — Se connecter et interroger [Manual] {#task-2--connect--query-manual}

1. Récupérez les éléments de connexion — l'adresse et le mot de passe généré automatiquement depuis Secret Manager :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"

   gcloud secrets list --project "$PROJECT" --filter="name~clickhouse-password"
   CH_SECRET=$(gcloud secrets list --project "$PROJECT" \
     --filter="name~clickhouse-password" --format="value(name)" --limit=1)
   CH_PASS=$(gcloud secrets versions access latest --secret="$CH_SECRET" --project "$PROJECT")
   echo "Endpoint: $URL"
   ```

   Un nouveau certificat peut prendre jusqu'une heure. D'ici là, `https` ne répond pas ; utilisez `kubectl port-forward` vers le Service si vous ne souhaitez pas attendre.

2. Vérifiez la vivacité et l'authentification via HTTP :

   ```bash
   curl -s "$URL/ping"            # expect: Ok.
   curl -s "$URL/ping" | wc -c    # expect: non-zero (a 200 with an empty body is a failure)
   echo "SELECT version()" | curl -s "$URL/" --user "plausible:$CH_PASS" --data-binary @-
   echo "SHOW DATABASES" | curl -s "$URL/" --user "plausible:$CH_PASS" --data-binary @-
   ```

   Vérifiez le **corps** (body) de la réponse, et pas seulement le code d'état — `/ping` doit renvoyer la valeur littérale `Ok.`, et le décompte `wc -c` doit être différent de zéro (un code 200 avec `content-length: 0` est un mode d'échec réel). `SHOW DATABASES` doit lister `plausible_events_db` — la base de données que l'image a initialisée au premier démarrage. Un mauvais mot de passe renvoie une erreur d'authentification (code 516) : l'endpoint n'est jamais ouvert, car le module génère et injecte toujours `CLICKHOUSE_PASSWORD`.

3. Interrogez avec le client natif (intégré dans l'image — aucune installation locale requise) :

   ```bash
   POD=$(kubectl get pods -n "$NS" -o name | grep clickhouse | head -1 | cut -d/ -f2)
   kubectl exec -n "$NS" -it "$POD" -- \
     clickhouse-client --user plausible --password "$CH_PASS" \
     --query "SELECT currentUser(), version()"
   ```

4. Créez une table et insérez une ligne — cela sert également de marqueur de persistance pour la tâche 3 (l'utilisateur initialisé peut gérer les bases de données et les tables car le module définit `CLICKHOUSE_DEFAULT_ACCESS_MANAGEMENT=1`) :

   ```bash
   cat <<'SQL' | curl -s "$URL/" --user "plausible:$CH_PASS" --data-binary @-
   CREATE TABLE IF NOT EXISTS plausible_events_db.lab_check
     (id UInt32, note String, ts DateTime DEFAULT now())
     ENGINE = MergeTree ORDER BY id
   SQL

   echo "INSERT INTO plausible_events_db.lab_check (id, note) VALUES (1, 'survives-restart')" \
     | curl -s "$URL/" --user "plausible:$CH_PASS" --data-binary @-

   echo "SELECT * FROM plausible_events_db.lab_check" \
     | curl -s "$URL/" --user "plausible:$CH_PASS" --data-binary @-
   ```

---

## Tâche 3 — Opérer et maintenir en fonctionnement (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Journaux (Logs)** — les journaux du serveur ClickHouse affluent vers stdout et Cloud Logging :

   ```bash
   kubectl logs -n "$NS" "$POD" --tail=50
   gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NS"'"' \
     --project "$PROJECT" --limit 20
   ```

2. **Redémarrage et vérification de la persistance du PVC** — supprimez le pod ; le StatefulSet le recrée sur le **même** PVC, la ligne de la tâche 2 doit donc subsister :

   ```bash
   kubectl delete pod -n "$NS" "$POD"
   kubectl get pods -n "$NS" -w        # wait for 1/1 Running (Ctrl-C to stop)

   echo "SELECT * FROM plausible_events_db.lab_check" \
     | curl -s "$URL/" --user "plausible:$CH_PASS" --data-binary @-
   # expect: 1  survives-restart  <timestamp>
   ```

   C'est la propriété pour laquelle tout le module existe : les événements analytiques survivent aux redémarrages, aux mises à jour et aux expulsations de nœuds. Perdre le PVC — et non le pod — est ce qui entraîne la perte de données. Vérifiez également l'espace disque disponible pendant que vous y êtes (les fusionnements en arrière-plan nécessitent temporairement de l'espace supplémentaire) :

   ```bash
   kubectl exec -n "$NS" "$POD" -- df -h /var/lib/clickhouse
   ```

3. **Épinglage de version** — vérifiez ce qui s'exécute réellement par rapport à ce qui a été configuré :

   ```bash
   echo "SELECT version()" | curl -s "$URL/" --user "plausible:$CH_PASS" --data-binary @-
   kubectl get statefulset -n "$NS" -o jsonpath='{.items[0].spec.template.spec.containers[0].image}'; echo
   ```

   Le tag de l'image correspond à `application_version`, qui utilise par défaut le tag stable connu et épinglé par Plausible `24.12-alpine` — et `"latest"` est rejeté lors du plan, car la version CE de Plausible épingle la version de ClickHouse et des versions non testées ont par le passé cassé cette compatibilité en amont (plausible/analytics#3855). Pour changer de version, définissez un tag explicite dans la plateforme RAD et cliquez sur **Update** — traitez cette action comme une modification à valider par rapport à votre version de Plausible, et non comme une mise à jour de routine. Ne modifiez pas l'image avec `kubectl edit` ; le module gère la spécification de la charge de travail et la rétablirait lors du apply suivant.

4. **Passation à Plausible** — les sorties (outputs) du déploiement correspondent exactement à ce que `Plausible_GKE` consomme : `clickhouse_internal_endpoint` (préféré, même cluster) ou `clickhouse_endpoint` en tant que `clickhouse_url`, et `clickhouse_password_secret_id` en tant que `clickhouse_password_secret`. Déployez ClickHouse en premier, Plausible en second — les migrations de Plausible créent le schéma des événements dans `plausible_events_db`.

5. **Nettoyage optionnel de la table de lab :**

   ```bash
   echo "DROP TABLE plausible_events_db.lab_check" \
     | curl -s "$URL/" --user "plausible:$CH_PASS" --data-binary @-
   ```

---

## Tâche 4 — Supprimer [Automated] {#task-4--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud. La suppression efface tout ce que le module a créé — le StatefulSet, l'espace de noms, **le PVC et toutes les données d'événements**, le secret de mot de passe dans Secret Manager ainsi que les images mises en miroir dans Artifact Registry. Si un déploiement Plausible consomme cette instance, détruisez ou redirigez Plausible au préalable — son historique d'événements réside ici. Les ressources possédées par **Services_GCP** (le VPC, le cluster GKE, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Instance unique ClickHouse StatefulSet avec un PVC de 30 Go, une passerelle avec HTTPS en amont et un mot de passe géré par Secret Manager |
| 2 — Se connecter et interroger | Manual | Test ping, authentification et requêtes via `curl` et `clickhouse-client` en utilisant le mot de passe Secret Manager ; création d'une ligne marqueur |
| 3 — Opérer | Manual | Lecture des journaux, redémarrage du pod, preuve que la ligne marqueur subsiste (persistance du PVC), vérification de l'épinglage de version 24.12-alpine |
| 4 — Supprimer | Automated | Delete (Corbeille) supprime toutes les ressources du module, y compris le PVC et ses données |
