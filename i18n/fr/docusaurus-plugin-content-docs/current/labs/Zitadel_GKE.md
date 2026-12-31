---
title: "Zitadel sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer Zitadel sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Zitadel_GKE.md @ 2ea88681 sha256:7794206570cc -->

# Zitadel sur GKE Autopilot — Guide de lab {#zitadel-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Zitadel_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 90 minutes

Zitadel est une plateforme open-source cloud-native de gestion des identités et des accès (IAM)
fournissant OpenID Connect, OAuth 2.0, SAML et la gestion des utilisateurs/organisations. Ce lab
vous guide à travers le cycle de vie opérationnel complet du module **Zitadel on GKE Autopilot**
sur Google Cloud : déploiement, accès et vérification, exploitation au quotidien, observation,
diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur
la configuration IAM propre à Zitadel (organisations, projets, applications OIDC/SAML). Pour
la liste complète des services provisionnés et de chaque paramètre de configuration (organisés par
groupe), consultez le
[Guide de configuration](https://docs.radmodules.dev/docs/modules/Zitadel_GKE) — ce lab
évite délibérément de dupliquer ces détails afin de rester précis dans le temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE, accéder à la charge de travail en cours d'exécution et vous connecter avec le compte administrateur
  initial généré.
- Effectuer des opérations de jour 2 — inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et le stockage.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact
  Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin
  de déployer cela vous-même au préalable — la plateforme détecte automatiquement si cela
  existe déjà dans le projet cible et le provisionne avant ce module si ce n'est
  pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et
  `gcloud auth application-default login` effectués.
- Le rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Get verification code** (Obtenir le code de vérification), d'exécuter les commandes indiquées en tant que propriétaire du projet, puis de cliquer sur **Verify** (Vérifier)) et d'attribuer le rôle **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, pour un projet créé par RAD, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de jour 2 — sont modifiés ultérieurement à l'aide du bouton **Update** (Mettre à jour) sur la page du déploiement après avoir coché **Enable advanced mode** (Activer le mode avancé), qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Zitadel (GKE)** depuis la
   liste des **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** (Formulaire de configuration) sous *How would you like to configure this deployment?* (Le formulaire s'ouvre sur l'**assistant conversationnel** si vous possédez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id` et examinez les
   paramètres. Ne configurez que ce dont vous avez besoin — le
   [Guide de configuration](https://docs.radmodules.dev/docs/modules/Zitadel_GKE) documente
   chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module** (Déployer le module), examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** (Confirmation de déploiement) lorsqu'elle apparaît et cliquez sur **Submit** (Soumettre) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm** (Confirmer)), ce qui ouvre la page d'état du déploiement avec des
   logs en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot, provisionne une base de
   données Cloud SQL pour PostgreSQL 15 avec ses secrets Secret Manager (`ZITADEL_MASTERKEY`
   et le mot de passe administrateur initial, ainsi que le mot de passe de la base de données), un bucket Cloud Storage,
   construit l'image conteneur et exécute un job unique d'initialisation de la base de données
   (`db-init`) qui crée la base de données d'application et le rôle via un sidecar Cloud SQL Auth Proxy — Zitadel crée ensuite son propre schéma au premier démarrage via
   `zitadel start-from-init`. Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL
   domine), et le premier démarrage lui-même peut prendre **7 à 8 minutes** supplémentaires
   pour la configuration du schéma et les migrations avant que la sonde de santé ne passe.

3. Connectez-vous au cluster et découvrez l'espace de noms avec des filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep zitadel | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail est en cours d'exécution et trouvez son adresse (une adresse IP statique est
   réservée par défaut afin que l'adresse persiste après les redéploiements) :

   ```bash
   kubectl get pods,svc -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   Un nouveau certificat peut prendre jusqu'à une heure. D'ici là, `https` ne répond pas ; utilisez
   `kubectl port-forward` vers le Service si vous ne souhaitez pas attendre.

2. Confirmez que le service est sain. Zitadel expose un point de terminaison de santé non authentifié :

   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' "$URL/debug/healthz"   # expect 200
   ```

3. Récupérez le mot de passe administrateur initial généré depuis Secret Manager :

   ```bash
   gcloud secrets versions access latest \
     --secret="secret-<resource_prefix>-zitadel-admin-password" --project="$PROJECT"
   ```

   (Trouvez le nom exact du secret avec `gcloud secrets list --project="$PROJECT"
   --filter="name~zitadel"` si vous ne connaissez pas déjà le préfixe de la ressource.)

4. Ouvrez `$URL` dans un navigateur et connectez-vous à la Console avec le nom d'utilisateur
   `zitadel-admin@zitadel.<external domain>` (le nom court `zitadel-admin` seul peut renvoyer l'erreur « User could
   not be found ») et le mot de passe de l'étape précédente. Zitadel initialise ce compte
   avec `PASSWORDCHANGEREQUIRED = false`, vous pouvez donc vous connecter immédiatement. Une fois connecté,
   créez un véritable administrateur, puis désactivez ou restreignez le compte
   généré `zitadel-admin` et configurez vos organisations, projets et applications OIDC/SAML.

5. **Vérifiez le domaine externe.** Zitadel construit ses adresses de connexion et de jeton à partir de
   `ZITADEL_EXTERNALDOMAIN`. Le script de démarrage le récupère depuis l'adresse du site, il n'y a donc
   rien à configurer manuellement. Les logs du pod affichent la valeur, qui doit correspondre à l'hôte dans `$URL` :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" \
     --all-containers | grep EXTERNALDOMAIN
   ```

---

## Tâche 3 — Exploiter et maintenir en marche (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez la charge de travail** — déploiement, pods et budget de perturbation (disruption budget) :

   ```bash
   kubectl get deploy,pods,pdb -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Mettez à l'échelle** en modifiant les paramètres de nombre minimal/maximal d'instances et en cliquant sur **Update** (Mettre à jour) sur la
   page de détails du déploiement — le module gère la spécification de la charge de travail, la mise à l'échelle est donc une modification
   de configuration, et non un `kubectl scale` manuel (une modification manuelle serait annulée lors
   du prochain apply). GKE conserve un minimum de 1 réplica (pas de mise à l'échelle à zéro) ; il est sûr
   d'augmenter `max_instance_count` puisque tout l'état réside dans PostgreSQL. L'affinité de session
   (`ClientIP`) est activée par défaut afin que les sessions de l'interface de la Console restent sur un seul pod.

3. **Mettez à jour la version de l'application** en modifiant le paramètre de version dans la plateforme RAD
   et en l'appliquant via **Update** (Mettre à jour) ; une nouvelle image est construite et une mise à jour par roulement (rolling update) remplace les
   pods. Zitadel applique ses propres migrations de schéma de manière idempotente au démarrage — il n'y a pas
   d'étape de migration distincte à exécuter.

4. **Gérez les secrets et le stockage :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~zitadel"
   kubectl get jobs -n "$NS"          # db-init job
   ```

   Ne faites pas pivoter `ZITADEL_MASTERKEY` après le premier démarrage — il chiffre toutes les données au repos, et
   sa rotation rendrait les données précédemment chiffrées (secrets clients, matériel de clés)
   définitivement illisibles. Les secrets sont transmis au pod via le pilote Secret Store CSI.

5. **Ouvrez une session de base de données** pour l'inspection ou la maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. zitadeldemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^zitadel" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer). Les lignes de log `[cloud-entrypoint]`
   affichent le mode SSL de la base de données résolu et le domaine externe — utile lors du diagnostic des échecs de
   connexion :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" \
     -c zitadel --tail=50
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" \
     -c zitadel | grep cloud-entrypoint
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods, les
   compteurs de redémarrage et les métriques de requêtes. Le module peut provisionner un
   **test de disponibilité** (lorsqu'il est activé) ; consultez Monitoring → Uptime checks et Alerting →
   Policies.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de
diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Zitadel.

- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les logs. Les sondes de démarrage et
  de vivacité ciblent `/debug/healthz` et laissent environ **7 à 8 minutes** au premier
  démarrage pour la configuration du schéma et les migrations.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> -c zitadel --previous       # logs from the crashed container
  ```
- **Échec de la connexion / de l'échange de jetons après le déploiement :** l'émetteur OIDC et les redirections de la Console
  sont construits à partir de `ZITADEL_EXTERNALDOMAIN`. Le script de démarrage le récupère depuis
  l'adresse du site. Comparez-le avec l'adresse dans votre navigateur :
  `grep cloud-entrypoint` dans les logs l'affiche (voir la tâche 2).
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de
  passe de la base de données a bien été matérialisé dans l'espace de noms et que le job d'initialisation s'est terminé.
- **Échec du job d'initialisation :** inspectez le job et les logs de son pod. Notez que ce job ne
  crée que la base de données et le rôle — il ne crée pas le propre schéma de Zitadel (cela se produit
  dans le conteneur au démarrage) :
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<job-name>
  ```
- **Pod en attente (Pending) / pas d'adresse :** vérifiez les événements `kubectl describe pod` pour détecter les problèmes de ressources ou
  de quotas, et confirmez que la Gateway dispose d'une adresse
  (`kubectl get gateway -n "$NS"`).
- **Erreurs de téléchargement d'image (image pull) :** confirmez que l'image existe dans Artifact Registry et que le compte de service
  du nœud peut la récupérer.

Consultez la section *Configuration Pitfalls & Sensible Defaults* du Guide de configuration pour
connaître les pièges spécifiques aux paramètres (y compris la règle critique de ne jamais faire pivoter
`ZITADEL_MASTERKEY` après le premier démarrage, et l'exigence obligatoire de PostgreSQL).

---

## Tâche 6 — Supprimer (Tear down) [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône de la **corbeille** (**Delete** (Supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (à partir de la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — la charge de travail
Kubernetes et l'espace de noms, la base de données Cloud SQL, les secrets Secret Manager, les buckets GCS et
les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le cluster
GKE, la base de données Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module déploie la charge de travail GKE, Cloud SQL (PostgreSQL 15), les secrets, le bucket de stockage et exécute l'initialisation de la BDD |
| 2 — Accéder et vérifier | Manuel | Connexion au cluster ; le test de santé réussit ; connexion avec le compte `zitadel-admin` généré ; configuration de `ZITADEL_EXTERNALDOMAIN` pour l'accès externe |
| 3 — Exploiter | Manuel | Inspection de la charge de travail, mise à l'échelle, mise à jour de la version, gestion des secrets/stockage, accès à la BDD |
| 4 — Observer | Manuel | Interrogation de Cloud Logging (y compris les lignes `[cloud-entrypoint]`) ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manuel | Diagnostic des problèmes de pod, de domaine externe, de base de données, de job d'initialisation, de planification et de récupération d'image |
| 6 — Supprimer | Automatisé | La suppression (Delete / Corbeille) retire toutes les ressources du module |
