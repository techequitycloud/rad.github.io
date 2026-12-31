---
title: "ToolJet sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez ToolJet sur GKE Autopilot dans votre propre projet Google Cloud — installation guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/ToolJet_GKE.md @ 2ea88681 sha256:4fd134c1fb2e -->

# ToolJet sur GKE Autopilot — Guide de lab {#tooljet-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/ToolJet_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 90 minutes

ToolJet est une plateforme low-code open-source permettant de créer et de déployer des outils internes (tableaux de bord, panneaux d'administration et applications CRUD) grâce à un constructeur par glisser-déposer s'appuyant sur vos propres bases de données et API. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **ToolJet on GKE Autopilot** sur Google Cloud : déploiement, accès et vérification, exploitation au jour le jour, observabilité, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit ToolJet. Pour obtenir la liste complète des services provisionnés et l'ensemble des paramètres de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/ToolJet_GKE). Ce lab évite délibérément de dupliquer ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution.
- Vous connecter en tant qu'administrateur et effectuer des opérations de type Day-2.
- Observer la charge de travail à l'aide de Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de déployer ceci vous-même au préalable : la plateforme détecte automatiquement si ces éléments existent déjà dans le projet cible et les provisionne avant ce module si ce n'est pas le cas (voir l'étape 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Get verification code** (Obtenir un code de vérification), d'exécuter les commandes indiquées en tant que propriétaire du projet, puis de cliquer sur **Verify** (Vérifier)) et d'attribuer le rôle **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration (y compris les paramètres de mise à l'échelle et de version des tâches Day-2) se modifient ensuite à l'aide de **Update** (Mettre à jour) sur la page du déploiement après avoir coché **Enable advanced mode** (Activer le mode avancé), accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **ToolJet (GKE)** depuis la liste **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** (Formulaire de configuration) sous *How would you like to configure this deployment?* (Comment souhaitez-vous configurer ce déploiement ?) (le formulaire s'ouvre sur l'**assistant conversationnel** si vous disposez de crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin : le [Guide de configuration](https://docs.radmodules.dev/docs/modules/ToolJet_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module** (Déployer le module), examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** (Confirmation de déploiement) lorsqu'elle apparaît, puis cliquez sur **Submit** (Soumettre) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm** (Confirmer)). Cela ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot, provisionne une instance Cloud SQL (PostgreSQL 15) avec **deux bases de données** (la base de métadonnées et la base de données ToolJet) et leurs secrets Secret Manager (`SECRET_KEY_BASE`, `LOCKBOX_MASTER_KEY`, `PGRST_JWT_SECRET`, le mot de passe de l'administrateur et le mot de passe de la base de données), compile l'image conteneur et exécute deux jobs ponctuels : `db-init` (crée les deux bases de données et le rôle d'application `CREATEROLE`) et `tooljet-prepare` (crée l'administrateur avant que le site ne soit public). Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL représente la majeure partie du temps).

3. Connectez-vous au cluster et découvrez l'espace de noms à l'aide de filtres agnostiques quant au nom :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep tooljet | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail est en cours d'exécution et trouvez son adresse publique. Le site se trouve derrière une passerelle (Gateway) dotée d'un certificat HTTPS pour un nom d'hôte `nip.io` (`enable_custom_domain = true`), et le Service est `ClusterIP` :

   ```bash
   kubectl get pods,svc,gateway -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   Après un premier déploiement, le certificat peut prendre jusqu'à une heure pour devenir actif.

2. Confirmez que le service est sain. ToolJet expose un point de terminaison de santé public qui renvoie 200 une fois que le serveur a terminé ses migrations au démarrage et qu'il écoute :

   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' "$URL/api/health"   # expect 200
   ```

3. Lisez le mot de passe de l'administrateur. Le job `tooljet-prepare` a créé l'administrateur et l'espace de travail « My workspace » ; il n'y a pas d'assistant de configuration et personne ne peut s'inscrire (`DISABLE_SIGNUPS = "true"`). Le mot de passe se trouve dans le secret `secret-<tenant><hash>-tooljet-admin-password` (sortie `admin_password_secret`) :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~tooljet.*-admin-password" --format="value(name.basename())" --limit=1)"; echo
   ```

   Ouvrez `$URL` dans un navigateur et connectez-vous avec l'e-mail indiqué dans `admin_email` (par défaut `admin@example.com`) et ce mot de passe. Vous arrivez dans le constructeur d'applications ToolJet.

---

## Tâche 3 — Exploiter et maintenir en service (Day-2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — déploiement, pods et autoscaler horizontal :

   ```bash
   kubectl get deploy,pods,hpa,pdb -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** (Mettre à l'échelle / Mettre à jour) sur la page des détails du déploiement. Le module gère la spécification de la charge de travail, la mise à l'échelle constitue donc une modification de configuration et non un `kubectl scale` manuel (une modification manuelle serait annulée lors du prochain apply). L'affinité de session (`ClientIP`) est activée par défaut pour maintenir les connexions WebSocket de l'éditeur multijoueur épinglées sur un seul pod.

3. **Mettre à jour la version de l'application** en modifiant `application_version` dans la plateforme RAD (la valeur par défaut `latest` correspond à un build testé et ne change pas d'elle-même ; effectuez une sauvegarde au préalable) et en l'appliquant via **Update** (Mettre à jour). Une nouvelle image est construite et une mise à jour glissante (rolling update) remplace les pods. Le point d'entrée réexécute `db:migrate:prod`, de sorte que les modifications de schéma sont appliquées au démarrage.

