---
title: "code-server sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez code-server sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/CodeServer_CloudRun.md @ ce7fdd13 sha256:c7696a2f82b8 -->

# code-server sur Cloud Run — Guide de lab {#code-server-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/CodeServer_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45–90 minutes

code-server est la version open source de Visual Studio Code développée par Coder, qui s'exécute sur un serveur distant et s'utilise entièrement depuis le navigateur — un IDE complet avec la place de marché d'extensions, un terminal intégré et un espace de travail persistant. Ce lab vous guide à travers le cycle de vie opérationnel complet du module **code-server on Cloud Run** sur Google Cloud : le déployer, y accéder et le vérifier, l'exploiter au quotidien, l'observer, diagnostiquer les problèmes courants et le démanteler.

Le lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit code-server. Pour la liste complète des services provisionnés et de chaque paramètre de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/CodeServer_CloudRun) — ce lab ne reprend volontairement pas ce détail afin de rester exact dans le temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et repérer les ressources qu'il provisionne.
- Accéder à l'éditeur via son entrée publique par défaut (`all`), récupérer le mot de passe généré et vérifier le service.
- Effectuer les opérations du jour 2 — inspecter les révisions, gérer l'espace de travail adossé à GCS et mettre à jour la version.
- Comprendre pourquoi le module est limité à une seule instance et comment modifier la mise à l'échelle en toute sécurité.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Démanteler proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Artifact Registry et les comptes de service
  partagés dont dépend ce module). Vous n'avez pas besoin de le déployer
  vous-même au préalable — la plateforme détecte automatiquement s'il existe
  déjà dans le projet cible et, sinon, le provisionne avant ce module (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Le rôle IAM **Project Owner** (ou équivalent) sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet que RAD crée pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches du jour 2 — se modifient ensuite avec **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, ouvert à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez une fois ces variables shell ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **code-server (Cloud Run)** dans la liste des **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Conversational Assistant** si vous disposez de crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les
   entrées. Ne configurez que ce dont vous avez besoin — le
   [Guide de configuration](https://docs.radmodules.dev/docs/modules/CodeServer_CloudRun)
   documente chaque entrée par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme construit une image de surcouche légère au-dessus de `codercom/code-server` (mise en miroir
   dans Artifact Registry via Cloud Build), provisionne le service Cloud Run
   (port 8080, 1 vCPU / 1 Go, environnement d'exécution `gen2`), monte le dossier du site
   sur le **serveur de fichiers** partagé (NFS) à l'adresse `/home/coder` et génère un mot de passe d'éditeur
   aléatoire `PASSWORD` dans Secret Manager. Il n'y a **aucune instance Cloud SQL et aucun Redis** —
   code-server n'a pas de base de données. Les premiers déploiements prennent généralement **10 à 20 minutes** (la
   construction du conteneur domine — il n'y a pas de base de données à attendre).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agagnostiques quant au nom (afin que les
   commandes continuent de fonctionner quel que soit le suffixe de déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~codeserver" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. **Attention d'abord au mode d'entrée (ingress).** Le module utilise par défaut
   `ingress_settings = "all"` — l'éditeur est publiquement accessible d'emblée,
   protégé par le secret auto-généré `PASSWORD` (voir l'étape 3). Vérifiez le mode
   actuel :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="value(metadata.annotations['run.googleapis.com/ingress'])"
   ```

   Pour restreindre l'accès au VPC à la place, définissez `ingress_settings = "internal"` via
   **Update** sur la page des détails du déploiement — un `curl` provenant de l'extérieur du VPC
   renverra alors **404** (la politique d'entrée fonctionne, ce n'est pas un échec). Chaque fois que l'entrée est `all`, **gardez `enable_password = true`** (un IDE
   public et non authentifié inclut un terminal public).

2. Une fois accessible, confirmez que le service est sain. Le chemin de santé
   non authentifié de code-server est `/healthz` (remarque : **non pas** `/health`, qui renvoie 401 lorsqu'un
   mot de passe est défini) :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/healthz"
   ```

3. Récupérez le mot de passe de l'éditeur généré depuis Secret Manager, puis ouvrez
   `$SERVICE_URL` dans un navigateur et connectez-vous :

   ```bash
   PW_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~codeserver AND name~password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$PW_SECRET" --project="$PROJECT"
   ```

4. Vérifiez la persistance : créez un fichier ou installez une extension dans l'éditeur, puis
   démarrez un nouveau conteneur et recherchez-le à nouveau. Tout ce qui se trouve sous `/home/coder` (paramètres, raccourcis clavier,
   extensions, projets ouverts) se trouve sur le serveur de fichiers partagé :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="yaml(spec.template.spec.volumes)"          # expect: nfs, with the site's own path
   gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --update-labels=restarted=$(date +%s)
   ```

   Rechargez l'éditeur : le fichier est toujours là. Le compartiment de stockage dont le nom se termine par `-storage` reste vide ; il
   ne contient l'espace de travail que lorsque `enable_nfs = false`, cas dans lequel l'installation d'une extension échoue.

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision
   immuable ; le trafic bascule vers la plus récente et la plus saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Ne procédez pas à un scale-out.** Le module fixe délibérément
   `min_instance_count = max_instance_count = 1` : les sessions d'éditeur sont conservées en mémoire
   et le volume de l'espace de travail n'a qu'un seul auteur — une seconde instance diviserait
   les sessions et risquerait des écritures concurrentes sur `/home/coder`. Les modifications de ressources
   (`cpu_limit`, `memory_limit` pour les serveurs de langage lourds) s'effectuent via **Update** sur
   la page des détails du déploiement, et non par des modifications manuelles de `gcloud` (une modification manuelle serait
   annulée lors du prochain apply).

3. **Mettez à jour la version de l'application** en modifiant l'entrée de version via **Update** sur
   la page des détails du déploiement ; une nouvelle image est construite et une nouvelle révision est déployée.
   Il n'y a pas de migrations — code-server n'a pas de schéma. `latest` se fige sur `4.151.0` au
   moment du build ; épinglez une version spécifique en production.

4. **Gérez les secrets et le stockage :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~codeserver"
   gcloud storage buckets list --project="$PROJECT" --filter="name~codeserver"
   # The nightly backups of the workspace:
   gcloud storage ls -l "gs://$(gcloud storage buckets list --project="$PROJECT" \
     --filter="name~codeserver AND name~backups" --format="value(name)" --limit=1)/**"
   ```

5. **Il n'y a pas de session de base de données à ouvrir.** `database_type = "NONE"` — pas d'instance Cloud SQL,
   pas de job db-init, pas de mot de passe de base de données. Le seul état durable est l'espace de travail sur le serveur de fichiers partagé.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre du Logs Explorer :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de
   requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (qui doit rester stable à 1) et
   l'utilisation du CPU et de la mémoire — les serveurs de langage et les extensions sont les principaux
   consommateurs de mémoire. Le **test de disponibilité** du module est désactivé par défaut
   (`uptime_check_config.enabled = false`) et exige en outre un point de terminaison joignable
   publiquement ; Monitoring → Uptime checks peut donc légitimement être vide, même
   si l'entrée est à `all` par défaut.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous risquez le plus de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de code-server.

- **L'URL renvoie une erreur 404 depuis votre machine :** si `ingress_settings` a été remplacé par `internal`, c'est normal et il ne s'agit pas d'une panne. Vérifiez l'annotation d'ingress (tâche 2) avant de consulter les logs.
- **La révision n'atteint jamais l'état Ready :** vérifiez les chemins des sondes. Les sondes doivent cibler l'élément `/healthz` non authentifié ; les pointer vers `/health` alors qu'un mot de passe est défini renvoie 401 et la révision échoue à la sonde de disponibilité (readiness) alors même que l'application a démarré correctement :
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Connexion refusée :** relisez le secret `PASSWORD` (tâche 2, étape 3) — la valeur est injectée en tant que variable d'environnement `PASSWORD` du conteneur ; une nouvelle version de secret ne prend effet qu'à la révision suivante.
- **État de l'espace de travail manquant / extensions disparues :** confirmez que `enable_nfs` est toujours `true` et que l'environnement d'exécution est `gen2` (NFS ne peut pas être monté sous `gen1` — la validation au moment du plan intercepte ceci, mais vérifiez si le module a été surchargé).
- **Éditeur lent / arrêts dus à un dépassement de mémoire (OOM) :** augmentez `memory_limit` (les serveurs de langage lourds peuvent saturer la mémoire en dessous de 1 GiB) via le flux **Update** de RAD et surveillez le graphique de mémoire dans Monitoring.
- **Échec du build de l'image :** consultez l'historique de Cloud Build pour le log du build en échec ; l'image est un wrapper léger autour de `codercom/code-server` mis en miroir dans Artifact Registry.
- **403 / erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Pièges de configuration* du guide de configuration pour connaître les subtilités propres à chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône **Trash** (**Delete**). Delete exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (RAD oublie le déploiement). Cette opération supprime tout ce que le module a créé — le service Cloud Run, le secret Secret Manager `PASSWORD`, le bucket d'espace de travail GCS (et avec lui **tous les fichiers, paramètres et extensions sous `/home/coder`**) et les images Artifact Registry. Copiez d'abord le bucket d'espace de travail si vous souhaitez conserver votre travail. Les ressources détenues par **Services_GCP** (le VPC, Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module build l'image et provisionne Cloud Run + l'espace de travail sur le serveur de fichiers partagé + le secret `PASSWORD` (pas de BDD, pas de Redis) |
| 2 — Accéder et vérifier | Manuel | Comprendre l'entrée (ingress) publique par défaut (`all`) ; les tests `/healthz` réussissent ; récupérer le mot de passe et se connecter ; vérifier la persistance de l'espace de travail |
| 3 — Exploiter | Manuel | Inspecter les révisions, conserver le dimensionnement à un seul réplica (single-instance), mettre à jour la version, consulter les sauvegardes |
| 4 — Observer | Manuel | Interroger Cloud Logging ; examiner les métriques Cloud Monitoring ; comprendre quand le test de disponibilité existe |
| 5 — Dépanner | Manuel | Diagnostiquer les problèmes d'entrée, de chemin de sonde (probe-path), de mot de passe, d'espace de travail, de mémoire, de build et d'IAM |
| 6 — Supprimer | Automatisé | La suppression (Trash) supprime toutes les ressources du module, y compris l'espace de travail et ses sauvegardes |
