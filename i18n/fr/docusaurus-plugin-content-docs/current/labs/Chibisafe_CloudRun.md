---
title: "Chibisafe sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez Chibisafe sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Chibisafe_CloudRun.md @ ce7fdd13 sha256:e8f7ccedfe82 -->

# Chibisafe sur Cloud Run — Guide de lab {#chibisafe-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Chibisafe_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45–90 minutes

Chibisafe est un outil d'hébergement de fichiers et d'images auto-hébergé avec glisser-déposer, albums et API publique. Ce module déploie la **pile Chibisafe complète** — le backend chibisafe-server, l'interface web Next.js et un proxy inverse Caddy, regroupés dans une seule image personnalisée et à l'écoute sur le port 8000 — en tant que service Cloud Run v2 unique sans base de données externe : SQLite, les fichiers téléversés et les journaux résident tous dans un seul compartiment Cloud Storage monté via GCS Fuse. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Chibisafe sur Cloud Run** : déploiement, accès et vérification, exploitation au jour le jour, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Chibisafe. Pour obtenir la liste complète des services provisionnés et chaque paramètre de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Chibisafe_CloudRun) — ce lab évite délibérément de dupliquer ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder à l'interface web de Chibisafe et vérifier le service via son point de terminaison de santé.
- Effectuer des opérations de jour 2 — inspecter les révisions, gérer le secret administrateur optionnel et comprendre pourquoi le service est épinglé à une seule instance.
- Inspecter l'état de SQLite, des fichiers téléversés et des journaux sur le volume stocké dans Cloud Storage.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du locataire et la région). Tout autre paramètre du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifie ensuite via **Update** (Mettre à jour) sur la page du déploiement après avoir coché **Enable advanced mode** (Activer le mode avancé), qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Solution Catalog → RAD modules**, puis ouvrez **Chibisafe (Cloud Run)** dans la liste **Platform Modules**, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous détenez des crédits achetés ou êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Chibisafe_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît, puis cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme compile et pousse l'image personnalisée chibisafe-server (épinglée à `v6.7.0` sauf si vous définissez une version spécifique), provisionne le service Cloud Run v2 et provisionne toujours un compartiment Cloud Storage `storage` monté à l'emplacement `/data` via GCS Fuse. Aucune instance Cloud SQL n'est créée — `database_type` est figé à `NONE`. Un secret de mot de passe administrateur aléatoire est également créé dans Secret Manager (`enable_api_key = true`, par défaut). Il n'y a pas de base de données à provisionner, de sorte que les premiers déploiements prennent généralement **10 à 20 minutes** (le build de l'image personnalisée domine).

3. Une fois l'opération terminée, découvrez les ressources avec des filtres agnostiques quant au nom (afin que les commandes continuent de fonctionner quel que soit le suffixe de déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~chibisafe" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que le service est sain. À l'intérieur du conteneur, Caddy achemine `/api/*` (et la référence OpenAPI `/docs`) vers le backend, sert les fichiers téléversés par leur nom et envoie tout le reste à l'interface web. Le point de terminaison de santé sollicite à la fois le proxy et le backend :

   ```bash
   curl -s "$SERVICE_URL/api/health"   # expect HTTP 200, {"status":"yes"}
   curl -s -o /dev/null -w '%{http_code}\n' "$SERVICE_URL/"   # expect 200 — the Chibisafe web UI (HTML)
   ```

2. Ouvrez `$SERVICE_URL` dans un navigateur — l'interface web de Chibisafe se charge (tableau de bord, connexion, fichiers téléversés, albums). L'API REST se trouve à `$SERVICE_URL/api` (la sortie `api_url` du module), qui est la cible des clients de style ShareX.

3. **Connectez-vous en tant qu'administrateur.** Le compte propriétaire est `admin`. Son mot de passe est généré (`enable_api_key = true`, par défaut) et conservé dans Secret Manager. Lisez-le, connectez-vous au tableau de bord et modifiez-le sur place si vous le souhaitez :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~chibisafe AND name~api-key"
   gcloud secrets versions access latest --secret=<api-key-secret-name> --project="$PROJECT"
   ```

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et la plus saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Ne pas mettre à l'échelle au-delà d'une seule instance.** `min_instance_count = max_instance_count
   = 1` par défaut et il s'agit d'une exigence stricte, et non d'une valeur par défaut modifiable : Chibisafe est une application SQLite à écriture unique partageant un point de montage GCS Fuse unique, et la sémantique de verrouillage de fichiers POSIX de GCS Fuse est plus faible qu'un véritable système de fichiers. Un deuxième écrivain simultané risque de corrompre la base de données SQLite. Si vous avez besoin d'un stockage durable et évolutif en toute sécurité, utilisez plutôt `Chibisafe_GKE` (PVC bloc).

3. **Mettez à jour la version de l'application** en modifiant le paramètre `application_version` dans la plateforme RAD et en l'appliquant via **Update** ; l'image est recompilée avec l'argument de build `CHIBISAFE_VERSION` épinglé et une nouvelle révision est déployée.

4. **Gérez le secret administrateur optionnel :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~chibisafe"
   ```

