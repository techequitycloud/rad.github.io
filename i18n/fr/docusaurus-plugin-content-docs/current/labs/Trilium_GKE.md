---
title: "Trilium sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Trilium sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Trilium_GKE.md @ 2ea88681 sha256:c3de64773b1c -->

# Trilium sur GKE Autopilot — Guide de lab {#trilium-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Trilium_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 60 minutes

Trilium Notes (le fork TriliumNext activement maintenu) est une application de prise de notes hiérarchique auto-hébergée avec une base de données SQLite intégrée. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Trilium sur GKE Autopilot** sur Google Cloud : le déployer, y accéder et le vérifier, l'exploiter au quotidien, l'observer, diagnostiquer les problèmes courants et le supprimer.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Trilium. Pour obtenir la liste complète des services provisionnés et de chaque paramètre de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Trilium_GKE) — ce lab évite délibérément de dupliquer ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE, découvrir l'espace de noms et confirmer que le pod est en cours d'exécution.
- Accéder à l'application, vérifier son endpoint de santé et vous connecter avec le mot de passe généré.
- Effectuer des opérations de jour 2 — inspecter la charge de travail, choisir entre un stockage GCS FUSE et un PVC en mode bloc, et mettre à jour la version.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- La **CLI gcloud** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- Les droits IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir le code de vérification** (Get verification code), exécutez les commandes affichées en tant que Propriétaire du projet, puis cliquez sur **Vérifier** (Verify)) et d'attribuer le rôle de **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de jour 2 — se modifient ensuite à l'aide de **Mettre à jour** (Update) sur la page du déploiement après avoir coché **Activer le mode avancé** (Enable advanced mode), qui est accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Catalogue de solutions → Modules RAD** (Solutions → Solution Catalog → RAD modules) dans la navigation supérieure de la plateforme RAD, ouvrez **Trilium (GKE)** dans la liste des **Modules de plateforme** (Platform Modules), choisissez **Formulaire de configuration** (Configuration Form) sous *Comment souhaitez-vous configurer ce déploiement ?* (*How would you like to configure this deployment?*) (le formulaire s'ouvre sur l'**Assistant conversationnel** (Conversational Assistant) si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Configurez uniquement ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Trilium_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Déployer le module** (Deploy Module), examinez le coût estimé dans la boîte de dialogue de **Confirmation du déploiement** (Deployment Confirmation) lorsqu'elle apparaît et cliquez sur **Soumettre** (Submit) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirmer** (Confirm)), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme construit une image de surcouche légère au-dessus de `triliumnext/trilium` (mise en miroir dans Artifact Registry via Cloud Build) et planifie un pod unique sur le cluster GKE Autopilot (port 8080, 1 vCPU / 1 Gio par défaut), publié par défaut via une **Gateway**. Le répertoire de données est un **PVC en mode bloc StatefulSet** monté par défaut sur `/home/node/trilium-data` (`stateful_pvc_enabled =
   true`) ; le configurer à `false` bascule sur un volume GCS FUSE. Il n'y a **ni instance Cloud SQL ni Redis** — le magasin de documents de Trilium est entièrement constitué d'une base de données SQLite intégrée sur le volume monté. Les premiers déploiements prennent généralement **5 à 10 minutes** (la construction de l'image et la planification du pod prédominent ; il n'y a pas de base de données à attendre).

3. Connectez-vous au cluster et découvrez l'espace de noms à l'aide de filtres agnostiques quant au nom :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep trilium | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que le pod est prêt (Ready) et récupérez l'adresse (une Gateway publie le site par défaut) :

   ```bash
   kubectl get pods,svc -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

2. Vérifiez l'endpoint de santé — notez qu'il ne s'agit **pas** de la racine :

   ```bash
   curl -s "$URL/api/health-check"   # expect {"status":"ok"}
   curl -s -o /dev/null -w '%{http_code}\n' "$URL/"   # expect 302 (redirect to login)
   ```

   Si le certificat n'est pas encore prêt, redirigez plutôt le port directement vers le pod :

   ```bash
   kubectl port-forward -n "$NS" svc/"$(kubectl get svc -n "$NS" -o jsonpath='{.items[0].metadata.name}')" 8080:8080
   curl -s http://localhost:8080/api/health-check
   ```

3. Récupérez le mot de passe généré. Le module le stocke dans Secret Manager et l'applique sur un nouveau site avant que celui-ci ne soit accessible. Trilium ne comporte qu'un seul utilisateur et aucun nom d'utilisateur :

   ```bash
   gcloud secrets versions access latest --project "$PROJECT" \
     --secret="$(gcloud secrets list --project "$PROJECT" --filter="name~trilium.*-admin-password" --format="value(name.basename())" --limit=1)"
   ```

   Ouvrez l'application dans un navigateur et connectez-vous avec ce mot de passe. Modifiez-le ensuite dans Trilium sous **Options → Mot de passe** (Options → Password) ; le module ne le redéfinit plus jamais.

4. Vérifiez la persistance : créez une note, puis rechargez la page et confirmez qu'elle est toujours présente — tout réside dans le volume monté, quel que soit le mode actif :

   ```bash
   # GCS FUSE mode (default):
   gcloud storage buckets list --project="$PROJECT" --filter="name~trilium"
   # Block PVC mode (stateful_pvc_enabled = true):
   kubectl get pvc -n "$NS"
   ```

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez la charge de travail** — un Deployment par défaut, ou un StatefulSet lorsque `stateful_pvc_enabled = true` :

   ```bash
   kubectl get deploy,statefulset,pods,pvc -n "$NS"
   kubectl describe deploy -n "$NS"          # or: kubectl describe statefulset -n "$NS"
   ```

2. **Ne procédez pas à un scale-out.** Le module épingle délibérément `min_instance_count = max_instance_count = 1` : la base de données SQLite intégrée ne gère pas l'accès multi-écrivain — un deuxième réplica risque de corrompre `document.db`. Les modifications de ressources s'effectuent via **Mettre à jour** (Update) sur la page des détails du déploiement, et non par une modification manuelle de `kubectl edit` (une modification manuelle serait annulée lors du prochain apply).

3. **Conservez le mode de stockage par défaut.** `stateful_pvc_enabled = true` (par défaut) monte un PVC en mode bloc par pod (`rad-hdd-rwo`/HDD, `20Gi` par défaut) pour un véritable verrouillage de fichier POSIX sur la base de données SQLite intégrée, sélectionne automatiquement `StatefulSet` et définit `stateful_fs_group = 1000` afin que le volume soit accessible en écriture par Trilium (uid/gid 1000). Changer de mode est une modification d'infrastructure irréversible — prévoyez une copie des données si vous devez migrer un répertoire de données existant entre les deux.

4. **Mettez à jour la version de l'application** en modifiant le paramètre de version via **Mettre à jour** (Update) sur la page des détails du déploiement ; une nouvelle image est construite et une mise à jour propagée (rolling update) remplace le pod. Trilium applique ses propres migrations de schéma au démarrage.

5. **Il n'y a pas de session de base de données à ouvrir.** `database_type = "NONE"` — pas d'instance Cloud SQL, pas de job db-init, pas de mot de passe de base de données. Le seul état durable est le volume de données.

6. **Sauvegardez les notes :**

   ```bash
   # GCS FUSE mode:
   DATA_BUCKET=$(gcloud storage buckets list --project="$PROJECT" \
     --filter="name~trilium" --format="value(name)" --limit=1)
   gcloud storage cp -r "gs://$DATA_BUCKET" "gs://<your-backup-bucket>/trilium-$(date +%F)"

   # Block PVC mode — copy out of the running pod:
   kubectl cp "$NS"/"$(kubectl get pod -n "$NS" -o jsonpath='{.items[0].metadata.name}')":/home/node/trilium-data ./trilium-backup-$(date +%F)
   ```

   Trilium dispose également de sa propre fonctionnalité d'exportation/sauvegarde intégrée à l'application (Menu → Exporter (Menu → Export)) pour une exportation d'une note unique ou de tout l'arborescence `.zip`, indépendamment de la copie au niveau de l'infrastructure ci-dessus.

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   (Utilisez `statefulset/<name>` au lieu de `deploy/<name>` lorsque `stateful_pvc_enabled =
   true`.) Filtre de l'explorateur de journaux : `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods ainsi que le nombre de redémarrages. Le **test de disponibilité** (uptime check) du module est désactivé par défaut (`uptime_check_config.enabled = false`) ; activez-le explicitement sur `/api/health-check` si vous souhaitez que Surveillance → Tests de disponibilité (Monitoring → Uptime checks) suivent la disponibilité.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas selon les versions de Trilium.

- **Pod non prêt (Not Ready) / en boucle de redémarrage sur la sonde :** vérifiez si un paramètre personnalisé `startup_probe`/`liveness_probe` pointe vers `/` au lieu de la valeur par défaut `/api/health-check` — `/` renvoie une redirection 302, que la plupart des sondes considèrent comme un échec.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows probe-failure details
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Application inaccessible depuis votre navigateur :** confirmez que la Gateway dispose d'une adresse et que son certificat est actif (un nouveau certificat peut prendre jusqu'une heure) :
  ```bash
  kubectl get gateway,svc -n "$NS" -o wide
  ```
