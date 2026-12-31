---
title: "ClassicPress sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer ClassicPress sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/ClassicPress_GKE.md @ 3ab7d334 sha256:bda27d069860 -->

# ClassicPress sur GKE Autopilot — Guide de lab {#classicpress-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/ClassicPress_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 90 minutes

ClassicPress est un CMS gratuit et open source axé sur les entreprises — un fork léger de
WordPress 4.9.x qui préserve l'expérience d'édition classique (pré-Gutenberg), avec des
plugins, des thèmes, une médiathèque et une API REST. Ce lab vous guide à travers l'ensemble du
cycle de vie opérationnel du module **ClassicPress on GKE Autopilot** sur Google
Cloud : déployez-le, accédez-y et vérifiez-le, exploitez-le au quotidien, observez-le, diagnostiquez
les problèmes courants et supprimez-le.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur
les fonctionnalités du produit ClassicPress. Pour obtenir la liste complète des services provisionnés et
chaque paramètre de configuration (organisés par groupe), consultez le
[Guide de configuration](https://docs.radmodules.dev/docs/modules/ClassicPress_GKE) —
ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et terminer l'installateur de premier lancement de ClassicPress.
- Effectuer des opérations de jour 2 (day-2) — inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et le stockage.
- Comprendre comment le PVC StatefulSet et le montage NFS `wp-content` garantissent ensemble
- la persistance sur GKE.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact
  Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin
  de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il
  existe déjà dans le projet cible et le provisionne avant ce module si ce
  n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et
  `gcloud auth application-default login` complétés.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir un code de vérification** [Get verification code], d'exécuter les commandes indiquées en tant que Propriétaire du projet, puis de cliquer sur **Vérifier** [Verify]) et d'accorder le rôle **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de jour 2 — sont modifiés par la suite via **Mettre à jour** (**Update**) sur la page du déploiement après avoir coché **Activer le mode avancé** (**Enable advanced mode**), qui est accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- L'**accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Catalogue de solutions → Modules RAD** (**Solutions → Solution Catalog → RAD modules**) dans la navigation supérieure de la plateforme RAD, ouvrez **ClassicPress (GKE)**
   depuis la liste **Modules de la plateforme** (**Platform Modules**) pour lancer la configuration, choisissez **Formulaire de configuration** (**Configuration Form**) sous *Comment souhaitez-vous configurer ce déploiement ?* (*How would you like to configure this deployment?* - le formulaire s'ouvre sur l'**Assistant conversationnel** [Conversational Assistant] si vous disposez de crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id`, et
   examinez les paramètres. Ne configurez que ce dont vous avez besoin — le
   [Guide de configuration](https://docs.radmodules.dev/docs/modules/ClassicPress_GKE)
   documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Déployer le module** (**Deploy Module**), examinez le coût estimé dans la boîte de dialogue de **Confirmation du déploiement** (**Deployment Confirmation**) lorsqu'elle apparaît et cliquez sur **Soumettre** (**Submit**) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirmer** [Confirm]), ce qui ouvre la page d'état du déploiement
   avec les logs en temps réel.

2. La plateforme construit une image personnalisée légère (`FROM classicpress/classicpress`) via
   Cloud Build, déploie la charge de travail dans le cluster GKE Autopilot sous forme de
   **StatefulSet** avec un PVC de bloc 10 Gio par pod `standard-rwo` monté à
   l'emplacement `/var/www/html`, provisionne une base de données Cloud SQL pour MySQL 8.0 avec ses secrets
   Secret Manager (`CLASSICPRESS_SALT_SEED`, le mot de passe de configuration et le mot de passe
   de la base de données), monte le serveur NFS partagé (`enable_nfs = true` par défaut), crée deux
   buckets Cloud Storage (`data` et `classicpress-uploads`), et exécute un job d'initialisation de base de données unique (`db-init`)
   qui crée la base de données de l'application et l'utilisateur. Les premiers déploiements prennent environ
   **20 à 35 minutes** (la création de Cloud SQL prend la majeure partie du temps).

3. Connectez-vous au cluster et découvrez l'espace de noms avec des filtres indépendants du nom :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep classicpress | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail s'exécute et trouvez son adresse externe :

   ```bash
   kubectl get statefulset,pods,svc,pvc,gateway -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   Avec les paramètres par défaut, le site est accessible via une passerelle (Gateway) dotée d'un certificat géré par Google.
   Le certificat prend généralement 10 à 60 minutes pour devenir actif ; d'ici là,
   HTTPS ne répond pas. Si vous avez défini `application_domains`, utilisez votre propre domaine comme `URL`.

2. Confirmez que le service est joignable :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/"
   # expect 200 (already installed) or 302 (redirect to the first-run installer)
   ```

3. Ouvrez `$URL` dans un navigateur. Sur une base de données vierge, ClassicPress mène à son installateur,
   `/wp-admin/install.php`. L'installateur demande d'abord un **mot de passe de configuration** (**setup password**), afin que
   vous seul puissiez configurer le site. Il se trouve dans le secret nommé par la sortie
   `setup_password_secret` :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~classicpress-setup-password" --format="value(name)" | head -1)"
   ```

   Saisissez-le, puis terminez l'installateur (titre du site, nom d'utilisateur administrateur, mot de passe et
   e-mail) pour créer le schéma et le compte administrateur. Vous choisissez vous-même le
   nom et le mot de passe de l'administrateur ; le module ne les stocke pas dans Secret Manager. Un site
   déjà configuré ne demande pas le mot de passe de configuration.

   L'installation résidant sur le PVC du StatefulSet (et non sur le stockage éphémère
   du conteneur), elle persiste après les redémarrages de pod une fois créée.

