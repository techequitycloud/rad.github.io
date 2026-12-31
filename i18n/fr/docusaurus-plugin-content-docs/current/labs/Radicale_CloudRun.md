---
title: "Radicale on Cloud Run — Guide de lab"
description: "Lab pratique : déployer Radicale sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/Radicale_CloudRun.md @ 2ea88681 sha256:e1520af7865e -->

# Radicale on Cloud Run — Guide de lab {#radicale-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Radicale_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** 30 à 60 minutes

Radicale est un serveur CalDAV/CardDAV open source et auto-hébergé pour la synchronisation des calendriers et des contacts. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **Radicale on Cloud Run** sur Google Cloud : le déployer, y accéder et le vérifier, l'exploiter au quotidien, l'observer, diagnostiquer les problèmes courants et le supprimer.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Radicale. Pour la liste complète des services provisionnés et chaque paramètre de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Radicale_CloudRun) — ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution et le vérifier, récupérer le secret d'administration généré et connecter un client CalDAV/CardDAV.
- Comprendre quelles NOUVELLES collections un client standard peut créer sur Cloud Run (un calendrier avec `MKCALENDAR` : oui ; tout élément avec `MKCOL` et un corps : non) et d'où proviennent les valeurs par défaut pré-injectées.
- Effectuer des opérations de jour 2 : inspecter, mettre à l'échelle et mettre à jour.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir le code de vérification** (**Get verification code**), exécutez les commandes affichées en tant que Propriétaire du projet, puis **Vérifier** (**Verify**)) et d'attribuer le rôle **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de jour 2 — se modifient ensuite via **Mettre à jour** (**Update**) sur la page du déploiement après avoir coché **Activer le mode avancé** (**Enable advanced mode**), accessible à tout compte tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- (Facultatif) Un client CalDAV/CardDAV pour vérifier la synchronisation de bout en bout — par exemple Thunderbird, Apple Calendar/Contacts ou DAVx5.

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automatisé] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Catalogue des solutions → Modules RAD**, puis ouvrez **Radicale (Cloud Run)** dans la liste des **Modules de plateforme**, choisissez **Formulaire de configuration** sous *Comment souhaitez-vous configurer ce déploiement ?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous détenez des crédits achetés ou êtes partenaire ou administrateur), définissez `project_id`, et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Radicale_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. **Définissez explicitement `application_display_name = "Radicale"`** — la valeur par défaut actuelle du module hérite d'une valeur obsolète provenant de sa source de clonage (consultez la section Pièges (Pitfalls) du Guide de configuration). Cliquez sur **Déployer le module** (**Deploy Module**), examinez le coût estimé dans la boîte de dialogue de **Confirmation du déploiement** (**Deployment Confirmation**) lorsqu'elle apparaît, puis cliquez sur **Soumettre** (**Submit**) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirmer** (**Confirm**)), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme provisionne le service Cloud Run, un bucket GCS `storage` monté sur `/var/lib/radicale`, un secret Secret Manager contenant un `ADMIN_PASSWORD` généré, et exécute le job d'initialisation `seed-default-collections` qui écrit un calendrier et un carnet d'adresses par défaut sur le volume de stockage. Les premiers déploiements prennent généralement **5 à 10 minutes** — beaucoup plus rapidement que les modules s'appuyant sur une base de données, puisqu'il n'y a pas d'instance Cloud SQL à provisionner.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques par nom :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~radicale" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manuel] {#task-2--access--verify-manual}

1. Confirmez que le service est sain et opérationnel (attendez-vous à une redirection `302` vers l'interface web, car `/` n'est pas authentifié par conception) :

   ```bash
   curl -s "$SERVICE_URL/" -o /dev/null -w '%{http_code}\n'   # expect 302
   ```

2. Radicale est livré **sans compte administrateur par défaut intégré** — récupérez le secret généré depuis Secret Manager :

   ```bash
   SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~radicale-admin-password" \
     --format="value(name)" --limit=1)
   ADMIN_PASSWORD=$(gcloud secrets versions access latest --secret="$SECRET" --project="$PROJECT")
   echo "Username: admin"
   echo "Password: $ADMIN_PASSWORD"
   ```

3. Confirmez que l'accès authentifié fonctionne avec un appel `PROPFIND` vers le principal de l'administrateur (attendez-vous à `207 Multi-Status`) :

   ```bash
   curl -s -u "admin:$ADMIN_PASSWORD" -X PROPFIND "$SERVICE_URL/admin/" \
     -H "Depth: 1" -o /dev/null -w '%{http_code}\n'
   ```

4. Connectez un client CalDAV/CardDAV (Thunderbird, Apple Calendar, DAVx5) à `$SERVICE_URL/admin/` en utilisant le nom d'utilisateur `admin` et le mot de passe récupéré. Vous devriez voir les éléments **Default Calendar** et **Default Address Book** pré-injectés — ceux-ci ont été créés automatiquement par le job `seed-default-collections` au moment du déploiement (consultez la Tâche 5 pour comprendre pourquoi ce job existe).

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions :**

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mise à l'échelle (Scale)** — `max_instance_count` est fixé à `1` et ne doit **pas** être augmenté : le backend de stockage de Radicale n'est pas conçu pour un accès concurrent multi-instance. `min_instance_count` peut être augmenté jusqu'à `1` via le flux **Mettre à jour** (**Update**) de la plateforme RAD si vous souhaitez éviter les démarrages à froid (cold starts), au prix d'une instance toujours active.

