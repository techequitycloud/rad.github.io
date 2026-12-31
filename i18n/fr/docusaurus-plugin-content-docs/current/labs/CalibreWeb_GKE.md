---
title: "Calibre-Web sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Calibre-Web sur GKE Autopilot dans votre propre projet Google Cloud (installation guidée, vérification, opérations, observabilité et suppression)."
---
<!-- translated-from: docs/labs/CalibreWeb_GKE.md @ 2ea88681 sha256:b7d7f893e3df -->

# Calibre-Web sur GKE Autopilot — Guide de lab {#calibre-web-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/CalibreWeb_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

Calibre-Web est une application web auto-hébergée pour parcourir, lire et télécharger des livres électroniques depuis une bibliothèque Calibre. Elle propose un lecteur intégré au navigateur, un flux OPDS et la synchronisation Kobo par-dessus l'image amont LinuxServer.io. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Calibre-Web on GKE Autopilot** sur Google Cloud : déploiement, accès et vérification, exploitation au jour le jour, observabilité, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Calibre-Web. Pour consulter la liste complète des services provisionnés et chaque paramètre de configuration (organisé par groupe), reportez-vous au [Guide de configuration](https://docs.radmodules.dev/docs/modules/CalibreWeb_GKE) — ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution.
- Effectuer des opérations de jour 2 — inspecter le StatefulSet et le PVC, et gérer la connexion administrateur.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable : la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- La **CLI gcloud** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` terminés.
- Les droits IAM **Propriétaire du projet** (Project Owner) ou équivalents sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir un code de vérification** (Get verification code), exécutez les commandes affichées en tant que propriétaire du projet, puis cliquez sur **Vérifier** (Verify)) et d'attribuer le rôle de **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de dimensionnement et de version des tâches de jour 2 — se modifient ensuite via **Mettre à jour** (Update) sur la page du déploiement après avoir coché **Activer le mode avancé** (Enable advanced mode), accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Catalogue de solutions → Modules RAD** (Solutions → Solution Catalog → RAD modules) dans la navigation supérieure de la plateforme RAD, ouvrez **Calibre-Web (GKE)** depuis la liste des **Modules de la plateforme** (Platform Modules) pour lancer la configuration, choisissez **Formulaire de configuration** (Configuration Form) sous *Comment souhaitez-vous configurer ce déploiement ?* (How would you like to configure this deployment ? — le formulaire s'ouvre sur l'**Assistant conversationnel** (Conversational Assistant) si vous disposez de crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/CalibreWeb_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. L'interface web est accessible de l'extérieur par défaut, à l'adresse `https` de la Gateway (voir la tâche 2). Définissez `application_domains` uniquement si vous souhaitez utiliser votre propre nom d'hôte. Cliquez sur **Déployer le module** (Deploy Module), examinez le coût estimé dans la boîte de dialogue de **Confirmation du déploiement** (Deployment Confirmation) lorsqu'elle apparaît et cliquez sur **Soumettre** (Submit) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirmer** (Confirm)), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme compile et met en miroir l'image conteneur (épinglée à un tag `0.6.24` connu et stable lorsque `application_version = "latest"`), déploie un **StatefulSet** dans le cluster GKE Autopilot (sélectionné automatiquement car `stateful_pvc_enabled =
   true`), provisionne un Persistent Volume Claim (PVC) par bloc et par pod monté sur `/config`, ainsi qu'un secret Secret Manager (`CALIBRE_ADMIN_PASSWORD`). Il n'y a pas de base de données ni de job d'initialisation — Calibre-Web gère son propre stockage SQLite au premier démarrage. Les premiers déploiements prennent généralement **entre 5 et 15 minutes** (principalement pour le build du conteneur et le provisionnement du PVC).

3. Connectez-vous au cluster et découvrez l'espace de noms (namespace) à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep calibreweb | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get statefulset,pods,svc,pvc -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail est en cours d'exécution :

   ```bash
   kubectl get statefulset,pods -n "$NS"
   ```

2. Trouvez comment l'atteindre. Par défaut (`enable_custom_domain = true`), une **Gateway** publie le site et le Service lui-même n'a pas d'adresse publique. Lorsque `application_domains` est vide, l'adresse est `https://<ip-with-dashes>.nip.io` :

   ```bash
   kubectl get svc,gateway,httproute -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   # While the certificate is still being issued, use a port-forward instead:
   kubectl port-forward -n "$NS" svc/<service-name> 8083:8083
   ```