5. **Inspectez directement l'état stocké** — il n'y a pas de client de base de données auquel se connecter ; SQLite, les fichiers téléversés et les journaux résident sur le compartiment monté :

   ```bash
   BUCKET=$(gcloud storage buckets list --project="$PROJECT" --filter="name~chibisafe" --format="value(name)" --limit=1)
   gcloud storage ls "gs://${BUCKET}/database" "gs://${BUCKET}/uploads" "gs://${BUCKET}/logs"
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre de requêtes, la latence des requêtes, le nombre d'instances et l'utilisation du processeur / de la mémoire (attendez-vous à une seule instance plate en utilisation normale). Un test de disponibilité (uptime check) est disponible mais **désactivé par défaut** (`uptime_check_config.enabled = false`) — activez-le une fois que vous disposez d'une URL publique stable, puis confirmez qu'il passe au vert sous Monitoring → Uptime checks.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Chibisafe.

- **Révision non saine / boucle de redémarrage (restart loop) :** les sondes de démarrage et de vivacité ciblent par défaut `/api/health`, qui passe par Caddy vers le backend et renvoie littéralement un code 200 `{"status":"yes"}`. Laissez-les ainsi — `/` est servi par l'interface web et ne sollicite pas le backend. Le conteneur exécute le backend, l'interface web et Caddy sous un même superviseur qui s'arrête si l'un d'eux meurt, de sorte qu'un plantage dans n'importe quel processus apparaît comme un redémarrage ; les journaux indiquent lequel. Si vous avez remplacé `startup_probe` / `liveness_probe`, rétablissez le chemin à `/api/health`.
- **Les transferts (uploads) supérieurs à 32 Mio échouent :** Cloud Run limite les corps de requêtes HTTP/1 à 32 Mio, tandis que la taille de bloc de transfert par défaut de Chibisafe est supérieure (~81 Mo). Réduisez **Chunk Size** dans les paramètres du tableau de bord à une valeur inférieure à 32 Mio.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Les transferts ou la base de données semblent se réinitialiser ou se corrompre :** la sémantique de verrouillage de fichiers POSIX de GCS Fuse n'est pas totalement sûre pour des écritures SQLite soutenues/concurrentes. Confirmez que `max_instance_count = 1` n'a pas été modifié et considérez cette variante Cloud Run comme adaptée à un usage léger / à faible trafic — passez à `Chibisafe_GKE` (PVC bloc) pour des charges de travail plus lourdes ou de production.
- **Service injoignable malgré des contrôles de santé réussis :** confirmez `ingress_settings = "all"` (public) — ce module a été par le passé pris dans un bug général de la flotte qui a défini par défaut l'accès de certains modules à `internal` ; la valeur par défaut actuelle du code source est correctement `all`, mais vérifiez votre configuration déployée.
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution.
- **Échec de la compilation de l'image (build) :** consultez l'historique de Cloud Build pour voir le journal du build ayant échoué.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du Guide de configuration pour connaître les pièges spécifiques aux paramètres (y compris le risque lié au modèle de persistance, le compromis de sécurité `enable_api_key` et les variables inertes `startup_probe_config` / `health_check_config` / `enable_redis` / `enable_cloudsql_volume`).

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — le service Cloud Run, le compartiment de données Cloud Storage (base de données SQLite, fichiers téléversés et journaux) et le secret du mot de passe administrateur. Il n'y a pas de base de données Cloud SQL à supprimer — aucune n'a jamais été créée. Les ressources appartenant à **Services_GCP** (le VPC, Artifact Registry) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module compile l'image personnalisée et provisionne Cloud Run, un compartiment de données GCS (`/data` via GCS Fuse) et un secret de mot de passe administrateur — pas de Cloud SQL |
| 2 — Accéder et vérifier | Manual | Le contrôle de santé sur `/api/health` réussit ; l'interface web de Chibisafe se charge sur `/` ; connectez-vous en tant que `admin` avec le mot de passe généré |
| 3 — Exploiter | Manual | Inspecter les révisions, mettre à jour la version, gérer le secret administrateur, inspecter SQLite/fichiers téléversés/journaux sur le compartiment ; ne jamais dépasser 1 instance |
| 4 — Observer | Manual | Interroger Cloud Logging ; examiner les métriques de Cloud Monitoring et le test de disponibilité optionnel |
| 5 — Dépanner | Manual | Diagnostiquer les problèmes de chemin de sonde, de taille de transfert, de sécurité d'écriture GCS Fuse, d'accès, d'IAM et de build |
| 6 — Supprimer | Automated | La suppression (corbeille / Delete) supprime le service, le compartiment et le secret optionnel |