4. Connectez-vous sur `$URL/wp-login.php` avec le compte que vous venez de créer
   et confirmez que le tableau de bord se charge.

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — StatefulSet, pods et PVC :

   ```bash
   kubectl get statefulset,pods,pvc -n "$NS"
   kubectl describe statefulset -n "$NS"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Mettre à jour** (**Update**) sur la
   page des détails du déploiement — le module gère la spécification de la charge de travail, la mise à l'échelle est donc une
   modification de configuration, et non un `kubectl scale` manuel (une modification manuelle serait
   annulée lors du apply suivant). Conservez `max_instance_count = 1` : `stateful_pvc_enabled
   = true` donne à chaque pod du StatefulSet son **propre** PVC, de sorte qu'un deuxième réplica exécuterait
   sa propre copie distincte et non synchronisée de l'installation au lieu d'en partager une seule.

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version dans la plateforme
   RAD et en l'appliquant via **Mettre à jour** (**Update**) ; une nouvelle image est construite et une mise à jour par roulement (rolling update)
   remplace le pod. Les applications basées sur NFS utilisent normalement la stratégie de déploiement `Recreate` sur
   ce socle, mais la persistance principale de ClassicPress ici est le PVC, et non NFS —
   confirmez que le déploiement progressif se termine correctement :

   ```bash
   kubectl rollout status statefulset/<service-name> -n "$NS"
   ```

4. **Gérer les secrets et le stockage :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~classicpress"
   kubectl get jobs -n "$NS"          # db-init job
   ```

5. **Ouvrir une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   # Role and database are tenant-prefixed (e.g. classicpressdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^classicpress" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