3. Confirmez que le service est sain. Les sondes de démarrage et de vivacité (liveness) de Calibre-Web ciblent toutes deux le chemin racine, qui sert la page de connexion sans authentification :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/"   # expect 200
   ```

4. Ouvrez l'adresse dans un navigateur. Connectez-vous en tant que `admin` avec le mot de passe généré depuis Secret Manager, puis modifiez-le dans l'interface de Calibre-Web si vous le souhaitez (Administration (Admin) → Modifier l'utilisateur (Edit User)) :

   ```bash
   SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~admin-password" \
     --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$SECRET" --project="$PROJECT"
   ```

5. Ajoutez des livres. La bibliothèque est prête et vide. Activez **Activer les chargements** (Enable Uploads) sous Administration (Admin) → Modifier la configuration de base (Edit Basic Configuration) → Configuration des fonctionnalités (Feature Configuration), puis utilisez le bouton **Charger** (Upload). Les livres sont conservés dans `/config/books`.

---

## Tâche 3 — Exploiter et maintenir en fonctionnement (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez la charge de travail, son PVC et le PodDisruptionBudget :**

   ```bash
   kubectl get statefulset,pods,pvc,pdb -n "$NS"
   kubectl describe statefulset -n "$NS"
   ```

2. **N'augmentez pas `max_instance_count` au-delà de `1`.** Les `volumeClaimTemplates` du StatefulSet donnent à chaque réplica son propre PVC indépendant — un scaling horizontal (scale-up) ne partage **pas** `/config` entre les pods ; cela duplique silencieusement la bibliothèque et la configuration en copies séparées et non synchronisées par pod. Le scaling est une modification de configuration dans la plateforme RAD (modifiez les paramètres d'instances min/max et cliquez sur **Mettre à jour** (Update)), et non un `kubectl scale` manuel — une modification manuelle serait annulée lors du apply suivant.

3. **Mettez à jour la version de l'application** en modifiant le paramètre de version dans la plateforme RAD et en l'appliquant via **Mettre à jour** (Update) ; une nouvelle image est compilée (épinglée via l'ARG de build `CALIBREWEB_VERSION` spécifique à l'application) et une mise à jour propagée (rolling update) remplace le pod.

4. **Inspectez le PVC `/config` et son disque sous-jacent :**

   ```bash
   kubectl describe pvc -n "$NS" -l app=<service-name>
   gcloud compute disks list --project="$PROJECT" --filter="name~calibreweb"
   ```

   La StorageClass par défaut (`standard-rwo`) repose sur des SSD et consomme le quota régional `SSD_TOTAL_GB` strict ; envisagez l'utilisation de `stateful_pvc_storage_class = "rad-hdd-rwo"` (HDD) si vous exécutez une campagne d'applications GKE avec état dans le même projet. Réduire la charge de travail à zéro (scale-to-zero) ne libère **pas** le PVC — seule sa suppression (ou celle de l'espace de noms) le permet.

5. **Gérez les secrets et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~calibreweb"
   kubectl get jobs -n "$NS"   # user-supplied jobs, and the last runs of the scheduled backup ("$SERVICE"-files-export)
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" statefulset/<service-name> --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods, les compteurs de redémarrage et l'utilisation des PVC. Les tests de disponibilité (uptime checks) sont **désactivés par défaut** (`uptime_check_config.enabled = false`) — activez-en un dans la plateforme RAD si vous souhaitez des alertes de disponibilité automatisées (nécessite la configuration d'un accès externe, conformément à la tâche 2).

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Calibre-Web.

- **Pod non prêt / CrashLoopBackOff :** inspectez les événements et les journaux. La sonde de démarrage cible `/` (la page de connexion, `200`, sans authentification requise) avec un délai généreux de `failure_threshold=10` à `period=10s`, de sorte qu'un conteneur à démarrage lent a toujours le temps de réussir.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Échec de la connexion :** utilisez `admin` avec la valeur `CALIBRE_ADMIN_PASSWORD` provenant de Secret Manager. Le mot de passe de l'image amont, `admin123`, ne fonctionne pas ici.
- **Aucun accès externe :** vérifiez si la Gateway possède une adresse (`kubectl get gateway -n "$NS"`) et si son certificat est actif ; l'émission d'un nouveau certificat peut prendre jusqu'à une heure (voir la tâche 2).
- **PVC bloqué `Pending` / quota `SSD_TOTAL_GB` dépassé :** vérifiez l'utilisation actuelle du disque et envisagez de basculer `stateful_pvc_storage_class` vers `rad-hdd-rwo` (HDD) sur un projet soumis à des quotas stricts ; rappelez-vous qu'une réduction à zéro ne libère pas les PVC existants.
  ```bash
  kubectl describe pvc -n "$NS"
  gcloud compute disks list --project="$PROJECT"
  ```
- **Suspicion de fork des données après un scale-up :** si `max_instance_count` a été augmenté au-delà de `1`, chaque pod détient un `/config` indépendant et non synchronisé — vérifiez `kubectl get pvc -n "$NS"` pour détecter la présence de plusieurs PVC et remédiez-y en désignant les données d'un seul pod comme faisant autorité avant de ramener le nombre de réplicas à `1`.
- **Erreurs de tirage d'image (image pull) :** confirmez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la récupérer.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du Guide de configuration pour connaître les spécificités de certains paramètres. Notez deux divergences confirmées entre la documentation et le code source à garder à l'esprit lors du dépannage : la description de la variable `liveness_probe` (héritée du socle partagé) mentionne un point de terminaison `/health` que Calibre-Web n'expose pas (le chemin réellement configuré est `/` — ne le remplacez pas par `/health`), et la description de la sortie `calibreweb_url` du module Cloud Run jumeau contient une référence obsolète hors sujet à une "API REST (port 6333)" — non applicable à la sortie `service_url` de la variante GKE, qui correspond simplement à l'adresse normale pour atteindre la charge de travail conformément à `service_type`.

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Déploiements** (Deployments), ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Supprimer** (Delete)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purger** (Purge) (depuis la même boîte de dialogue de suppression) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé — la charge de travail et l'espace de noms Kubernetes, le PVC par pod (et son disque sous-jacent, ainsi que votre bibliothèque de livres électroniques et les bases de données SQLite de Calibre-Web, puisqu'elles résident uniquement sur ce volume), le secret `CALIBRE_ADMIN_PASSWORD` et les images d'Artifact Registry. Les ressources possédées par **Services_GCP** (le VPC, le cluster GKE, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module déploie un StatefulSet avec un PVC par bloc et par pod sur `/config`, et un secret Secret Manager pour le mot de passe administrateur ; pas de base de données |
| 2 — Accéder et vérifier | Manuel | Connexion au cluster ; confirmation/configuration de l'accès externe ; connexion en tant que `admin` avec le mot de passe de Secret Manager |
| 3 — Exploiter | Manuel | Inspection du StatefulSet et du PVC, maintien de `max_instance_count=1`, mise à jour de la version, surveillance du quota SSD |
| 4 — Observer | Manuel | Interrogation de Cloud Logging ; examen des métriques de Cloud Monitoring (test de disponibilité optionnel, désactivé par défaut) |
| 5 — Dépanner | Manuel | Diagnostic des pods, de la connexion, des entrées (ingress), des PVC/quotas et des problèmes de tirage d'image ; signalement de deux divergences connues entre la doc et le code |
| 6 — Supprimer | Automatisé | La suppression (corbeille) efface toutes les ressources du module, y compris le PVC et son disque contenant la bibliothèque de livres électroniques et l'état SQLite |
