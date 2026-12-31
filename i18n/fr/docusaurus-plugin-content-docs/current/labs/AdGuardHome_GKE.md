---
title: "AdGuardHome sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez AdGuardHome sur GKE Autopilot dans votre propre projet Google Cloud — installation guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/AdGuardHome_GKE.md @ ce7fdd13 sha256:dc2ce2bca4ae -->

# AdGuardHome sur GKE Autopilot — Guide de lab {#adguardhome-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/AdGuardHome_GKE)**

> ⚠️ **CRITIQUE — ce module ne dessert pas de DNS.** La valeur principale d'AdGuard Home (le blocage des publicités et des traqueurs DNS à l'échelle du réseau) nécessite que les clients l'interrogent sur le port 53 (TCP+UDP), que le modèle de passerelle HTTP(S) standard de ce module ne peut pas exposer. Ce lab déploie et vérifie **uniquement la console d'administration web** d'AdGuard Home — ne vous attendez pas à ce qu'il agisse comme un résolveur DNS fonctionnel pour de vrais clients.

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 60 minutes

AdGuard Home est un serveur de blocage de publicités et de traqueurs DNS open source à l'échelle du réseau, doté d'une console d'administration web pour gérer les listes de filtres, les règles personnalisées et les paramètres par client. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **AdGuard Home on GKE Autopilot** : déploiement de sa console d'administration web, vérification, exploitation au quotidien, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités de filtrage DNS d'AdGuard Home (qui ne sont pas accessibles dans ce type de déploiement). Pour obtenir la liste complète des services provisionnés et chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/AdGuardHome_GKE) — ce lab ne duplique volontairement pas ces détails afin de rester précis au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la console d'administration en cours d'exécution (et comprendre ce qu'elle ne peut pas faire : servir de vrais DNS).
- Effectuer des opérations de jour 2 (day-2) : inspecter, mettre à l'échelle, mettre à jour et gérer le stockage.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` terminés.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifient ensuite via **Update** (Mettre à jour) sur la page du déploiement, après avoir coché **Enable advanced mode** (Activer le mode avancé), accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automatisé] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **AdGuard Home (GKE)** dans la liste **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous disposez de crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Configurez uniquement ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/AdGuardHome_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet apporté, terminez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot, provisionne deux buckets Cloud Storage (`conf` et `work`, montés via GCS Fuse CSI) et build l'image de conteneur personnalisée. Il n'y a pas de base de données ni de job d'initialisation, ce déploiement est donc plus rapide que la plupart des modules de ce catalogue — généralement **5 à 10 minutes**.

3. Connectez-vous au cluster et découvrez l'espace de noms à l'aide de filtres agnostiques par nom :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep adguardhome | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accès et vérification [Manuel] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail est en cours d'exécution et trouvez son adresse :

   ```bash
   kubectl get pods,svc -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL   (web admin console ONLY — not a DNS resolver)"
   ```

   Un nouveau certificat peut prendre jusqu'à une heure. Jusque-là, `https` ne répond pas ; utilisez `kubectl port-forward` vers le Service si vous ne souhaitez pas attendre.

2. Confirmez que le service répond :

   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' "$URL/"   # expect 200
   ```

3. Lisez le mot de passe administrateur généré depuis Secret Manager :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~adguardhome-admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Ouvrez `$URL` dans un navigateur et connectez-vous en tant que `admin` avec ce mot de passe (la connexion propre à AdGuard Home, et non gérée par RAD). Il n'y a pas d'assistant de configuration : le module a créé l'administrateur au premier démarrage, avant que le site ne soit accessible, et a défini le port de l'interface web sur 3000 (**conservez la valeur 3000** — voir la note sur les pièges ci-dessous). Conservez le mot de passe en lieu sûr : quiconque peut lire le secret peut se connecter en tant que `admin`.

4. Confirmez que la configuration est conservée : déconnectez-vous et rafraîchissez la page — vous devriez arriver sur la page de connexion, et le même mot de passe fonctionne toujours. La configuration est écrite dans le volume GCS persistant `conf`, elle n'est donc pas perdue lors d'un redémarrage de pod.

5. **Rappel :** la fonction de serveur DNS de ce déploiement n'est pas accessible — seule la console d'administration web à laquelle vous venez de vous connecter l'est. Ne configurez pas de véritables appareils pour utiliser l'adresse IP de ce service comme serveur DNS.

---

## Tâche 3 — Exploitation et maintien en conditions opérationnelles (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail :**

   ```bash
   kubectl get deploy,pods -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail, la mise à l'échelle est donc une modification de configuration, pas un `kubectl scale` manuel (une modification manuelle serait annulée lors du apply suivant).

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version sur la plateforme RAD et en l'appliquant via **Update** ; une nouvelle image est buildée et une mise à jour propagée (rolling update) remplace le pod.