6. **Comment cette variante fait persister les imports (uploads), plugins et thèmes.** Sur **GKE**, le
   *module d'application* (et non la couche Socle) définit `stateful_pvc_enabled = true`
   avec `stateful_pvc_mount_path = /var/www/html` — le répertoire exact dans lequel le point d'entrée en amont
   écrit `wp-config.php` et y copie l'intégralité de l'application — de sorte que
   l'installation entière (code, plugins, thèmes et imports) persiste à travers les redémarrages
   et replanifications de pods sur un PVC de bloc par pod. `enable_nfs = true` est également défini
   par défaut ici, montant le partage NFS sur `/var/www/html/wp-content` — un sous-répertoire
   du montage PVC ci-dessus. ClassicPress (un fork de WordPress) lit/écrit les
   médias importés, plugins et thèmes sous `wp-content`, et la logique de copie au premier démarrage
   du point d'entrée en amont ignore explicitement un répertoire `wp-content` existant ; ce
   montage NFS constitue donc un véritable chemin de persistance confirmé pour ces données également — et non
   un stockage de rechange/inutilisé. Sur un StatefulSet à réplica unique, le PVC seul
   couvre déjà la persistance ; NFS fournit en outre une copie *partagée* (et non par pod) de
   `wp-content`, ce qui importe si `stateful_pvc_enabled` est désactivé ou si
   la charge de travail est mise à l'échelle sur plusieurs réplicas. **Cloud Run** (pas de volume
   de bloc par instance) s'appuie sur ce même montage NFS à l'emplacement `/var/www/html/wp-content` comme
   mécanisme de persistance principal pour les imports/plugins/thèmes — consultez le
   [lab ClassicPress_CloudRun](https://docs.radmodules.dev/docs/labs/ClassicPress_CloudRun).

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" statefulset/<service-name> --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods, les nombres de redémarrages et les métriques de requêtes. Vérifiez également l'utilisation des PVC sous Kubernetes Engine → Storage (Stockage) à mesure que la médiathèque grandit. Le module peut provisionner un test de disponibilité (lorsqu'il est activé) ; consultez Monitoring → Uptime checks (Tests de disponibilité) et Alerting → Policies (Stratégies d'alerte).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas selon les versions de ClassicPress.

- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les journaux. La sonde de démarrage (startup probe) est TCP sur le port 80 avec un généreux `failure_threshold = 20`, ce qui laisse le temps à l'entrypoint en amont de peupler un PVC vide au premier démarrage ; la sonde de vivacité (liveness) est HTTP `GET /wp-admin/install.php` avec un délai initial de 300 secondes. Conservez ce chemin : il pilote également la vérification de santé de la Gateway, qui nécessite un 200 simple, et `/` redirige sur un site qui n'est pas encore configuré.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Le site réaffiche l'installateur de premier démarrage de manière inattendue :** sur cette variante, l'installation réside sur le PVC du StatefulSet, cela ne devrait donc pas se produire lors de redémarrages ordinaires de pods. Si cela se produit, vérifiez si le PVC a été recréé (un PVC supprimé/remplacé perd les fichiers ClassicPress, y compris `wp-config.php`), et que le pod utilise toujours la même base de données, qui détient le contenu et les comptes du site. L'installateur demande à nouveau le mot de passe de configuration (Tâche 2, étape 3) :
  ```bash
  kubectl get pvc -n "$NS"
  kubectl describe pvc -n "$NS" <pvc-name>
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, et que le job `db-init` s'est terminé. Les pods atteignent Cloud SQL via le sidecar Auth Proxy sur `127.0.0.1:3306` (`enable_cloudsql_volume = true`, requis sur GKE) — aucune adresse IP publique n'est exposée.
- **Échec du job d'initialisation :** inspectez le job et les journaux de son pod :
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<job-name> --all-containers
  ```
- **Pod en attente / pas d'adresse externe :** vérifiez les événements `kubectl describe pod` pour détecter des problèmes de ressources ou de quotas (y compris le quota `SSD_TOTAL_GB` que le PVC `standard-rwo` par défaut consomme), et confirmez que la Gateway dispose d'une adresse (`kubectl get gateway -n "$NS"`).
- **Erreurs de pull d'image :** confirmez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la récupérer.

Consultez la section *Configuration Pitfalls & Sensible Defaults* du guide de configuration pour connaître les pièges spécifiques aux paramètres (y compris la règle critique de ne jamais faire pivoter `CLASSICPRESS_SALT_SEED` après le premier démarrage, et le compromis de quota SSD vs HDD `stateful_pvc_storage_class`).

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône **Trash** (Corbeille) (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — la charge de travail Kubernetes, l'espace de noms et le PVC, la base de données Cloud SQL, les secrets Secret Manager, les buckets GCS et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le cluster GKE, le serveur Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Deploy | Automatisé | Le module déploie le StatefulSet GKE + PVC, Cloud SQL (MySQL 8.0), le montage NFS, les secrets, les buckets de stockage, et exécute `db-init` |
| 2 — Access & verify | Manuel | Connexion au cluster ; le test d'accessibilité réussit ; saisie du mot de passe de configuration et finalisation de l'installateur pour créer le compte administrateur |
| 3 — Operate | Manuel | Inspection du StatefulSet/PVC, mise à l'échelle, mise à jour de version, gestion des secrets/stockage, accès à la base de données ; compréhension de la manière dont le PVC et le montage NFS `wp-content` s'associent pour assurer la persistance |
| 4 — Observe | Manuel | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et de l'utilisation des PVC |
| 5 — Troubleshoot | Manuel | Diagnostic des problèmes de pod, de base de données, de job d'init, de planification et de pull d'image |
| 6 — Tear down | Automatisé | La suppression (Trash) supprime toutes les ressources du module |