4. **Gérer les secrets et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~tooljet"
   kubectl get jobs -n "$NS"          # db-init, tooljet-prepare and any scheduled jobs
   ```

5. **Ouvrir une session de base de données** pour inspection ou maintenance (notez les deux bases de données) :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # The role and the metadata database are tenant-prefixed (e.g. tooljetdemo426161cf).
   # The second "ToolJet Database" is a literal name (ToolJet_Common's tooljet_db_name),
   # so it is excluded from the metadata-DB lookup below and used verbatim.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^tooljet" --limit=1)
   DB_NAME=$(gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^tooljet AND name!=tooljet_db" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database $DB_NAME, user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   echo "The other database: tooljet_db, same user"
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.
   Recherchez les lignes `[cloud-entrypoint]` confirmant la configuration et l'exécution de `db:migrate:prod`.

2. **Surveillance** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods, le nombre de redémarrages et les métriques de requêtes. Le module peut provisionner un **test de disponibilité** (uptime check) lorsqu'il est activé ; consultez Surveillance (Monitoring) → Tests de disponibilité (Uptime checks) et Alertes (Alerting) → Politiques (Policies).

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas selon les versions de ToolJet.

- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les journaux. La sonde de vivacité cible `/` par défaut (remplacez `liveness_probe.path` par `/api/health` si vous préférez) ; un échec de connexion à PostgreSQL ou une migration échouée empêche le pod de devenir Ready.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **`permission denied for schema postgrest` :** le schéma `postgrest` n'est pas géré par l'application — réexécutez le job `db-init`, qui le supprime et le recrée `AUTHORIZATION` l'utilisateur de l'application.
- **`permission denied to create role` lors de la création d'un espace de travail :** il manque l'attribut `CREATEROLE` au rôle de l'application — réexécutez le job `db-init`.
- **`the site has no users yet` dans le journal :** ToolJet ne démarre pas sans administrateur. Lisez le journal du job `tooljet-prepare`, puis redeployez.
- **Le pod lie le mauvais port / la sonde ne réussit jamais :** confirmez que `PORT` se résout à 80 (valeur par défaut du point d'entrée) ; la valeur par défaut intégrée de ToolJet est 3000, qui n'est pas ciblée par le Service/les sondes.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données a bien été matérialisé dans l'espace de noms et que le job d'initialisation s'est terminé.
- **Échec du job d'initialisation :** inspectez le job et les journaux de son pod :
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<job-name>
  ```
- **Pod en attente / pas d'adresse publique :** vérifiez les événements `kubectl describe pod` pour détecter des problèmes de ressources ou de quotas, et confirmez que la passerelle (Gateway) possède une adresse (`kubectl get gateway -n "$NS"`).

Consultez la section *Configuration Pitfalls* (Pièges de configuration) du Guide de configuration pour connaître les spécificités de certains paramètres (y compris la règle critique de ne jamais faire pivoter `LOCKBOX_MASTER_KEY` après le premier démarrage).

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete** (Supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé : la charge de travail et l'espace de noms Kubernetes, les deux bases de données Cloud SQL, les secrets Secret Manager et les images Artifact Registry. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, la base Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module déploie la charge de travail GKE, Cloud SQL (deux bases de données PostgreSQL 15), les secrets, exécute l'initialisation de la base de données et crée l'administrateur |
| 2 — Accéder et vérifier | Manual | Connexion au cluster ; le test de santé réussit ; connexion en tant qu'administrateur |
| 3 — Exploiter | Manual | Inspection de la charge de travail, mise à l'échelle, mise à jour de version, gestion des secrets, accès à la base de données |
| 4 — Observer | Manual | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manual | Diagnostic des problèmes de pod, PostgREST/rôle, migration, base de données, job d'initialisation et planification |
| 6 — Supprimer | Automated | La suppression (Delete / Corbeille) retire toutes les ressources du module |
