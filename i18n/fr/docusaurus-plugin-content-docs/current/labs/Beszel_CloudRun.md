---
title: "Beszel sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer Beszel sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Beszel_CloudRun.md @ 2ea88681 sha256:d7d7573085aa -->

# Beszel sur Cloud Run — Guide de lab {#beszel-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Beszel_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 90 minutes

Beszel est un hub de surveillance de serveur open-source et léger — métriques de ressources historiques, statistiques de conteneurs Docker et alertes configurables, construit sur PocketBase avec une base de données SQLite intégrée. Ce lab vous guide à travers le cycle de vie opérationnel complet du module **Beszel sur Cloud Run** sur Google Cloud : le déployer, y accéder et le vérifier, l'exploiter au quotidien, l'observer, diagnostiquer les problèmes courants et le supprimer.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Beszel. Pour obtenir la liste complète des services approvisionnés et chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Beszel_CloudRun) — ce lab omet délibérément ces détails pour rester précis au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au hub en cours d'exécution et le vérifier, puis vous connecter en tant qu'administrateur.
- Effectuer des opérations de niveau 2 (day-2) — inspecter, mettre à jour et gérer le bucket de données monté via FUSE.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, l'Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir un code de vérification** (**Get verification code**), exécutez les commandes affichées en tant que Propriétaire du projet, puis cliquez sur **Vérifier** (**Verify**)) et d'attribuer le rôle **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de niveau 2 — sont modifiés ultérieurement à l'aide de **Mettre à jour** (**Update**) sur la page du déploiement après avoir coché **Activer le mode avancé** (**Enable advanced mode**), qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Catalogue de solutions → Modules RAD** (**Solutions → Solution Catalog → RAD modules**) dans la navigation supérieure de la plateforme RAD, ouvrez **Beszel (Cloud Run)** dans la liste des **Modules de plateforme** (**Platform Modules**) pour lancer la configuration, choisissez **Formulaire de configuration** (**Configuration Form**) sous *Comment souhaitez-vous configurer ce déploiement ?* (*How would you like to configure this deployment?*) (le formulaire s'ouvre sur l'**Assistant conversationnel** (**Conversational Assistant**) si vous possédez des crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Configurez uniquement ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Beszel_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Déployer le module** (**Deploy Module**), examinez le coût estimé dans la boîte de dialogue **Confirmation du déploiement** (**Deployment Confirmation**) lorsqu'elle apparaît et cliquez sur **Soumettre** (**Submit**) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirmer** (**Confirm**)), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme provisionne le service Cloud Run (un unique conteneur Go sur le port 8090), un bucket de données Cloud Storage dédié monté via FUSE à l'emplacement `/beszel_data` (qui contient la base de données SQLite intégrée et tout l'historique de surveillance), et met en miroir l'image Beszel dans l'Artifact Registry. **Aucun Cloud SQL, Redis ou job d'initialisation n'est créé** — Beszel est autonome, le déploiement est donc rapide (généralement **10 à 20 minutes**).

