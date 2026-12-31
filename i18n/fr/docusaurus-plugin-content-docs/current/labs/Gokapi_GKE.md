---
title: "Gokapi sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer Gokapi sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/Gokapi_GKE.md @ ce7fdd13 sha256:13e078aedd97 -->

# Gokapi sur GKE Autopilot — Guide de lab {#gokapi-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Gokapi_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 90 minutes

Gokapi est un serveur de partage de fichiers léger et auto-hébergé écrit en Go — une
alternative auto-hébergée à WeTransfer, générant des liens de téléchargement partageables avec
une date d'expiration optionnelle, des limites du nombre de téléchargements et une protection par mot de passe. Ce lab vous
guide à travers tout le cycle de vie opérationnel du module **Gokapi on GKE Autopilot**
sur Google Cloud : déployez-le, accédez-y et vérifiez-le, exploitez-le au quotidien,
observez-le, diagnostiquez les problèmes courants et supprimez-le.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non
sur les fonctionnalités du produit Gokapi. Pour la liste complète des services provisionnés et
chaque paramètre de configuration (organisés par groupe), consultez le
[Guide de configuration](https://docs.radmodules.dev/docs/modules/Gokapi_GKE) —
ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution, puis vous connecter en tant qu'
  administrateur.
- Effectuer des opérations de jour 2 — inspecter la charge de travail, dimensionner correctement, mettre à jour la
  version et gérer la clé API optionnelle et le stockage PVC.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et
  les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer
  vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà
  dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir
  la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et
  `gcloud auth application-default login` effectués.
- Le rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de dimensionnement et de version des tâches de jour 2 — se modifient ensuite via **Update** (Mettre à jour) sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont compris dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Gokapi (GKE)**
   depuis la liste des **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous possédez des crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id`
   et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le
   [Guide de configuration](https://docs.radmodules.dev/docs/modules/Gokapi_GKE)
   documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement
   avec les logs en temps réel.

2. La plateforme déploie Gokapi dans le cluster GKE Autopilot sous forme de **StatefulSet** à
   un seul réplica avec une Persistent Volume Claim en bloc de 20 Gio montée à `/data` —
   ce PVC assure la persistance de Gokapi tant pour sa base de données SQLite interne que pour
   chaque fichier téléchargé (il n'y a pas d'instance Cloud SQL ; `database_type` est fixé
   à `NONE`). Une passerelle Kubernetes (Gateway) avec une IP externe statique réservée est
   provisionnée par défaut (`enable_custom_domain = true`, `reserve_static_ip =
   true`), offrant à Gokapi un point de terminaison public clé en main. Aucun
   job d'initialisation de base de données ne s'exécute — Gokapi gère son propre stockage. Comme
   il n'y a pas d'instance Cloud SQL à provisionner, les premiers deploys sont considérablement
   plus rapides que pour les modules adossés à une base de données — généralement **10 à 20 minutes**, dominés
   par le provisionnement des nœuds, le build de l'image et la propagation de la passerelle.

3. Connectez-vous au cluster et découvrez l'espace de noms avec des filtres agnostiques quant au nom :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep gokapi | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all,statefulset,pvc -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail s'exécute et trouvez son adresse publique. Le
   point d'entrée public est la passerelle (Gateway/HTTPRoute) ; le service Kubernetes sous-jacent
   est `ClusterIP` :

   ```bash
   kubectl get pods,svc,statefulset,pvc -n "$NS"
   kubectl get gateway,httproute -n "$NS"
   gcloud compute addresses list --project="$PROJECT"   # the reserved static IP
   ```

   Le nom d'hôte par défaut est `<reserved-ip>.nip.io`, sauf si un domaine personnalisé a
   été configuré via `application_domains`.

2. Confirmez que le service est actif. Les sondes de santé de Gokapi ciblent la racine publique, une
   simple requête `curl` constitue donc un test de vivacité suffisant (aucun point de terminaison d'API ni authentification requis) :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "http://<reserved-ip>.nip.io/"   # expect 200
   ```

3. Lisez le mot de passe administrateur généré (le nom du secret correspond également à la sortie de
   déploiement `admin_password_secret`) :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~gokapi AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Ouvrez `http://<reserved-ip>.nip.io/admin` dans un navigateur, connectez-vous en tant qu'`admin` avec ce
   mot de passe, puis modifiez-le. Le compte a été créé avant que le service ne soit joignable, il n'y a
   donc pas d'assistant d'installation à compléter. Le secret conserve l'ancienne valeur.

4. Confirmez que les données atterrissent effectivement sur le PVC une fois que vous avez utilisé l'interface utilisateur pour
   télécharger un fichier :

   ```bash
   POD=$(kubectl get pods -n "$NS" -o jsonpath='{.items[0].metadata.name}')
   kubectl exec -n "$NS" "$POD" -- ls -la /data/config /data/data
   ```

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — StatefulSet, pod et PVC :

   ```bash
   kubectl get statefulset,pods,pvc -n "$NS"
   kubectl describe statefulset -n "$NS"
   ```

2. **Ne dimensionnez pas au-delà d'un pod.** `min_instance_count = 1` /
   `max_instance_count = 1` constitue une limite opérationnelle stricte, et non une valeur par défaut modifiable —
   la base de données SQLite de Gokapi ne gère qu'un seul écrivain sans clustering ni
   mécanisme de réplication. Augmenter `max_instance_count` risque donc d'entraîner la corruption de la base de données et
   des téléchargements incohérents. Il n'y a rien à configurer ici ; laissez les deux valeurs à 1.

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version dans la plateforme
   RAD et en l'appliquant via **Update**. Le Dockerfile de Gokapi associe le paramètre par défaut
   `latest` de la plateforme à un tag épinglé et réputé stable (`v2.2.4`) via un
   argument de build spécifique à l'application. Laisser la version à `latest` est donc sûr et
   reproductible ; épinglez-la explicitement si vous avez besoin d'une autre version. Une nouvelle image
   est compilée et le pod unique du StatefulSet est remplacé.

4. **Gérer la clé API optionnelle de l'opérateur et le stockage sur PVC :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~api-key"
   kubectl get pvc -n "$NS"
   ```

   La clé API (présente uniquement si `enable_api_key = true` a été définie lors du déploiement)
   n'est qu'une commodité — les vraies clés API de téléchargement/versement de Gokapi sont normalement
   générées depuis l'interface d'administration après la configuration. Elle est injectée en tant que secret Kubernetes natif
   et exposée via la sortie de module `gokapi_api_key_secret_id`.

5. **Inspecter directement le contenu du PVC** pour obtenir un instantané de l'état persisté
   (il n'y a pas de session de base de données à ouvrir — Gokapi ne possède pas d'instance Cloud SQL) :

   ```bash
   kubectl exec -n "$NS" statefulset/<service-name> -- ls -la /data/config /data/data
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" statefulset/<service-name> --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la
   mémoire des pods (Gokapi est un binaire Go léger, attendez-vous donc à une faible
   utilisation en régime permanent), le nombre de redémarrages et l'utilisation du disque PVC. Le module peut
   provisionner un **test de disponibilité (uptime check)** (désactivé par défaut) ; examinez Monitoring →
   Uptime checks et Alerting → Policies si cette option est activée.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de
diagnostics au niveau de la plateforme qui ne changent pas selon les versions de Gokapi.

- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux. Les sondes de
  démarrage et de vivacité ciblent toutes deux `/` (non authentifié, sans dépendance vis-à-vis d'une
  base de données externe), de sorte qu'un échec ici indique généralement un problème au niveau du montage du PVC ou du placement plutôt que de l'application elle-même.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **PVC bloqué en état `Pending` / `Quota 'SSD_TOTAL_GB' exceeded` :** le PVC
  par défaut `stateful_pvc_storage_class = "standard-rwo"` utilise des SSD et consomme le quota
  régional de SSD (souvent restrictif). Le profil d'E/S de Gokapi ne nécessite pas de IOPS de niveau SSD — remplacez-le par des HDD avec `-var stateful_pvc_storage_class=rad-hdd-rwo` si
  le quota est insuffisant.
  ```bash
  kubectl get pvc -n "$NS"
  kubectl describe pvc -n "$NS" <pvc-name>
  ```
- **Pas d'IP externe / passerelle injoignable :** confirmez que `enable_custom_domain` et
  `reserve_static_ip` sont tous deux réglés sur `true`, et qu'une IP statique a
  bien été réservée :
  ```bash
  kubectl get gateway,httproute -n "$NS"
  gcloud compute addresses list --project="$PROJECT"
  ```
- **Le mot de passe de Secret Manager ne fonctionne pas :** le secret ne contient que le premier
  mot de passe défini lors de `admin`. Il ne change pas lorsque le mot de passe est modifié dans Gokapi, et
  un site configuré au préalable ne l'utilise pas.
- **Secret de clé API optionnelle introuvable :** confirmez que `enable_api_key` a été défini sur
  `true` lors du déploiement — sa valeur par défaut est `false` et aucun secret n'est créé
  dans le cas contraire.
- **Erreurs de tirage d'image (image pull) :** confirmez que l'image existe dans Artifact Registry et que le
  compte de service du nœud peut la récupérer.

Consultez la section *Pièges de configuration et valeurs par défaut judicieuses* du Guide de configuration
pour connaître les spécificités liées à certains paramètres (y compris pourquoi `max_instance_count` et
`stateful_pvc_mount_path` doivent conserver leurs valeurs par défaut).

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé — le
StatefulSet Kubernetes, l'espace de noms, le PVC (et avec lui la base de données SQLite et chaque
fichier téléchargé), le bucket de sauvegardes contenant les sauvegardes planifiées de ce disque (copiez
d'abord une archive si vous souhaitez en conserver une), les secrets du mot de passe
administrateur et de la clé API optionnelle, ainsi que les images d'Artifact Registry. Les ressources possédées par
**Services_GCP** (le VPC, le cluster GKE, Artifact Registry) sont gérées
séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module déploie un StatefulSet à un seul pod avec un PVC de 20 Gio, une passerelle publique avec une IP statique réservée, et compile l'image épinglée de Gokapi |
| 2 — Accéder et vérifier | Manual | Connexion au cluster ; le test de santé réussit ; connexion en tant qu'`admin` avec le mot de passe provenant de Secret Manager |
| 3 — Exploiter | Manual | Inspection de la charge de travail, maintien du dimensionnement à 1, mise à jour de la version, gestion de la clé API optionnelle/du PVC |
| 4 — Observer | Manual | Interrogation de Cloud Logging ; consultation des métriques de Cloud Monitoring et du test de disponibilité (optionnel) |
| 5 — Dépanner | Manual | Diagnostic des problèmes de pod, de PVC/quota SSD, de passerelle, de connexion et de tirage d'image |
| 6 — Supprimer | Automated | La suppression (Delete/Corbeille) supprime toutes les ressources du module, y compris la base de données SQLite et les fichiers téléchargés |
