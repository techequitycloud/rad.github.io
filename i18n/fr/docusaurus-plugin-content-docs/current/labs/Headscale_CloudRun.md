---
title: "Headscale sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez Headscale sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Headscale_CloudRun.md @ 2ea88681 sha256:fd537cb0020a -->

# Headscale sur Cloud Run — Guide de lab {#headscale-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Headscale_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** 30–45 minutes

Headscale est une implémentation open source et auto-hébergée du serveur de coordination Tailscale — le plan de contrôle pour un VPN maillé WireGuard privé, compatible avec les clients Tailscale officiels. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Headscale on Cloud Run** sur Google Cloud : déploiement, accès et vérification, enregistrement de votre premier client, exploitation au jour le jour, observation, diagnostic des problèmes courants et suppression. Contrairement à la plupart des modules de ce catalogue, il n'y a **aucune configuration de base de données externe** à attendre — Headscale est entièrement autonome autour d'un fichier SQLite intégré, de sorte que les premiers déploiements sont relativement rapides.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les concepts de mise en réseau Tailscale/WireGuard. Pour la liste complète des services provisionnés et chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Headscale_CloudRun) — ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution et le vérifier, y compris son véritable point de terminaison `/health`.
- Créer le premier utilisateur Headscale et une clé de pré-authentification, et enregistrer un vrai client Tailscale auprès du serveur.
- Effectuer des opérations de jour 2 — inspecter les révisions (revisions), comprendre pourquoi la mise à l'échelle horizontale ne s'applique pas et mettre à jour la version.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants, y compris le compromis SQLite/gcsfuse spécifique à cette plateforme.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer ceci vous-même au préalable — la plateforme détecte automatiquement si cela existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir un code de vérification** [Get verification code], exécutez les commandes affichées en tant que propriétaire du projet, puis cliquez sur **Vérifier** [Verify]) et d'accorder le rôle de **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — sont modifiés par la suite avec **Mettre à jour** (**Update**) sur la page du déploiement après avoir coché **Activer le mode avancé** (Enable advanced mode), qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à l'échelon des modules ne s'accompagnent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- *(Facultatif, pour la tâche 2)* Le [client Tailscale](https://tailscale.com/download) installé sur un appareil que vous pouvez utiliser pour tester un enregistrement réel.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Solution Catalog → RAD modules**, puis ouvrez **Headscale (Cloud Run)** dans la liste **Platform Modules**, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur **Conversational Assistant** si vous possédez des crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Headscale_CloudRun) documente chaque paramètre par groupe, avec des valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec des journaux en temps réel.

2. La plateforme construit l'image Headscale personnalisée (une base amont `ko` avec une configuration intégrée en couches), provisionne le service Cloud Run et son bucket GCS `storage` (monté sur `/var/lib/headscale` pour le fichier SQLite), et démarre le service. Il n'y a **aucune instance Cloud SQL et aucun job d'initialisation de base de données** à attendre — SQLite se crée de lui-même au premier démarrage —, de sorte que les premiers déploiements prennent généralement environ **5 à 10 minutes**, dominés par le build de l'image.

3. Une fois l'opération terminée, découvrez les ressources avec des filtres agnostiques quant au nom (de sorte que les commandes continuent de fonctionner quel que soit le suffixe de déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~headscale" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accès et vérification [Manual] {#task-2--access--verify-manual}

1. Confirmez que le service est sain. Headscale expose un véritable point de terminaison de santé non authentifié :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"   # expect 200
   ```

2. Vérifiez dans les journaux de démarrage la séquence de confirmation produite par un premier démarrage sain — génération de la clé privée, ouverture réussie de la base de données et annonce par le serveur qu'il est à l'écoute :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # Look for lines resembling:
   #   ...generating new private key...
   #   ...database opened successfully...
   #   ...listening and serving HTTP...
   ```

3. **Créez le premier utilisateur et une clé de pré-authentification.** Headscale ne dispose pas de flux d'inscription basé sur le web — la CLI est le seul moyen de créer un utilisateur et d'enregistrer des clients. Elle nécessite que le serveur soit en cours d'exécution, alors ouvrez un shell dans le conteneur :

   ```bash
   # Allow a shell in the running container (once; creates no new version):
   gcloud beta run services update "$SERVICE" --project="$PROJECT" --region "$REGION" --ssh

   # Open the shell:
   gcloud beta run services ssh "$SERVICE" --project="$PROJECT" --region "$REGION"
   ```

   Dans ce shell :

   ```bash
   /ko-app/headscale users create myuser
   /ko-app/headscale users list          # shows the ID of the user
   /ko-app/headscale preauthkeys create --user 1 --reusable --expiration 1h   # 1 = the ID
   exit
   ```

   Copiez la clé de pré-authentification affichée.

4. **Enregistrez un vrai client Tailscale** (facultatif, nécessite que le client Tailscale soit installé) :

   ```bash
   tailscale up --login-server="$SERVICE_URL" --authkey=<preauthkey-from-step-3>
   ```

   L'appareil doit se connecter et apparaître dans le registre des nœuds de Headscale.

---