3. Une fois l'opération terminée, recherchez les ressources à l'aide de filtres agnostiques quant au nom (afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~beszel" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que le hub est sain. Le chemin de santé de Beszel est `/api/health`, un point de terminaison public et non authentifié qui renvoie le code HTTP 200 une fois que le hub est prêt (le premier démarrage crée le schéma SQLite, prévoyez donc jusqu'à une minute sur un nouveau déploiement) :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"
   ```

2. Lisez le mot de passe administrateur généré (le nom du secret correspond également à la sortie de déploiement `admin_password_secret`) :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~beszel AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Ouvrez `$SERVICE_URL` dans un navigateur et connectez-vous avec l'e-mail provenant de `admin_email` (par défaut `admin@example.com`) et ce mot de passe, puis modifiez le mot de passe. Le compte réside dans la base de données SQLite sur le bucket de données ; le secret conserve l'ancienne valeur.

3. Après vous être connecté, ajoutez un système à surveiller : le hub affiche la commande d'installation de l'agent et sa clé publique. Installez l'agent Beszel sur une machine que vous souhaitez surveiller et confirmez qu'il commence à envoyer ses rapports vers l'URL du hub. Notez que `ingress_settings = "all"` (la valeur par défaut) est ce qui permet aux agents distants d'atteindre le hub — conservez ce paramètre sauf si tous les agents se trouvent à l'intérieur du VPC.

---

## Tâche 3 — Exploiter et maintenir en service (niveau 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **La mise à échelle est délibérément figée.** Beszel exécute `min_instance_count = 1` et `max_instance_count = 1` — une seule instance chaude, un seul writer SQLite. **N'augmentez pas `max_instance_count`** : plusieurs instances s'exécutant simultanément sur la base de données partagée montée via FUSE risqueraient de provoquer des conflits de verrouillage et de la corruption. Toute modification est un changement de configuration effectué via **Mettre à jour** (**Update**) sur la page des détails du déploiement, et non une modification manuelle via `gcloud` (une modification manuelle serait annulée lors du apply suivant).

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version via **Mettre à jour** (**Update**) sur la page des détails du déploiement ; la nouvelle image est mise en miroir et une nouvelle révision est déployée. Beszel migre automatiquement sa base de données intégrée lors d'une mise à niveau. Épinglez un tag explicite plutôt que `latest` pour contrôler le moment où cela se produit.

4. **Inspecter l'état qui compte — le bucket de données.** Le bucket *est* la base de données (fichier SQLite, configuration, historique des métriques) :

   ```bash
   gcloud storage buckets list --project="$PROJECT" --filter="name~beszel"
   BUCKET=$(gcloud storage buckets list --project="$PROJECT" \
     --filter="name~beszel" --format="value(name)" --limit=1)
   gcloud storage ls "gs://$BUCKET/"
   ```

   Il n'y a pas de session Cloud SQL à ouvrir dans ce lab — toute la persistance réside dans ce bucket. Traitez-le comme des données de production : ne le supprimez jamais et ne le videz jamais tant que le déploiement existe.

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'Explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'Explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (doit rester stable à 1) et l'utilisation du processeur et de la mémoire. Le module provisionne également un **test de disponibilité** (uptime check) ; confirmez qu'il est au vert sous Surveillance → Tests de disponibilité (Monitoring → Uptime checks), et examinez Alertes → Politiques (Alerting → Policies). (Note : cette surveillance GCP observe le *hub* ; Beszel lui-même surveille les machines sur lesquelles ses agents s'exécutent.)

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Beszel.

- **Révision non saine / le service ne répond pas :** la sonde de vivacité cible `/api/health` avec une fenêtre de nouvelle tentative qui couvre la création du schéma au premier démarrage. Inspectez la dernière révision et ses journaux avant de conclure que le service a échoué :
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **L'état ne persiste pas / l'historique a disparu après un redéploiement :** vérifiez que l'environnement d'exécution est `gen2` (requis pour le montage GCS FUSE `/beszel_data`) et que le bucket de données existe et est monté sur la révision en cours d'exécution (`gcloud run services describe "$SERVICE" --format=json` et vérifiez les volumes).
- **Les agents ne peuvent pas envoyer leurs rapports :** confirmez `ingress_settings = "all"` et que l'IAP est **désactivé** — l'IAP bloque toutes les requêtes non authentifiées, y compris l'envoi de métriques par des agents depuis des machines qui ne peuvent pas présenter une identité Google.
- **Base de données verrouillée / erreurs 500 intermittentes :** vérifiez le nombre d'instances. Si `max_instance_count` a été augmenté au-dessus de 1, deux writers se disputent un seul fichier SQLite — remettez cette valeur à 1 immédiatement.
- **Échec de récupération de l'image :** le module met en miroir l'image Beszel amont dans l'Artifact Registry (`enable_image_mirroring = true`) ; examinez l'historique de Cloud Build pour le journal de l'étape de mise en miroir et confirmez que le tag existe en amont.
- **403 / erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution (il a besoin d'un accès au bucket de données pour le montage FUSE).

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du Guide de configuration pour connaître les spécificités liées à certains paramètres.

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Déploiements** (**Deployments**), ouvrez le déploiement et cliquez sur l'icône de la **Corbeille** (**Trash**) (**Supprimer** (**Delete**)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purger** (**Purge**) (depuis la même boîte de dialogue **Supprimer** (**Delete**)) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette opération supprime tout ce que le module a créé — le service Cloud Run, le bucket de données Cloud Storage (qui **est** la base de données SQLite — tout l'historique de surveillance et le compte admin sont supprimés avec lui) et les images miroir de l'Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le registre partagé) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module provisionne Cloud Run (port 8090), un bucket de données GCS FUSE et met en miroir l'image — pas de BDD, pas de Redis |
| 2 — Accéder et vérifier | Manual | `/api/health` renvoie 200 ; connectez-vous avec `admin_email` et le mot de passe de Secret Manager, puis connectez un agent |
| 3 — Exploiter | Manual | Inspecter les révisions, respecter l'instance unique, mettre à jour la version, inspecter le bucket de données |
| 4 — Observer | Manual | Interroger Cloud Logging ; examiner les métriques de Cloud Monitoring et le test de disponibilité |
| 5 — Dépanner | Manual | Diagnostiquer la révision, la persistance FUSE, l'ingress des agents, le verrouillage SQLite, le miroir et les problèmes IAM |
| 6 — Supprimer | Automated | Supprimer (Corbeille) supprime toutes les ressources du module, y compris le bucket de données |
