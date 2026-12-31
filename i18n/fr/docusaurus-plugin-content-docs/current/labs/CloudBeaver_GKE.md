---
title: "CloudBeaver sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez CloudBeaver sur GKE Autopilot dans votre propre projet Google Cloud — installation guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/CloudBeaver_GKE.md @ 2ea88681 sha256:8bd722f82eaa -->

# CloudBeaver sur GKE Autopilot — Guide de lab {#cloudbeaver-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/CloudBeaver_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

CloudBeaver est la console de gestion de bases de données web du projet DBeaver — une interface unique dans le navigateur pour se connecter et interroger PostgreSQL, MySQL, SQL Server, Oracle et de nombreux autres moteurs. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **CloudBeaver sur GKE Autopilot** sur Google Cloud : déployez-le, accédez-y et vérifiez-le, gérez-le au jour le jour, observez-le, diagnostiquez les problèmes courants et supprimez-le.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit CloudBeaver. Pour la liste complète des services provisionnés et chaque paramètre de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/CloudBeaver_GKE) — ce lab ne duplique volontairement pas ces détails afin de rester précis dans le temps.

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution derrière son `ClusterIP` Service par défaut.
- Vous connecter en tant qu'administrateur créé par le module et lire son mot de passe depuis Secret Manager.
- Effectuer des opérations de jour 2 — inspecter le StatefulSet et son bloc PVC, et mettre à jour la version.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` terminés.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir le code de vérification** (**Get verification code**), exécutez les commandes affichées en tant que propriétaire du projet, puis cliquez sur **Vérifier** (**Verify**)) et de donner au compte de service de déploiement RAD le rôle **Propriétaire** (**Owner**). Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de dimensionnement et de version des tâches de jour 2 — sont modifiés ultérieurement avec **Mettre à jour** (**Update**) sur la page du déploiement après avoir coché **Activer le mode avancé** (**Enable advanced mode**), qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Catalogue de solutions → Modules RAD** (**Solutions → Solution Catalog → RAD modules**) dans la navigation supérieure de la plateforme RAD, ouvrez **CloudBeaver (GKE)** depuis la liste **Modules de la plateforme** (**Platform Modules**) pour lancer la configuration, choisissez **Formulaire de configuration** (**Configuration Form**) sous *Comment souhaitez-vous configurer ce déploiement ?* (*How would you like to configure this deployment?*) (le formulaire s'ouvre sur l'**Assistant conversationnel** (**Conversational Assistant**) si vous détenez des crédits achetés ou êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/CloudBeaver_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Déployer le module** (**Deploy Module**), examinez le coût estimé dans la boîte de dialogue de **Confirmation du déploiement** (**Deployment Confirmation**) lorsqu'elle apparaît et cliquez sur **Soumettre** (**Submit**) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirmer** (**Confirm**)), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme construit l'image conteneur (un wrapper léger `FROM dbeaver/cloudbeaver` — pas de point d'entrée personnalisé, le démarrage propre de l'image amont est utilisé tel quel) et déploie un **StatefulSet** à réplica unique (port 8978, 1 vCPU / 1 Gio) dans le cluster GKE Autopilot avec un **disque persistant en mode bloc** (**block Persistent Disk**) par pod monté sur `/opt/cloudbeaver/workspace`. Un bucket Cloud Storage est également déclaré par parité avec la variante Cloud Run, mais ce n'est pas là que réside l'espace de travail. Il n'y a **pas d'instance Cloud SQL, pas de Redis et pas de secret d'application** — CloudBeaver conserve l'intégralité de son propre état sur le PVC en mode bloc. Les premiers déploiements prennent généralement **10 à 20 minutes** (la construction du conteneur et le provisionnement du PVC prédominent — il n'y a pas de base de données à attendre).

3. Connectez-vous au cluster et découvrez l'espace de noms avec des filtres agnostiques quant au nom :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep cloudbeaver | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accéder & vérifier [Manual] {#task-2--access--verify-manual}

1. **Attention au type de Service en premier.** Le module utilise par défaut `service_type = "ClusterIP"` — ce qui est approprié pour une console d'administration de base de données, mais signifie que la charge de travail n'est accessible que depuis l'intérieur du cluster. Confirmez que la charge de travail est en cours d'exécution et vérifiez comment elle est exposée :

   ```bash
   kubectl get pods,svc,statefulset -n "$NS"
   ```

2. Pour un accès rapide sans modifier le déploiement, effectuez un transfert de port vers le Service :

   ```bash
   kubectl port-forward -n "$NS" svc/<service-name> 8978:8978
   curl -s -o /dev/null -w "%{http_code}\n" "http://localhost:8978/"   # expect 200
   ```

   Pour un accès depuis l'extérieur du cluster, utilisez la passerelle (Gateway), qui est active par défaut (`enable_custom_domain = true`) :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   Un nouveau certificat peut prendre jusqu'une heure. D'ici là, `https` ne répond pas ; utilisez `kubectl port-forward` vers le Service si vous ne souhaitez pas attendre.

3. Confirmez que le service est sain. Le chemin de santé de CloudBeaver est `/`, qui renvoie un code HTTP 200 une fois que la machine virtuelle Java (JVM) a fini de démarrer (la sonde de vivacité autorise un délai initial de 15 secondes).

4. Ouvrez l'adresse accessible (l'URL de transfert de port ou `$URL`) dans un navigateur. Le module a déjà créé l'administrateur `cbadmin`, de sorte que personne d'autre ne peut s'approprier le site. Lisez son mot de passe (le nom du secret est également la sortie de déploiement `admin_password_secret`), connectez-vous et modifiez-le dans votre profil utilisateur :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudbeaver AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

5. Après vous être connecté en tant qu'administrateur, ajoutez une connexion de base de données (Nouvelle connexion (New Connection) → choisissez le pilote → fournissez l'hôte/le port/les identifiants). Pour atteindre une base de données privée sur le VPC (y compris la base Cloud SQL partagée provenant de Services_GCP), testez d'abord l'accessibilité depuis l'intérieur du pod :

   ```bash
   kubectl exec -n "$NS" statefulset/<service-name> -- sh -c 'nc -zv <db-private-ip> 5432'
   ```

---

## Tâche 3 — Exploiter & maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez la charge de travail** — StatefulSet, pods et PVC en mode bloc :

   ```bash
   kubectl get statefulset,pods,pvc -n "$NS"
   kubectl describe statefulset -n "$NS"
   ```

2. **Ne procédez pas à un scale-out.** Ce module utilise par défaut `min_instance_count = 1` (évite les démards à froid lents de la JVM ; GKE ne propose pas de scale-to-zero) et `max_instance_count = 1`. L'espace de travail est un **magasin à écriture unique** (une base de données H2 intégrée sur le PVC en mode bloc) — augmenter `max_instance_count` au-delà de 1 risque de le corrompre. Les modifications de dimensionnement, comme toutes les modifications de spécification, passent par **Mettre à jour** (**Update**) sur la page de détails du déploiement, et non par un `kubectl scale` manuel (une modification manuelle serait annulée lors du prochain apply).

3. **Mettez à jour la version de l'application** en modifiant le paramètre de version via **Mettre à jour** (**Update**) sur la page de détails du déploiement ; une nouvelle image est construite à partir de `dbeaver/cloudbeaver:<version>` et une mise à jour propagée (rolling update) remplace le pod. `latest` désigne la version testée `26.3.1` ; pour passer à une version plus récente, définissez son tag exact.

4. **Gérez le stockage et les jobs** — le PVC en mode bloc est le cœur durable du déploiement (connexions enregistrées, utilisateurs, paramètres, base de données de métadonnées intégrée). Il n'y a pas de secret d'application ni de job d'initialisation à vérifier :

   ```bash
   kubectl get pvc -n "$NS"
   kubectl exec -n "$NS" statefulset/<service-name> -- ls -la /opt/cloudbeaver/workspace
   kubectl get jobs -n "$NS"                          # no db-init job; the last runs of the scheduled backup (…-files-export) appear here
   gcloud secrets list --project="$PROJECT" --filter="name~cloudbeaver"   # expect none
   ```

5. **Il n'y a pas de base de données d'application à gérer.** `database_type = "NONE"` — pas d'instance Cloud SQL, pas de job db-init, pas de secret de mot de passe de base de données. Les bases de données que CloudBeaver *gère* sont des cibles externes que vous enregistrez dans son interface utilisateur.

---

## Tâche 4 — Observer : Journaux & Surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" statefulset/<service-name> --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods (surveillez la mémoire — CloudBeaver est basé sur Java), les nombres de redémarrages et l'utilisation du PVC. Le module peut créer un **test de disponibilité** (uptime check) pour l'adresse publique ; il n'existe que lorsque `uptime_check_config` est activé.

---

## Tâche 5 — Dépanner & déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de CloudBeaver.

- **Impossible d'atteindre le Service depuis votre machine :** le Service est de type `ClusterIP`, il n'a donc pas sa propre adresse. Utilisez l'adresse de la passerelle ou `kubectl port-forward` (Tâche 2).
- **Pod non prêt / CrashLoopBackOff :** inspectez les événements et les journaux. Les sondes de vivacité et de disponibilité (readiness) ciblent `/` (l'interface web de CloudBeaver) ; un démarrage lent de la JVM ou un échec de montage sur le PVC de l'espace de travail empêcheront le pod de devenir Prêt.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **État de l'espace de travail manquant / paramètres réinitialisés :** confirmez que le PVC en mode bloc existe et qu'il est lié (bound), et que `stateful_pvc_mount_path` correspond au répertoire de l'espace de travail de CloudBeaver (`/opt/cloudbeaver/workspace`) — tout l'état de CloudBeaver réside là-bas, et non dans le bucket GCS.
  ```bash
  kubectl get pvc -n "$NS"
  ```
- **Espace de travail corrompu / erreurs de métadonnées bizarres :** vérifiez si `max_instance_count` a été augmenté au-delà de 1 — deux pods simultanés écrivant dans le magasin H2 intégré le corrompent. Restaurez à partir d'un snapshot de PVC s'il en existe un.
- **Pod en attente / pas d'adresse :** vérifiez les événements `kubectl describe pod` pour des problèmes de ressources ou de quotas, et confirmez que la passerelle dispose d'une adresse.
- **Impossible d'atteindre une base de données privée depuis l'interface utilisateur :** vérifiez que la base de données cible est accessible sur le VPC depuis le pod (Tâche 2, étape 5).
- **Erreurs de tirage d'image (image pull) :** confirmez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la tirer.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du Guide de configuration pour connaître les spécificités liées à certains paramètres, y compris la règle essentielle consistant à conserver `max_instance_count = 1` et à utiliser un PVC en mode bloc (et non GCS FUSE) pour l'espace de travail.

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Déploiements** (**Deployments**), ouvrez le déploiement et cliquez sur l'icône de **Corbeille** (**Suppressions / Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purger** (**Purge**) (depuis la même boîte de dialogue de **Suppression**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — la charge de travail Kubernetes, l'espace de noms et le PVC en mode bloc (et avec lui **toutes les connexions, utilisateurs et paramètres enregistrés**), le bucket Cloud Storage et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le cluster GKE, le Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module construit l'image et provisionne un StatefulSet à réplica unique avec un espace de travail sur PVC en mode bloc (pas de BD, pas de Redis, pas de secrets) |
| 2 — Accéder & vérifier | Manual | Comprendre le `ClusterIP` Service par défaut ; le test de santé réussit ; se connecter en tant que `cbadmin` avec le mot de passe provenant de Secret Manager |
| 3 — Exploiter | Manual | Inspecter le StatefulSet et le PVC, conserver le dimensionnement à instance unique, mettre à jour la version |
| 4 — Observer | Manual | Interroger Cloud Logging ; examiner les métriques de Cloud Monitoring ; comprendre quand le test de disponibilité existe |
| 5 — Dépanner | Manual | Diagnostiquer l'accessibilité du Service, le pod, le PVC de l'espace de travail, le placement (scheduling) et les problèmes de tirage d'image |
| 6 — Supprimer | Automated | La suppression (Corbeille / Delete) supprime toutes les ressources du module, y compris le PVC de l'espace de travail |
