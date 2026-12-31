---
title: "Headscale on GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Headscale sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Headscale_GKE.md @ ce7fdd13 sha256:35572aec885e -->

# Headscale on GKE Autopilot — Guide de lab {#headscale-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Headscale_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** 30 à 45 minutes

Headscale est une implémentation open-source et auto-hébergée du serveur de coordination Tailscale — le plan de contrôle d'un VPN maillé WireGuard privé, compatible avec les clients Tailscale officiels. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Headscale on GKE Autopilot** sur Google Cloud : le déployer, y accéder et le vérifier, enregistrer votre premier client, l'exploiter au quotidien, l'observer, diagnostiquer les problèmes courants et le supprimer. Contrairement à la plupart des modules de ce catalogue, il n'y a **aucune configuration de base de données externe** à attendre — Headscale est entièrement autonome autour d'un fichier SQLite intégré, sauvegardé ici par un véritable PVC de stockage par blocs.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les concepts de mise en réseau Tailscale/WireGuard. Pour obtenir la liste complète des services provisionnés et de chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Headscale_GKE) — ce lab ne duplique volontairement pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution, y compris son véritable point de terminaison `/health`.
- Créer le premier utilisateur Headscale et une clé de pré-authentification via `kubectl exec`, et enregistrer un véritable client Tailscale auprès du serveur.
- Effectuer des opérations de jour 2 — inspecter le StatefulSet et le PVC, comprendre pourquoi la mise à l'échelle horizontale ne s'applique pas, et mettre à jour la version.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- Le rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé pour vous par RAD, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifient ensuite à l'aide de **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à l'échelle et modifications n'entraînent jamais de frais de module.
- Un **accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- *(Facultatif, pour la Tâche 2)* le [client Tailscale](https://tailscale.com/download) installé sur un appareil que vous pouvez utiliser pour tester un enregistrement réel.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automatisé] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Headscale (GKE)** depuis la liste **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous possédez des crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Configurez uniquement ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Headscale_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Laissez `stateful_pvc_enabled
   = true` (valeur par défaut) — c'est ce qui donne à la base de données SQLite de Headscale un véritable support de verrouillage de fichiers. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue de confirmation du déploiement lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec des journaux en temps réel.

2. La plateforme construit l'image Headscale personnalisée (une image de base amont construite avec `ko` intégrant une configuration figée), provisionne le StatefulSet GKE avec son PVC de stockage par blocs par pod (monté sur `/var/lib/headscale`), une IP statique réservée et un Ingress Gateway API pour un nom d'hôte personnalisé. Il n'y a **aucune instance Cloud SQL ni aucun job d'initialisation de base de données** à attendre — SQLite se crée de lui-même au premier démarrage — de sorte que les premiers déploiements s'achèvent généralement en **10 à 45 minutes** environ (le provisionnement du cluster et de la Gateway représente la majeure partie du temps).

3. Connectez-vous au cluster et découvrez l'espace de noms à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep headscale | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get statefulset,pods,pvc,svc -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manuel] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail est en cours d'exécution et trouvez son adresse :

   ```bash
   kubectl get pods,pvc -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   Un nouveau certificat peut prendre jusqu'à une heure. D'ici là, `https` ne répond pas ; utilisez `kubectl port-forward` vers le Service si vous ne souhaitez pas attendre.

2. Confirmez que le service est sain. Headscale expose un véritable point de terminaison de santé non authentifié :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"   # expect 200
   ```

3. Vérifiez les journaux de démarrage pour y trouver la séquence de confirmation produite par un premier démarrage sain :

   ```bash
   POD=$(kubectl get pods -n "$NS" -o jsonpath='{.items[0].metadata.name}')
   kubectl logs -n "$NS" "$POD" --tail=50
   # Look for lines resembling:
   #   ...generating new private key...
   #   ...database opened successfully...
   #   ...listening and serving HTTP...
   ```

4. **Créez le premier utilisateur et une clé de pré-authentification** en exécutant une commande directement dans le pod en cours d'exécution — l'accès shell de GKE simplifie cette étape :

   ```bash
   kubectl exec -n "$NS" "$POD" -- /ko-app/headscale users create myuser

   # --user needs the ID, which the first command shows:
   kubectl exec -n "$NS" "$POD" -- /ko-app/headscale users list
   kubectl exec -n "$NS" "$POD" -- /ko-app/headscale preauthkeys create \
     --user 1 --reusable --expiration 1h
   ```

   Copiez la clé de pré-authentification affichée.

5. **Enregistrez un véritable client Tailscale** (facultatif, nécessite que le client Tailscale soit installé) :

   ```bash
   tailscale up --login-server="$URL" --authkey=<preauthkey-from-step-4>
   # or, if a custom domain is configured:
   # tailscale up --login-server="https://<your-domain>" --authkey=<preauthkey>
   ```

   L'appareil doit se connecter et apparaître dans le registre des nœuds de Headscale.

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez la charge de travail** — le StatefulSet, le pod et le PVC qui sauvegarde SQLite :

   ```bash
   kubectl get statefulset,pods,pvc -n "$NS"
   kubectl describe statefulset -n "$NS"
   ```

2. **La mise à l'échelle ne fonctionne pas de la même manière que pour les autres modules.**
   `max_instance_count` est strictement épinglé à `1` à l'intérieur de `Headscale_Common` — modifier le paramètre `max_instance_count` dans la plateforme RAD n'a **aucun effet** ; Headscale ne prend pas en charge le mode actif-actif et deux rédacteurs écrivant simultanément sur le même fichier SQLite le corrompraient. `min_instance_count = 0` (par défaut) active la mise à l'échelle à zéro (scale-to-zero).

3. **Mettez à jour la version de l'application** en modifiant le paramètre `application_version` dans la plateforme RAD et en appliquant les changements via **Update** ; une nouvelle image est construite à partir de la base amont épinglée `headscale/headscale:<version>-debug` et une mise à jour glissante (rolling update) remplace le pod.

4. **Inspectez la classe de stockage (storage class) et la taille du PVC** (utile si vous atteignez un jour une limite de quota ailleurs dans ce projet — le PVC de Headscale utilise par défaut le disque dur HDD `pd-standard`, puisant dans le quota le plus large `DISKS_TOTAL_GB` et non dans le quota strict `SSD_TOTAL_GB` avec lequel d'autres modules dotés d'état de ce catalogue entrent en concurrence) :

   ```bash
   kubectl get pvc -n "$NS" -o wide
   ```

5. **Listez les nœuds enregistrés :**

   ```bash
   kubectl exec -n "$NS" "$POD" -- /ko-app/headscale nodes list
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$POD" --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods ainsi que le nombre de redémarrages (qui doit rester stable — Headscale est léger). Le module peut provisionner un **test de disponibilité** (uptime check) sur `/health` (lorsqu'il est activé) ; consultez Surveillance (Monitoring) → Tests de disponibilité (Uptime checks).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour faire face aux modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas selon les versions de Headscale.

- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les journaux. Une erreur de validation de configuration est la cause la plus fréquente — Headscale 0.26.1 échoue brutalement en cas d'absence de `noise.private_key_path` ou de bloc `dns:` incomplet ; ces deux points sont déjà gérés correctement dans le fichier `config.yaml` fourni.
  ```bash
  kubectl describe pod -n "$NS" "$POD"          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" "$POD" --previous       # logs from the crashed container
  ```
- **Erreurs liées au PVC :** contrairement à la variante Cloud Run, ce module utilise par défaut un véritable PVC de type bloc (`stateful_pvc_enabled = true`), vous ne devriez donc **pas** voir d'erreurs d'écriture gcsfuse (`BufferedWriteHandler.OutOfOrderError`) ici — si c'est le cas, vérifiez si `stateful_pvc_enabled` a été remplacé par `false` pour ce déploiement (ce qui revient au montage GCS-Fuse et réintroduit le même risque documenté pour `Headscale_CloudRun`).
- **Le client Tailscale ne parvient pas à s'enregistrer / `tailscale up` échoue :** confirmez `enable_iap = false` (IAP requiert une identité Google que la CLI `tailscale` ne peut pas présenter) et vérifiez que l'adresse est réellement joignable :
  ```bash
  kubectl get gateway,httproute -n "$NS"
  gcloud compute addresses list --project="$PROJECT"
  ```
- **Pod en attente / pas d'adresse :** vérifiez les événements `kubectl describe pod` à la recherche de problèmes de ressources ou de quotas, et confirmez que l'IP statique réservée et la Gateway ont toutes deux été provisionnées avec succès.
- **Erreurs de récupération d'image (image pull) :** confirmez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la récupérer.

Consultez la section *Pièges* (Pitfalls) du Guide de configuration pour connaître les pièges spécifiques à certains paramètres, notamment la règle critique selon laquelle `server_url` ne doit pas changer une fois que les clients se sont enregistrés, et que `stateful_pvc_enabled` doit rester `true`.

---

## Tâche 6 — Supprimer [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé — le StatefulSet Kubernetes, l'espace de noms et le PVC (et avec eux, l'ensemble du registre de nœuds et la clé privée Noise — chaque client précédemment enregistré devrait se réenregistrer auprès d'un nouveau déploiement), l'IP statique réservée et les images Artifact Registry. Les ressources possédées par **Services_GCP** (le VPC, le cluster GKE, le registre partagé) sont gérées séparément et ne sont pas supprimées ici. Rappelez-vous la règle valable pour l'ensemble du catalogue : réduire la charge de travail à zéro réplica ne libère **pas** le PVC — seule la suppression du déploiement (ou du PVC/espace de noms directement) le permet.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module construit l'image personnalisée et provisionne le StatefulSet + le PVC de type bloc, l'IP statique réservée et la Gateway ; pas de Cloud SQL, pas de job d'initialisation |
| 2 — Accéder et vérifier | Manuel | Connexion au cluster ; `/health` renvoie 200 ; création du premier utilisateur + clé de pré-authentification via `kubectl exec` ; enregistrement d'un véritable client Tailscale |
| 3 — Exploiter | Manuel | Inspection du StatefulSet/PVC ; compréhension de la raison pour laquelle `max_instance_count` n'a aucun effet ; mise à jour de la version ; listage des nœuds |
| 4 — Observer | Manuel | Interrogation de Cloud Logging ; examen des métriques de Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manuel | Diagnostic des problèmes de pod, de PVC, d'enregistrement des clients et de récupération d'image |
| 6 — Supprimer | Automatisé | Delete (Corbeille) supprime toutes les ressources du module, y compris le registre de nœuds |
