---
title: "Documenso on Cloud Run — Guide de lab"
description: "Lab pratique : déployer Documenso sur Cloud Run dans votre propre projet Google Cloud — installation guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Documenso_CloudRun.md @ ce7fdd13 sha256:31888b164ce9 -->

# Documenso on Cloud Run — Guide de lab {#documenso-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Documenso_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45–90 minutes

Documenso est une alternative open-source à DocuSign — une application Next.js + Prisma pour envoyer, signer et gérer des documents par signature électronique. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Documenso on Cloud Run** sur Google Cloud : le déployer, y accéder et le vérifier, l'exploiter au quotidien, l'observer, diagnostiquer les problèmes courants et le supprimer.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Documenso. Pour obtenir la liste complète des services provisionnés et chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Documenso_CloudRun) — ce lab ne duplique volontairement pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution, le vérifier et vous connecter en tant qu'administrateur.
- Effectuer des opérations de jour 2 : inspecter, mettre à l'échelle, mettre à jour, et gérer les secrets et les sauvegardes.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de jour 2 — se modifient ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tout compte tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Solution Catalog → RAD modules**, puis ouvrez **Documenso (Cloud Run)** dans la liste **Platform Modules**, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistante conversationnelle** si vous disposez de crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Documenso_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, complétez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme provisionne le service Cloud Run, une base de données Cloud SQL (PostgreSQL 15) avec ses secrets Secret Manager (`NEXTAUTH_SECRET`, `NEXT_PRIVATE_ENCRYPTION_KEY`, `NEXT_PRIVATE_ENCRYPTION_SECONDARY_KEY`, le mot de passe du premier administrateur et le mot de passe de la base de données), un compartiment Cloud Storage `data`, un montage NFS, compile l'image conteneur personnalisée et exécute deux jobs uniques : `db-init` (crée la base de données et son utilisateur) et `documenso-first-admin` (crée les tables et le premier administrateur). Les documents sont conservés dans la base de données ; un compartiment `uploads` doté de sa propre clé d'accès n'est créé que lorsque vous définissez `enable_s3_storage = true`. Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL représente la majeure partie du temps).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques (pour que les commandes continuent de fonctionner quel que soit le suffixe du déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~documenso" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que le service est actif. La sonde de démarrage vérifie uniquement que le conteneur écoute sur son port, vérifiez donc la disponibilité (readiness) en interrogeant l'application elle-même :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"   # expect 200
   ```

2. Ouvrez `$SERVICE_URL` dans un navigateur. L'inscription est fermée. Connectez-vous en tant qu'administrateur créé par le module : l'adresse est `admin_email` (`admin@example.com` sauf si vous l'avez modifié) et le mot de passe se trouve dans le secret désigné par la sortie `admin_password_secret` :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~documenso-admin-password" --format="value(name)" | head -1)"
   ```

   Un site qui disposait déjà d'un compte lors de sa mise à jour conserve ses propres comptes.

   Pour permettre aux utilisateurs de s'inscrire eux-mêmes, définissez `registration_open = true` via **Update**.

3. Définissez `webapp_url` sur l'URL Cloud Run (ou un domaine personnalisé une fois enregistré) via **Update**. Tant qu'il n'est pas défini explicitement, le point d'entrée redéduit `NEXTAUTH_URL`/`NEXT_PUBLIC_WEBAPP_URL` à partir de `CLOUDRUN_SERVICE_URL` injecté par la plateforme à chaque démarrage, ce qui convient pour un test rapide mais n'est pas stable lors de redéploiements ou de domaines personnalisés.

4. **Certificat de signature.** Si aucun certificat n'est fourni, l'application génère automatiquement un `.p12` jetable au démarrage afin que la signature de documents fonctionne de bout en bout pour les tests — mais la signature n'est pas reconnue par les lecteurs de PDF. Pour tout usage au-delà de ce lab, fournissez un vrai certificat (voir la tâche 3, étape 5).

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** sur la page de détails du déploiement — le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration, pas une édition manuelle `gcloud` (une édition manuelle serait annulée lors du apply suivant). Documenso utilise par défaut `min_instance_count = 0` (mise à l'échelle à zéro, ajoutant une latence de démarrage à froid pour la première requête après une inactivité) et `max_instance_count = 1`.

3. **Mettez à jour la version de l'application** en modifiant le paramètre de version sur la plateforme RAD et en l'appliquant via **Update** ; une nouvelle image est compilée (depuis `docker.io/documenso/documenso:${DOCUMENSO_VERSION}`) et une nouvelle révision est déployée. Les migrations Prisma s'exécutent automatiquement dans le job `documenso-first-admin` et au démarrage du conteneur — il n'y a pas de job de migration séparé à exécuter.

4. **Gérez les secrets et les sauvegardes :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~documenso"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # db-init, documenso-first-admin, backup jobs
   ```

5. **Connectez un certificat de signature de production** (recommandé avant une utilisation réelle) : définissez `secret_environment_variables` pour mapper `NEXT_PRIVATE_SIGNING_LOCAL_FILE_CONTENTS` (un `.p12` encodé en base64) et `NEXT_PRIVATE_SIGNING_PASSPHRASE` à des secrets dans Secret Manager, puis appliquez via **Update**. Ne régénérez jamais `NEXT_PRIVATE_ENCRYPTION_KEY` sur place par la suite — il déchiffre les données déjà stockées dans Postgres ; effectuez les rotations uniquement via l'emplacement de clé secondaire (secondary-key slot).

6. **Ouvrez une session de base de données** pour l'inspection ou la maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --filter="databaseVersion~POSTGRES" --format="value(name)" | head -1)
   # Role and database are tenant-prefixed (e.g. documensodemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^documenso" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — depuis la CLI ou l'explorateur de logs (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'explorateur de logs :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Monitoring** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur / de la mémoire. Le `uptime_check_config` de Documenso est désactivé par défaut ; activez-le via **Update** si vous souhaitez un test de disponibilité Monitoring → Uptime check et sa politique d'alerte associée.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous risquez le plus de rencontrer. Ce sont des diagnostics au niveau de la plateforme qui ne changent pas selon les versions de Documenso.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses logs pour détecter les erreurs de démarrage. La sonde de démarrage est **TCP** sur le port 3000 (et non HTTP), une révision « saine » peut donc toujours renvoyer une erreur 500 sur les requêtes si Postgres n'est pas joignable — vérifiez les logs de l'application, pas seulement l'état de la révision.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et que les jobs `db-init` et `documenso-first-admin` se sont terminés. Si `enable_cloudsql_volume` conserve la valeur par défaut de ce module (`false`), le point d'entrée n'obtient pas de socket Unix `DB_HOST` et se replie sur une connexion IP directe à la place — définissez `enable_cloudsql_volume = true` si l'application ne peut pas joindre la base de données.
- **Échec du job d'initialisation :** listez les exécutions et lisez les logs de celle qui a échoué :
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-db-init" \
    --project="$PROJECT" --region="$REGION"
  gcloud run jobs executions list --job="${SERVICE}-documenso-first-admin" \
    --project="$PROJECT" --region="$REGION"
  ```
- **Échec de la compilation de l'image :** consultez l'historique de Cloud Build pour voir le log de la compilation en échec.
- **Erreurs 403 / de permissions :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Configuration Pitfalls & Sensible Defaults* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres (notamment `enable_cloudsql_volume` qui prend par défaut `false` sur ce module, et le fait de ne jamais faire pivoter `NEXT_PRIVATE_ENCRYPTION_KEY` sur place).

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — le service Cloud Run, la base de données Cloud SQL, les secrets Secret Manager, les compartiments GCS et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le serveur Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Deploy | Automated | Le module provisionne Cloud Run, Cloud SQL (PostgreSQL 15), des secrets, un compartiment de stockage, un montage NFS, et exécute l'initialisation de la base de données ainsi que le job qui crée l'administrateur |
| 2 — Access & verify | Manual | Le service répond ; connectez-vous en tant qu'administrateur ; notez la mise en garde concernant le certificat auto-signé |
| 3 — Operate | Manual | Inspecter les révisions, mettre à l'échelle, mettre à jour la version, gérer les secrets/sauvegardes, connecter un certificat de signature de production, accès à la base de données |
| 4 — Observe | Manual | Interroger Cloud Logging ; examiner les métriques Cloud Monitoring et le test de disponibilité (optionnel) |
| 5 — Troubleshoot | Manual | Diagnostiquer les problèmes de révision, de base de données, de `enable_cloudsql_volume`, de job d'initialisation, de compilation et d'IAM |
| 6 — Tear down | Automated | La suppression (Delete / Corbeille) supprime toutes les ressources du module |
