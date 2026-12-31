---
title: "Excalidraw sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer Excalidraw sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---
<!-- translated-from: docs/labs/Excalidraw_CloudRun.md @ ce7fdd13 sha256:d718e5f00237 -->

# Excalidraw sur Cloud Run — Guide de lab {#excalidraw-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Excalidraw_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 90 minutes

Excalidraw est un tableau blanc virtuel open-source permettant de dessiner des
diagrammes au style esquissé, des wireframes et des dessins collaboratifs rapides. La
distribution auto-hébergée est une **application monopage statique servie par nginx** —
il n'y a pas de backend, de base de données ou de comptes utilisateurs. Ce lab vous
guide à travers tout le cycle de vie opérationnel du module **Excalidraw sur Cloud Run**
sur Google Cloud : déployez-le, accédez-y et vérifiez-le, exploitez-le au jour le jour,
observez-le, diagnostiquez les problèmes courants et supprimez-le.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**,
et non sur les fonctionnalités du produit Excalidraw. Pour obtenir la liste complète des
services approvisionnés et tous les paramètres de configuration (organisés par groupe),
consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Excalidraw_CloudRun) —
ce lab évite délibérément de dupliquer ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il approvisionne.
- Accéder au service en cours d'exécution et vérifier son bon fonctionnement.
- Effectuer les opérations de jour 2 : inspecter, mettre à l'échelle et mettre à jour le déploiement.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et l'approvisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifient ensuite à l'aide du bouton **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Solution Catalog → RAD modules**, puis ouvrez **Excalidraw (Cloud Run)** dans la liste **Platform Modules**, sélectionnez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** [Conversational Assistant] si vous disposez de crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez
   les paramètres. Ne configurez que ce dont vous avez besoin — le
   [Guide de configuration](https://docs.radmodules.dev/docs/modules/Excalidraw_CloudRun)
   documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît, puis cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**). Cela ouvre la page d'état du déploiement avec des
   logs en temps réel.

2. La plateforme construit une image personnalisée légère (`FROM excalidraw/excalidraw`), la met
   en miroir dans Artifact Registry et approvisionne le service Cloud Run. Il n'y a
   **pas d'instance Cloud SQL, pas de secret Secret Manager, pas de bucket GCS et pas
   de Redis** — Excalidraw est un frontend statique entièrement sans état, ce qui fait
   de ce déploiement l'un des plus rapides du catalogue (généralement **5 à 10 minutes**,
   principalement consacrées au build de l'image).

3. Une fois l'opération terminée, recherchez la ressource à l'aide d'un filtre indépendant du nom (afin que la commande continue de fonctionner quel que soit le suffixe de déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~excalidraw" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que le service est sain. nginx répond au chemin racine par `200` dès que
   la révision dessert le trafic — il n'y a pas de base de données ni de backend à
   attendre :

   ```bash
   curl -sI "$SERVICE_URL/" | head -1     # expect: HTTP/2 200
   ```

2. Ouvrez `$SERVICE_URL` dans un navigateur. Le tableau blanc se charge immédiatement — il n'y
   a pas de connexion, pas de compte administrateur et pas de configuration initiale.
   Dessinez quelque chose et utilisez **Export** (menu → Export) pour enregistrer un
   fichier `.excalidraw`, PNG ou SVG ; c'est le seul mécanisme de persistance, les dessins
   n'existant autrement que dans le stockage local du navigateur.

3. Notez que la fonctionnalité de collaboration en temps réel " lien partagé " (shareable
   link) n'est **pas** disponible — elle dépend d'un serveur WebSocket `excalidraw-room` séparé
   que ce module ne déploie pas. L'édition mono-utilisateur fonctionne pleinement sans
   configuration supplémentaire.

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions** (chaque déploiement crée une révision
   immuable ; le trafic bascule vers la révision saine la plus récente) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant le paramètre max-instance et en cliquant sur
   **Update** sur la page des détails du déploiement — le module gère la spécification
   du service, la mise à l'échelle est donc une modification de configuration, et non
   une modification manuelle `gcloud` (une modification manuelle serait annulée lors du
   prochain apply). `min_instance_count` est forcé à `0` par le wrapper : Excalidraw ne nécessite
   aucun traitement en arrière-plan à maintenir au chaud, la mise à l'échelle à zéro est
   donc toujours activée et les déploiements inactifs ne coûtent rien. Chaque requête
   étant servie de manière identique à partir de fichiers statiques, il n'y a pas
   d'affinité de session à prendre en compte lors de la mise à l'échelle horizontale.

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version
   dans la plateforme RAD et en l'appliquant via **Update** ; une nouvelle image est
   construite à partir d'un nouveau tag `excalidraw/excalidraw` et une nouvelle révision est déployée.
   L'application ne conservant aucun état côté serveur, les mises à niveau et les
   retours arrière (rollbacks) sont triviaux — le trafic peut être redirigé vers une
   révision précédente à tout moment sans problème de cohérence des données.