3. **Mettre à jour le tag de version de l'application** via le flux **Mettre à jour** (**Update**) de la plateforme RAD. N'oubliez pas : les tags du registre de conteneurs de Radicale n'ont **pas de préfixe `v`** (par exemple `3.7.7`, et non `v3.7.7`).

4. **Gérer les secrets :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~radicale"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"
   ```

5. **Inspecter le bucket de stockage** contenant chaque collection :

   ```bash
   BUCKET=$(gcloud storage buckets list --project="$PROJECT" --filter="name~radicale" \
     --format="value(name)" --limit=1)
   gcloud storage ls "gs://$BUCKET/collections/collection-root/admin/"
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs) :**

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence, le nombre d'instances et l'utilisation du processeur et de la mémoire. Le module peut provisionner un **test de disponibilité** (uptime check, désactivé par défaut) ; s'il est activé, confirmez qu'il est au vert dans Surveillance (Monitoring) → Tests de disponibilité (Uptime checks).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses logs. La sonde de vivacité cible `/`.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Le job `seed-default-collections` a échoué, ou aucun calendrier par défaut n'apparaît :**
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-seed-default-collections" --project="$PROJECT" --region="$REGION"
  ```
  Confirmez que le bucket GCS `storage` existe et que l'exécution du job a réussi.

- **Un client CalDAV/CardDAV (ou l'interface web de Radicale) ne parvient pas à créer un NOUVEAU calendrier et renvoie une erreur générique, "Bad Request" ou similaire.** C'est un **comportement attendu sur Cloud Run, et non un bug de votre client.** La création d'une nouvelle collection nécessite la méthode WebDAV `MKCOL`, et le frontal Cloud Run de Google (GFE) rejette `MKCOL` en périphérie (edge) — la requête n'atteint jamais le conteneur Radicale. Confirmez avec :
  ```bash
  curl -s -u "admin:$ADMIN_PASSWORD" -X MKCOL -H 'Content-Type: application/xml' \
    --data '<?xml version="1.0"?><D:mkcol xmlns:D="DAV:"><D:set><D:prop><D:resourcetype><D:collection/></D:resourcetype></D:prop></D:set></D:mkcol>' \
    "$SERVICE_URL/admin/a-new-calendar/" -o /dev/null -w '%{http_code}\n'
  # expect a Google frontend error (400), NOT a Radicale response. It is the request BODY that the
  # frontend refuses: the same MKCOL without a body reaches Radicale (which answers 403).
  ```
  Un client qui crée un calendrier avec `MKCALENDAR` réussit (`201`), depuis le 2026-12-26.
  Pour `MKCOL`, vous ne pouvez pas contourner ce problème côté client, et Cloud Run ne dispose pas d'accès shell pour une correction manuelle. Utilisez le calendrier/carnet d'adresses par défaut pré-injecté, ajoutez une entrée `initialization_jobs` personnalisée pour injecter d'autres collections au moment du déploiement, ou basculez vers `Radicale_GKE`, dont le service LoadBalancer ne présente pas cette restriction.

- **401 Unauthorized sur chaque requête, même avec un identifiant semblant correct :** vérifiez à nouveau que vous avez récupéré le *courant* `ADMIN_PASSWORD` depuis Secret Manager — la valeur ne se régénère que lorsque le secret lui-même change, mais un mot de passe obsolète copié manuellement ne correspondra pas. Confirmez également que vous utilisez `admin` (ou votre `ADMIN_USERNAME` configuré), et non une adresse e-mail — l'authentification htpasswd de Radicale attend un simple nom d'utilisateur.

- **Erreurs 403 / de permission :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Supprimer [Automatisé] {#task-6--tear-down-automated}

Sur la page **Déploiements** (**Deployments**), ouvrez le déploiement et cliquez sur l'icône de la **Corbeille** (**Delete**). La suppression exécute `terraform destroy` et est irréversible. Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer, utilisez plutôt **Purge** (depuis la même boîte de dialogue **Supprimer** (**Delete**)) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud. Cette action supprime tout ce que le module a créé — le service Cloud Run, le bucket GCS `storage` (ainsi que chaque calendrier/carnet d'adresses qu'il contenait), les secrets Secret Manager et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module provisionne Cloud Run, un bucket de stockage GCS, un secret administrateur généré et exécute le job d'injection de la collection par défaut |
| 2 — Accéder et vérifier | Manuel | 302 sur `/` ; récupération du mot de passe administrateur généré ; connexion d'un client CalDAV/CardDAV et affichage des éléments par défaut pré-injectés |
| 3 — Exploiter | Manuel | Inspection des révisions, compréhension de la limite de mise à l'échelle `max=1`, mise à jour de la version, inspection du stockage |
| 4 — Observer | Manuel | Interrogation de Cloud Logging ; examen des métriques de Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manuel | Diagnostic de la révision, du job d'injection, de MKCOL/Cloud-Run-edge et des problèmes d'authentification |
| 6 — Supprimer | Automatisé | La suppression (corbeille) retire toutes les ressources du module, y compris chaque collection stockée |