4. **Inspecter le stockage :**

   ```bash
   gcloud storage buckets list --project="$PROJECT" --filter="name~adguardhome"
   kubectl describe pod -n "$NS" -l app=adguardhome | grep -A5 Mounts
   ```

---

## Tâche 4 — Observation : Journaux et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Recherchez la bannière de rappel de la portée DNS du point d'entrée près du début des journaux d'un nouveau pod. Filtre pour l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance** — ouvrez les tableaux de bord GKE / Kubernetes et consultez l'utilisation du processeur et de la mémoire des pods ainsi que le nombre de redémarrages. Le module peut provisionner un **test de disponibilité** (lorsqu'il est activé) ; consultez Surveillance → Tests de disponibilité (Uptime checks).

---

## Tâche 5 — Dépannage et débogage [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous risquez le plus de rencontrer.

- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Le pod cesse d'être Ready après avoir modifié le port de l'interface web dans `AdGuardHome.yaml` :** c'est le piège numéro 1 connu du module — la sonde de santé (health probe) et l'URL publique de la plateforme sont fixées à `container_port` (3000). Le module définit le propre port de l'interface web d'AdGuard Home sur 3000 au premier démarrage. S'il a été modifié par la suite, remettez-le à 3000 (modifiez `AdGuardHome.yaml` sur le bucket `conf`) ou définissez `container_port` pour qu'ils correspondent.
- **Le pod ne démarre pas et le journal indique `AdGuard Home was not started` :** le dossier de configuration ne peut pas être lu, ou le site est nouveau et le mot de passe administrateur n'est pas parvenu au pod. Vérifiez le point de montage `conf` et assurez-vous que le secret du mot de passe administrateur existe (tâche 2, étape 3).
- **La configuration ne persiste pas entre les redémarrages de pods :** confirmez que les buckets GCS `conf` et `work` existent et sont montés (section `kubectl describe pod` → Mounts) — vérifiez qu'aucune entrée `gcs_volumes` qui vous est propre ne s'appelle `conf` ou `work` ; une telle entrée remplacerait le point de montage du module.
- **« Est-ce que cela bloque vraiment les publicités sur mon réseau ? »** Non — le serveur DNS de ce déploiement n'est pas accessible depuis l'extérieur du Service du cluster (qui ne transmet que le port HTTP de la console d'administration). C'est normal ; consultez la note CRITIQUE au début de ce guide.
- **Pod en attente (Pending) / pas d'adresse :** vérifiez les événements `kubectl describe pod` pour détecter des problèmes de ressources ou de quotas, et confirmez que la passerelle dispose d'une adresse (`kubectl get gateway -n "$NS"`).
- **Erreurs de tirage d'image (Image pull) :** confirmez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la récupérer.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Suppression [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — la charge de travail Kubernetes et l'espace de noms, les buckets GCS (`conf`, `work`) et les images d'Artifact Registry. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module déploie la charge de travail GKE, deux buckets GCS (`conf`, `work`) et build l'image de conteneur |
| 2 — Accès et vérification | Manuel | Connexion au cluster ; la vérification de santé réussit ; connexion en tant que `admin` avec le mot de passe généré ; confirmation de la persistance de la configuration |
| 3 — Exploitation | Manuel | Inspection de la charge de travail, mise à l'échelle, mise à jour de la version, inspection du stockage |
| 4 — Observation | Manuel | Interrogation de Cloud Logging ; consultation des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépannage | Manuel | Diagnostic des problèmes de pod, de non-concordance de port, de stockage et de planification |
| 6 — Suppression | Automatisé | La suppression (Delete / Corbeille) supprime toutes les ressources du module |