4. **Confirmer qu'il n'y a rien d'autre à gérer :** contrairement à la plupart des
   modules, Excalidraw ne comporte aucun secret, job de sauvegarde ou base de données
   à inspecter :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~excalidraw"          # (none)
   gcloud sql instances list --project="$PROJECT" --filter="name~excalidraw"    # (none)
   gcloud run jobs list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~excalidraw"                                       # (none)
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) (journaux d'accès/d'erreur nginx) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur et de la mémoire. L'application étant un serveur de fichiers statiques, la latence doit être régulièrement faible et l'utilisation du processeur minimale. Le module met également en place un **test de disponibilité** (uptime check) ; confirmez qu'il est au vert dans Monitoring → Uptime checks, et examinez Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance les plus fréquents. Il s'agit de
diagnostics au niveau de la plateforme qui ne changent pas avec les versions
d'Excalidraw.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour y détecter les erreurs de démarrage. La sonde de vivacité cible la racine `/`, à laquelle nginx doit répondre en une ou deux secondes — une sonde qui échoue de manière persistante indique presque toujours un problème de conteneur ou d'image, et non une dépendance de l'application (il n'y a pas de base de données à attendre).
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **La sonde de disponibilité (readiness) n'aboutit jamais / mauvais port :** confirmez que le port d'écoute de la révision en cours d'exécution correspond au port nginx intégré (`80`) — ceci est figé dans l'image et ne doit pas être modifié via `container_port` :
  ```bash
  gcloud run services describe "$SERVICE" --region="$REGION" \
    --format='value(spec.template.spec.containers[0].ports[0].containerPort, spec.template.spec.containers[0].image)'
  ```
- **`Image not found` :** confirmez que `container_image_source` est défini sur `custom` (valeur par défaut) et que l'historique Cloud Build indique un build et un push réussis vers Artifact Registry.
- **Échec du build de l'image :** consultez l'historique Cloud Build pour afficher les journaux du build en échec.
- **403 / erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution.
- **Tableau blanc inaccessible depuis un navigateur :** confirmez que `ingress_settings` est réglé sur `all` (valeur par défaut) — `internal` restreint l'accès au VPC uniquement.
- **La collaboration en temps réel ne fonctionne pas :** c'est le comportement attendu — le module ne déploie pas le serveur WebSocket `excalidraw-room` distinct requis par la fonctionnalité de lien partagé.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques aux paramètres (notamment le port fixe et la signification du tag `latest`).

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD « oublie » le déploiement). Cette action supprime tout ce que le module a créé — le service Cloud Run et son image Artifact Registry. Il n'y a pas de base de données Cloud SQL, de secret Secret Manager ou de bucket GCS à nettoyer, puisqu'aucun n'a été créé. Les ressources gérées par **Services_GCP** (le VPC, le registre partagé) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module construit et met en miroir l'image statique, et approvisionne le service Cloud Run — sans base de données, secrets ni stockage |
| 2 — Accéder et vérifier | Manual | Le test de santé réussit instantanément ; le tableau blanc se charge sans connexion ni configuration |
| 3 — Exploiter | Manual | Inspection des révisions, mise à l'échelle (mise à zéro forcée), mise à jour de la version — aucun secret, base de données ou sauvegarde à gérer |
| 4 — Observer | Manual | Interrogation de Cloud Logging ; consultation des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manual | Diagnostic des problèmes de révision, de port, de build et d'accès |
| 6 — Supprimer | Automated | La suppression (Delete / Corbeille) retire toutes les ressources du module |
