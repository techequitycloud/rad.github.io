---
title: "ActualBudget sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez ActualBudget sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/ActualBudget_GKE.md @ 2ea88681 sha256:ca5e439e98b6 -->

# ActualBudget sur GKE Autopilot — Guide de lab {#actualbudget-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/ActualBudget_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** 20 à 40 minutes

Une application de budgétisation personnelle utilisant la méthode des enveloppes pour suivre les revenus et les dépenses. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **ActualBudget sur GKE Autopilot** sur Google Cloud : déploiement, accès et vérification, exploitation quotidienne, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit ActualBudget. Pour obtenir la liste complète des services provisionnés et l'ensemble des paramètres de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/ActualBudget_GKE) — ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE, accéder à la charge de travail en cours d'exécution et vous connecter avec le mot de passe généré.
- Effectuer des opérations de jour 2 : inspecter, dimensionner, mettre à jour et gérer les secrets et le stockage.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Get verification code** [Obtenir le code de vérification], exécutez les commandes affichées en tant que propriétaire du projet, puis **Verify** [Vérifier]) et d'attribuer le rôle **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifient ensuite via **Update** [Mettre à jour] sur la page du déploiement après avoir coché **Enable advanced mode** [Activer le mode avancé], qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **ActualBudget (GKE)** depuis la liste **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* [Comment souhaitez-vous configurer ce déploiement ?] (le formulaire s'ouvre sur **Conversational Assistant** [Assistant conversationnel] si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Configurez uniquement ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/ActualBudget_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module** [Déployer le module], examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** [Confirmation de déploiement] lorsqu'elle apparaît et cliquez sur **Submit** [Soumettre] (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm** [Confirmer]), ce qui ouvre la page d'état du déploiement affichant les logs en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot, provisionne un bucket de données GCS et compile l'image conteneur. Aucune base de données ni aucun job d'initialisation n'est requis. Les premiers déploiements prennent environ **10 à 20 minutes** (la compilation de l'image représente la majeure partie du temps).

3. Connectez-vous au cluster et découvrez l'espace de noms à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep actualbudget | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. **Récupérer le service et vérifier la sonde de vivacité.** Par défaut, une passerelle (Gateway) publie le site en HTTPS. Son certificat peut prendre jusqu'une heure ; d'ici là, utilisez le transfert de port (port-forward) pour une vérification rapide :

   ```bash
   kubectl get svc -n "$NS"
   SVC=$(kubectl get svc -n "$NS" -o jsonpath='{.items[0].metadata.name}')
   kubectl port-forward -n "$NS" "svc/$SVC" 5006:5006
   ```

   Dans un second terminal :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "http://localhost:5006/"
   ```

   Attendez-vous à une réponse HTTP 200 — le même chemin racine que celui vérifié par les propres sondes de démarrage et de vivacité du déploiement. Trouvez ensuite l'adresse publique :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/"
   ```

2. **Lire le mot de passe du serveur généré.** Le module l'a défini avant que le site ne soit accessible ; le nom du secret correspond également à la sortie de déploiement `admin_password_secret` :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~actualbudget AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

3. **Ouvrir l'interface d'ActualBudget** dans votre navigateur (`$URL`, ou l'URL de transfert de port) et connectez-vous avec ce mot de passe ; il n'y a pas de nom d'utilisateur. Modifiez le mot de passe dans Actual, puis créez ou importez un fichier de budget.

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — déploiement ou StatefulSet, pods et (si activé) l'autoscaler horizontal et les volumes persistants :

   ```bash
   kubectl get deploy,statefulset,pods,hpa,pvc -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** [Mettre à jour] sur la page des détails du déploiement — le module détient la spécification de la charge de travail, la mise à l'échelle constitue donc une modification de configuration et non un `kubectl scale` manuel (une modification manuelle serait annulée lors du apply suivant).

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version via **Update** [Mettre à jour] sur la page des détails du déploiement ; une nouvelle image est compilée et une mise à jour propagée (rolling update) remplace les pods.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~actualbudget"
   gsutil ls -p "$PROJECT" | grep actualbudget
   kubectl get jobs,cronjobs -n "$NS"
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods, les compteurs de redémarrage et les métriques de requêtes. Lorsque c'est activé, examinez Monitoring → Uptime checks [Tests de disponibilité] et Alerting → Policies [Stratégies d'alerte].

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas selon les versions d'ActualBudget.

- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les journaux.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Pod en attente (Pending) / contraintes de ressources :** vérifiez les événements `kubectl describe pod` pour détecter des problèmes de ressources ou de quotas Autopilot.
- **Erreurs de tirage d'image (Image pull errors) :** vérifiez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la télécharger.

Consultez la section *Configuration Pitfalls* [Pièges de configuration] du Guide de configuration pour connaître les subtilités propres à certains paramètres.

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments** [Déploiements], ouvrez le déploiement et cliquez sur l'icône de la **Corbeille** (**Delete** [Supprimer]). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** [Supprimer]) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé : la charge de travail et l'espace de noms Kubernetes, les secrets Secret Manager et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le cluster GKE, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Charge de travail GKE et bucket GCS provisionnés ; image compilée et déployée |
| 2 — Accéder et vérifier | Manual | L'endpoint de vivacité renvoie 200 ; connexion à l'interface de budget avec le mot de passe de Secret Manager |
| 3 — Exploiter | Manual | Inspection de la charge de travail, mise à l'échelle, mise à jour de version, gestion des secrets/stockage |
| 4 — Observer | Manual | Interrogation de Cloud Logging ; examen des métriques de Cloud Monitoring |
| 5 — Dépanner | Manual | Diagnostic des échecs de pods, des erreurs de tirage d'image et des problèmes de permissions |
| 6 — Supprimer | Automated | La suppression (icône Corbeille) retire toutes les ressources du module |