## Tâche 3 — Exploitation et maintien en conditions opérationnelles (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions :**

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **La mise à l'échelle ne s'applique pas comme pour les autres modules.** `max_instance_count` est strictement épinglé à `1` au sein de `Headscale_Common` — modifier le paramètre `max_instance_count` dans la plateforme RAD n'a **aucun effet** ; Headscale ne prend pas en charge le mode actif-actif et deux rédacteurs sur le même fichier SQLite le corrompraient. `min_instance_count = 0` (la valeur par défaut) active la mise à l'échelle à zéro avec des démarrages à froid rapides, puisqu'il n'y a pas de base de données ni d'index à réchauffer.

3. **Mettez à jour la version de l'application** en modifiant le paramètre `application_version` dans la plateforme RAD et en l'appliquant via **Update** ; une nouvelle image est construite à partir de la base amont épinglée `headscale/headscale:<version>-debug` et une nouvelle révision est déployée.

4. **Listez les nœuds enregistrés :**

   ```bash
   gcloud beta run services ssh "$SERVICE" --project="$PROJECT" --region="$REGION"
   # then, in the shell:
   /ko-app/headscale nodes list
   ```

---

## Tâche 4 — Observation : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'explorateur de journaux : `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.
   **Surveillez spécifiquement les erreurs d'écriture gcsfuse** (`BufferedWriteHandler.OutOfOrderError`) faisant référence à `db.sqlite`/`db.sqlite-wal`/`db.sqlite-shm` — voir la tâche 5 pour savoir ce qu'elles signifient et pourquoi elles constituent un risque accepté et documenté sur cette plateforme.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre de requêtes, la latence des requêtes, le nombre d'instances (doit être égal à 0 ou 1 uniquement — une mise à l'échelle supérieure à 1 ne se produit jamais sur ce module) et l'utilisation du processeur et de la mémoire. Le module peut provisionner un **test de disponibilité (uptime check)** sur `/health` (quand `uptime_check_config.enabled = true` — par défaut à `false`) ; si activé, confirmez qu'il est vert sous Surveillance (Monitoring) → Tests de disponibilité (Uptime checks).

---

## Tâche 5 — Dépannage et débogage [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Headscale.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour y déceler des erreurs de démarrage — le plus souvent un échec de validation de la configuration. Headscale 0.26.1 échoue nettement en cas de `noise.private_key_path` manquante ou de bloc `dns:` incomplet ; les deux sont déjà gérés correctement dans le fichier `config.yaml` fourni, de sorte que l'apparition de l'une ou l'autre de ces erreurs suggère que l'image a été construite à partir d'une configuration modifiée.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreurs SQLite/stockage — un compromis de plateforme connu et accepté, pas nécessairement un bug.** Des entrées de journal `BufferedWriteHandler.OutOfOrderError` répétées faisant référence à `db.sqlite`/`db.sqlite-wal`/`db.sqlite-shm` signifient que la sémantique d'écriture de gcsfuse entre en collision avec les exigences de verrouillage de fichier en mode WAL de SQLite. Ceci est documenté et attendu sur Cloud Run — consultez la section Pièges (Pitfalls) du Guide de configuration. Ce n'est sûr que parce que `max_instance_count` est strictement épinglé à `1`. Si vous avez besoin de garanties d'intégrité des données plus strictes que celles que gcsfuse peut fournir, déployez plutôt [Headscale_GKE](https://docs.radmodules.dev/docs/modules/Headscale_GKE) — il utilise un véritable PVC de stockage par blocs par défaut.
- **Le client Tailscale ne peut pas s'enregistrer / `tailscale up` échoue :** confirmez `ingress_settings = "all"` (l'entrée publique est requise pour que les appareils clients réels atteignent le serveur) et `enable_iap = false` (IAP nécessite une identité Google, que la CLI `tailscale` ne peut pas présenter). Confirmez que la valeur `--login-server` correspond exactement à `server_url` / l'URL du service déployé.
- **Échec du build de l'image :** examinez l'historique de Cloud Build pour le journal du build en échec — le plus souvent un problème transitoire de téléchargement en amont depuis Docker Hub (atténué par `enable_image_mirroring = true`, la valeur par défaut).
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Pièges* (Pitfalls) du Guide de configuration pour connaître les pièges spécifiques aux paramètres, y compris la règle critique selon laquelle `server_url` ne doit pas être modifié après l'enregistrement des clients.

---

## Tâche 6 — Suppression [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — le service Cloud Run, le bucket GCS `storage` (et avec lui, l'ensemble du registre des nœuds et la clé privée Noise — chaque client précédemment enregistré devrait se réenregistrer auprès d'un nouveau déploiement), et les images Artifact Registry. Les ressources appartenant à **Services_GCP** (le VPC, le registre partagé) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module construit l'image personnalisée et provisionne le service Cloud Run et le bucket `storage` ; pas de Cloud SQL, pas de job d'initialisation |
| 2 — Accès et vérification | Manual | `/health` renvoie 200 ; création du premier utilisateur + clé de pré-authentification ; enregistrement d'un vrai client Tailscale |
| 3 — Exploitation | Manual | Inspection des révisions ; compréhension de la raison pour laquelle `max_instance_count` n'a aucun effet ; mise à jour de la version ; liste des nœuds |
| 4 — Observation | Manual | Interrogation de Cloud Logging (surveillance des erreurs d'écriture gcsfuse) ; examen des métriques de Cloud Monitoring |
| 5 — Dépannage | Manual | Diagnostic de la validation de la configuration, de SQLite/gcsfuse, de l'enregistrement des clients et des problèmes de build |
| 6 — Suppression | Automated | La suppression (Delete/Corbeille) supprime toutes les ressources du module, y compris le registre des nœuds |
