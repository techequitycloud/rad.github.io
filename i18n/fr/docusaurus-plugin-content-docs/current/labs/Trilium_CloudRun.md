---
title: "Trilium sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer Trilium sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/Trilium_CloudRun.md @ ce7fdd13 sha256:561d284c3664 -->

# Trilium sur Cloud Run — Guide de lab {#trilium-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Trilium_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45–60 minutes

Trilium Notes (le fork TriliumNext, activement maintenu) est une application de prise de notes
hiérarchique et auto-hébergée, dotée d'une base de données SQLite intégrée. Ce lab
vous fait parcourir l'intégralité du cycle de vie opérationnel du module **Trilium on Cloud Run**
sur Google Cloud : le déployer, y accéder et le vérifier, l'exploiter au quotidien,
l'observer, diagnostiquer les problèmes courants et le démanteler.

Le lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google
Cloud**, et non sur les fonctionnalités du produit Trilium. Pour la liste complète des services
provisionnés et de chaque paramètre de configuration (organisés par groupe), consultez le
[Guide de configuration](https://docs.radmodules.dev/docs/modules/Trilium_CloudRun) —
ce lab ne reprend volontairement pas ce détail afin de rester exact dans le temps.

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder à l'application, vérifier son point de terminaison de santé et vous connecter avec le mot de passe généré.
- Effectuer des opérations post-déploiement (day-2) : inspecter le service, conserver un dimensionnement à instance unique et mettre à jour la version.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants, y compris le piège du chemin de la sonde de santé (health-probe-path).
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Artifact Registry et les comptes de service
  partagés dont dépend ce module). Vous n'avez pas besoin de le déployer
  vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà
  dans le projet cible et, sinon, le provisionne avant ce module (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Le rôle IAM **Project Owner** (ou équivalent) sur le projet.
- **Vous utilisez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet que RAD crée pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches du jour 2 — se modifient ensuite avec **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, ouvert à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez une fois ces variables shell ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Solution Catalog → RAD modules**, puis ouvrez **Trilium (Cloud Run)** dans la liste des **Platform Modules**, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id`, et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [guide de configuration](https://docs.radmodules.dev/docs/modules/Trilium_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**), ce qui ouvre la page de statut du déploiement avec les journaux en temps réel.

2. La plateforme construit une image wrapper légère par-dessus `triliumnext/trilium` (via Cloud Build), provisionne un data bucket Cloud Storage dédié monté sur `/home/node/trilium-data`, et déploie un service Cloud Run unique (port 8080, 1 vCPU / 1 GiB par défaut). Il n'y a **ni instance Cloud SQL ni Redis** — le magasin de documents de Trilium est entièrement constitué d'une base de données SQLite embarquée sur le volume monté. Les premiers déploiements prennent généralement **5 à 10 minutes** (la construction de l'image représente la majeure partie du temps ; il n'y a pas de base de données à attendre).

3. Découvrez le service déployé à l'aide de filtres agnostiques quant au nom :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~trilium" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que le service est sain. Trilium expose un point de terminaison de santé non authentifié — notez qu'il ne s'agit **pas** du chemin racine :

   ```bash
   curl -s "$SERVICE_URL/api/health-check"   # expect {"status":"ok"}
   curl -s -o /dev/null -w '%{http_code}\n' "$SERVICE_URL/"   # expect 302 (redirect to login)
   ```

2. Récupérez le mot de passe généré. Le module le conserve dans Secret Manager et le définit sur un nouveau site avant que celui-ci ne soit accessible. Trilium ne comporte qu'un seul utilisateur et aucun nom d'utilisateur :

   ```bash
   gcloud secrets versions access latest --project "$PROJECT" \
     --secret="$(gcloud secrets list --project "$PROJECT" --filter="name~trilium.*-admin-password" --format="value(name.basename())" --limit=1)"
   ```

   Ouvrez `$SERVICE_URL` dans un navigateur et connectez-vous avec ce mot de passe. Modifiez-le ensuite dans Trilium sous **Options → Password** ; le module ne le redéfinira plus jamais.

3. Vérifiez la persistance : créez une note, puis rechargez la page et confirmez qu'elle est toujours présente — tout réside dans le bucket Cloud Storage monté :

   ```bash
   gcloud storage buckets list --project="$PROJECT" --filter="name~trilium"
   ```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision
   immuable) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Ne procédez pas à une mise à l'échelle horizontale.** Le module fixe délibérément
   `min_instance_count = max_instance_count = 1` : la base de données SQLite intégrée ne prend
   pas en charge plusieurs écrivains — une seconde instance risque de corrompre `document.db`.
   Les modifications de ressources (`cpu_limit`, `memory_limit`) passent par **Update** sur la
   page de détails du déploiement, et non par un `gcloud run services update` manuel (une modification
   manuelle serait annulée lors de la prochaine application).

3. **Mettez à jour la version de l'application** en modifiant le paramètre de version via **Update**
   sur la page de détails du déploiement ; une nouvelle image est construite et une nouvelle révision est déployée.
   Trilium applique lui-même ses migrations de schéma au démarrage ; aucune étape de migration
   distincte n'est donc nécessaire.

4. **Il n'y a aucune session de base de données à ouvrir.** `database_type = "NONE"` — pas d'instance Cloud
   SQL, pas de job db-init, pas de mot de passe de base de données. Le seul état durable est
   le bucket de données.

5. **Sauvegardez les notes :**

   ```bash
   DATA_BUCKET=$(gcloud storage buckets list --project="$PROJECT" \
     --filter="name~trilium" --format="value(name)" --limit=1)
   gcloud storage cp -r "gs://$DATA_BUCKET" "gs://<your-backup-bucket>/trilium-$(date +%F)"
   ```

   Trilium dispose également de sa propre fonctionnalité d'export/sauvegarde intégrée (Menu → Export) pour
   exporter une seule note ou l'arborescence entière au format `.zip`, indépendamment de la copie
   du bucket au niveau de l'infrastructure ci-dessus.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre du Logs Explorer :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre
   de requêtes, la latence et l'utilisation du CPU / de la mémoire. Le module peut provisionner un
   **test de disponibilité** (uptime check) (lorsque `uptime_check_config.enabled = true` — la valeur par défaut est
   `false`) ciblant `/api/health-check` ; s'il est activé, vérifiez qu'il est au vert sous
   Monitoring → Uptime checks.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous risquez le plus de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Trilium.

- **La révision ne devient jamais Ready (prêt) :** vérifiez d'abord le chemin de la sonde. Si un `startup_probe`/`liveness_probe` personnalisé a été défini sur `/` au lieu de la valeur par défaut `/api/health-check`, la redirection 302 renvoyée fait échouer la plupart des tests de santé HTTP.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **L'application démarre mais les notes disparaissent après un redémarrage :** confirmez que le bucket de données est réellement monté et que ses `mount_options` incluent `uid=1000,gid=1000` — une inéquation de uid/gid amène gcsfuse à monter le répertoire avec le propriétaire root, sur lequel Trilium (exécuté en tant qu'uid 1000) ne peut pas écrire, et l'application échouerait complètement à démarrer plutôt que de perdre silencieusement des données — ce symptôme indique donc plutôt un bucket mal configuré ou erroné dans `gcs_volumes`.
- **Les notes ont disparu après un redémarrage et le mot de passe généré fonctionne à nouveau :** cela signifie que la base de données SQLite elle-même ne persiste pas, de sorte que chaque démarrage crée un nouveau site — confirmez que le montage du bucket a survécu à une mise à jour de révision (vérifiez `gcloud storage ls gs://<bucket>/` pour un fichier `document.db`).
- **Le build de l'image a échoué :** consultez l'historique de Cloud Build pour voir les logs du build en échec ; l'image est un wrapper léger autour de `triliumnext/trilium`.
- **Erreurs 403 / de permissions :** vérifiez les rôles IAM du compte de service d'exécution sur le bucket de données.

Consultez la section *Pièges de configuration* du guide de configuration pour connaître les subtilités propres à chaque paramètre (notamment le conseil de modifier le mot de passe généré après la première connexion).

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône **Trash**
(**Delete**). Delete exécute `terraform destroy` et est irréversible (l'enregistrement
du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD
ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état
Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des
enregistrements de RAD **sans** détruire les ressources cloud (RAD oublie simplement le
déploiement). Delete supprime tout ce que le module a créé — le service Cloud Run, le
bucket de données Cloud Storage (toutes les notes et pièces jointes) et les images
Artifact Registry. Copiez d'abord les notes (tâche 3, étape 5) si vous souhaitez les conserver.
Les ressources appartenant à **Services_GCP** (le VPC, Artifact Registry) sont gérées
séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module compile l'image et provisionne le service Cloud Run et le bucket de données (pas de BDD, pas de Redis) |
| 2 — Accéder et vérifier | Manuel | La sonde de santé (health check) répond sur `/api/health-check` ; connectez-vous avec le mot de passe généré ; vérifiez la persistance des notes |
| 3 — Exploiter | Manuel | Inspectez les révisions, conservez un dimensionnement à une seule réplique, mettez à jour la version, sauvegardez les notes |
| 4 — Observer | Manuel | Interrogez Cloud Logging ; consultez les métriques Cloud Monitoring et le test de disponibilité |
| 5 — Dépanner | Manuel | Diagnostiquez les problèmes de chemin de sonde (probe-path), de montage de stockage, de persistance et de build |
| 6 — Nettoyer | Automatisé | La suppression (Trash) supprime toutes les ressources du module, y compris le bucket de données |