- **PVC bloqué à l'état Pending (en mode PVC bloc) :** vérifiez le quota `DISKS_TOTAL_GB` par rapport à `SSD_TOTAL_GB` — le module définit par défaut `stateful_pvc_storage_class` sur `"rad-hdd-rwo"` (HDD) spécifiquement pour éviter le quota strict des SSD ; si vous l'avez remplacé par `standard-rwo`/`premium-rwo`, vérifiez plutôt le quota SSD.
  ```bash
  kubectl get pvc -n "$NS"
  kubectl describe pvc -n "$NS" <pvc-name>     # Events show the quota/provisioning error
  ```
- **Erreurs de permission sur le répertoire de données :** confirmez que `stateful_fs_group` est défini sur `1000` (par défaut) pour le mode PVC, ou que le stockage GCS `mount_options` inclut `uid=1000,gid=1000` pour le mode GCS FUSE — Trilium s'exécute en tant qu'uid 1000/gid 1000 (l'utilisateur `node`).
- **Les notes ont disparu après un redémarrage et le mot de passe généré fonctionne à nouveau :** la base de données SQLite ne persiste pas, de sorte que chaque démarrage crée un nouveau site — confirmez que le montage du volume a survécu à un déploiement (recherchez un fichier `document.db` dans le bucket ou via `kubectl exec ... ls`).
- **Échec du build de l'image :** consultez l'historique de Cloud Build pour voir les logs du build en échec ; l'image est une surcouche légère au-dessus de `triliumnext/trilium`.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du Guide de configuration pour connaître les subtilités spécifiques à certains paramètres (y compris le conseil de modifier le mot de passe généré après la première connexion).

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Déploiements** (Deployments), ouvrez le déploiement et cliquez sur l'icône de la **Corbeille** (**Supprimer** (Delete)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purger** (Purge) (depuis la même boîte de dialogue **Supprimer** (Delete)) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette opération supprime tout ce que le module a créé — la charge de travail Kubernetes et l'espace de noms, le stockage de données (le bucket GCS ou le PVC bloc et son Persistent Disk sous-jacent) ainsi que les images Artifact Registry. Copiez d'abord vos notes (Tâche 3, étape 6) si vous souhaitez les conserver. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, Artifact Registry) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module construit l'image et provisionne le pod GKE et le stockage des données (GCS FUSE ou PVC bloc ; pas de BD, pas de Redis) |
| 2 — Accéder et vérifier | Automated | Le test de santé réussit sur `/api/health-check` ; connexion avec le mot de passe généré ; vérification de la persistance des notes |
| 3 — Exploiter | Manual | Inspection de la charge de travail, maintien d'une instance unique, choix entre GCS FUSE et PVC bloc, mise à jour de la version, sauvegarde des notes |
| 4 — Observer | Manual | Interrogation de Cloud Logging ; examen des métriques de Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manual | Diagnostic des problèmes de chemin de sonde, d'entrée (ingress), de quota PVC, de permissions et de persistance |
| 6 — Supprimer | Automated | La suppression (Corbeille) retire toutes les ressources du module, y compris le stockage des données |
