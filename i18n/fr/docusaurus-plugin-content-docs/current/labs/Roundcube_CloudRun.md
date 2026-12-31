---
title: "Roundcube on Cloud Run — Guide de lab"
description: "Lab pratique : déployez Roundcube sur Cloud Run dans votre propre projet Google Cloud — installation guidée, vérification, opérations, observabilité et suppression."
---
<!-- translated-from: docs/labs/Roundcube_CloudRun.md @ 2ea88681 sha256:8fc0a5484b92 -->

# Roundcube on Cloud Run — Guide de lab {#roundcube-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Roundcube_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 60 minutes

Roundcube est un client webmail IMAP open source basé sur un navigateur : les utilisateurs lisent, recherchent et envoient des e-mails dans le navigateur en se connectant à un serveur IMAP et SMTP existant. Il s'agit d'un **client** de messagerie — ce module ne déploie aucun serveur de messagerie. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **Roundcube on Cloud Run** sur Google Cloud : déploiement, accès et vérification, connexion à un serveur de messagerie, exploitation au jour le jour, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Roundcube. Pour la liste complète des services provisionnés et de chaque paramètre de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Roundcube_CloudRun) — ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution ainsi qu'à son formulaire de connexion et les vérifier.
- Pointer Roundcube vers un serveur IMAP et SMTP existant et vous connecter.
- Effectuer les opérations de jour 2 — inspecter, mettre à l'échelle, mettre à jour, et gérer les secrets et les sauvegardes.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir un code de vérification** [Get verification code], exécutez les commandes affichées en tant que Propriétaire du projet, puis cliquez sur **Vérifier** [Verify]) et d'attribuer le rôle de **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres du serveur de messagerie, de mise à l'échelle et de version des tâches 3 et 4 — sont modifiés ultérieurement à l'aide du bouton **Mettre à jour** (Update) sur la page du déploiement après avoir coché la case **Activer le mode avancé** (Enable advanced mode), qui est accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- **Un compte de messagerie existant** pour la tâche 3 : l'hôte et le port IMAP, l'hôte et le port de soumission SMTP (587 ou 465 — jamais 25), ainsi qu'un nom d'utilisateur et un mot de passe sur ce serveur.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Catalogue de solutions → Modules RAD** (Solutions → Solution Catalog → RAD modules), puis ouvrez **Roundcube (Cloud Run)** dans la liste des **Modules de la plateforme** (Platform Modules), choisissez **Formulaire de configuration** (Configuration Form) sous *Comment souhaitez-vous configurer ce déploiement ?* (*How would you like to configure this deployment?*) (le formulaire s'ouvre sur l'**Assistant conversationnel** [Conversational Assistant] si vous disposez de crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id` et examinez les paramètres. Configurez uniquement ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Roundcube_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Déployer le module** (Deploy Module), examinez le coût estimé dans la boîte de dialogue **Confirmation du déploiement** (Deployment Confirmation) lorsqu'elle apparaît et cliquez sur **Soumettre** (Submit) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirmer** [Confirm]), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme provisionne le service Cloud Run, une base de données Cloud SQL (MySQL 8.0) avec ses secrets Secret Manager (le `des_key` et le mot de passe de la base de données), un bucket Cloud Storage générique, construit l'image de conteneur personnalisée (en encapsulant `roundcube/roundcubemail:1.6.19-apache`) et exécute le job unique `db-init` qui crée la base de données et l'utilisateur. Roundcube crée son propre schéma lors du premier démarrage du conteneur. La création de Cloud SQL et le build de l'image dominent le premier apply.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant au nom (afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~roundcube" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que le service est sain. Roundcube sert son formulaire de connexion à la racine :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200
   ```

2. Ouvrez `$SERVICE_URL` dans un navigateur. Le formulaire de connexion de Roundcube apparaît. **Vous ne pouvez pas encore vous connecter** — Roundcube ne possède pas de comptes locaux ou d'administrateur et authentifie chaque utilisateur auprès d'un serveur IMAP, et le module est déployé sans serveur IMAP configuré. La tâche 3 permet d'en connecter un.

3. Confirmez que le schéma a bien été créé dans Cloud SQL en consultant les journaux du conteneur pour la séquence de démarrage, y compris la ligne de mémoire PHP affichée par le point d'entrée du wrapper :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100 \
     | grep -i -E "memory_limit|error"
   ```

   Attendez-vous à `[startup] PHP memory_limit set to 512M via /usr/local/etc/php/conf.d/zz-rad-overrides.ini`.

---

## Tâche 3 — Connecter un serveur de messagerie et se connecter [Manual] {#task-3--connect-a-mail-server-and-sign-in-manual}

1. Sur la page du déploiement, cochez **Activer le mode avancé** (Enable advanced mode), cliquez sur **Mettre à jour** (Update) et ajoutez ces clés à `environment_variables` (Groupe 6), en utilisant vos propres serveurs :

   | Clé | Exemple de valeur |
   |---|---|
   | `ROUNDCUBEMAIL_DEFAULT_HOST` | `ssl://imap.example.com` (TLS implicite) ou `tls://imap.example.com` (STARTTLS) |
   | `ROUNDCUBEMAIL_DEFAULT_PORT` | `993` (TLS implicite) ou `143` (STARTTLS) |
   | `ROUNDCUBEMAIL_SMTP_SERVER` | `smtp.example.com` |
   | `ROUNDCUBEMAIL_SMTP_PORT` | `587` ou `465` — **jamais `25`**, que Google Cloud bloque |

   Celles-ci remplacent les valeurs par défaut vides du module. Ce wrapper ne dispose pas de paramètres IMAP/SMTP dédiés, c'est donc `environment_variables` qu'il faut utiliser pour les configurer.

2. Appliquez la mise à jour et attendez la nouvelle révision. Confirmez que les valeurs ont bien été prises en compte :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format=yaml | grep -A1 -E "ROUNDCUBEMAIL_(DEFAULT_HOST|DEFAULT_PORT|SMTP_SERVER|SMTP_PORT)"
   ```

3. Rechargez `$SERVICE_URL`, connectez-vous avec le nom d'utilisateur et le mot de passe de votre compte de messagerie existant, ouvrez la boîte de réception et envoyez-vous un e-mail de test.

---

## Tâche 4 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-4--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et la plus saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Mettre à jour** (Update) sur la page des détails du déploiement — le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration, et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors du apply suivant). Chaque instance lit le même `des_key` depuis Secret Manager, de sorte qu'une session utilisateur reste valide quelle que soit l'instance qui la sert.

3. **Mettre à jour la version de l'application** en remplaçant `application_version` par un autre tag exact `-apache` et en l'appliquant via **Mettre à jour** (Update) ; une nouvelle image est construite `FROM roundcube/roundcubemail:<version>` et une nouvelle révision est déployée. Le paramètre `bin/installto.sh -y` de l'image met à niveau le schéma au démarrage — aucune étape de migration manuelle n'est nécessaire. N'utilisez pas `latest` ou un tag glissant : un rebuild sous un tag inchangé ne produit aucune nouvelle révision.

4. **Gérer les secrets et les sauvegardes :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~roundcube"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # db-init + scheduled backup jobs
   ```

5. **Ouvrir une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   # Role and database are tenant-prefixed — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^roundcube" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 5 — Observer : Journaux et surveillance [Manual] {#task-5--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes, le nombre d'instances (comportement de mise à l'échelle) ainsi que l'utilisation du processeur et de la mémoire. Le test de disponibilité (uptime check) est **désactivé** par défaut ; activez-le avec `uptime_check_config` si vous en souhaitez un, puis confirmez qu'il est au vert sous Surveillance → Tests de disponibilité (Monitoring → Uptime checks), et examinez Alertes → Politiques (Alerting → Policies).

---

## Tâche 6 — Dépanner et déboguer [Manual] {#task-6--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous risquez le plus de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Roundcube.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour y déceler les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont été résolus. Les deux sondes utilisent le code HTTP `GET /` ; la sonde de démarrage (startup) autorise un délai de 30 s plus 20 tentatives de 15 s, car l'image exécute `installto.sh` et attend la base de données avant que le serveur Apache ne démarre.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Le formulaire de connexion se charge mais personne ne peut se connecter :** le serveur IMAP n'est pas configuré ou n'est pas joignable. Vérifiez `ROUNDCUBEMAIL_DEFAULT_HOST` et `ROUNDCUBEMAIL_DEFAULT_PORT` sur le service (Tâche 3), assurez-vous que le protocole (`ssl://` / `tls://`) correspond au port et que le serveur IMAP accepte les connexions depuis Internet (ou depuis le VPC, si vous avez configuré `vpc_egress_setting = ALL_TRAFFIC`).
- **Les e-mails ne peuvent pas être envoyés :** vérifiez `ROUNDCUBEMAIL_SMTP_SERVER` et `ROUNDCUBEMAIL_SMTP_PORT`. Le port 25 ne fonctionne jamais sur Google Cloud ; utilisez le port 587 ou 465 sur un relais qui accepte les e-mails authentifiés.
- **Les utilisateurs sont déconnectés de manière aléatoire :** le conteneur a démarré sans `ROUNDCUBEMAIL_DES_KEY`. Le point d'entrée du wrapper affiche `WARNING: ROUNDCUBEMAIL_DES_KEY is not set` dans ce cas — confirmez que le secret `des-key` existe et est attaché au service.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et que le job `db-init` s'est terminé avec succès.
- **Échec du job d'initialisation :** répertoriez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-db-init" \
    --project="$PROJECT" --region="$REGION"
  ```
- **Échec du build de l'image :** consultez l'historique de Cloud Build pour voir le journal du build défaillant.
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du Guide de configuration pour connaître les spécificités liées à certains paramètres.

---

## Tâche 7 — Supprimer [Automated] {#task-7--tear-down-automated}

Sur la page **Déploiements** (Deployments), ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Supprimer** [Delete]). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purger** (Purge) (depuis la même boîte de dialogue **Supprimer** [Delete]) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud. Cette action supprime tout ce que le module a créé — le service Cloud Run, la base de données Cloud SQL, les secrets Secret Manager, les buckets GCS et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, la base de données Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici. Les e-mails présents sur votre serveur IMAP ne sont pas touchés — Roundcube ne les a jamais stockés.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module provisionne Cloud Run, Cloud SQL (MySQL 8.0), le `des_key` et les secrets de base de données, un bucket de stockage, et exécute `db-init` |
| 2 — Accéder et vérifier | Manual | La vérification de l'état renvoie 200 avec le formulaire de connexion ; ligne de mémoire PHP confirmée dans le journal |
| 3 — Connecter un serveur de messagerie | Manual | Paramètres IMAP/SMTP définis via `environment_variables` ; connexion et envoi d'un e-mail de test |
| 4 — Exploiter | Manual | Inspection des révisions, mise à l'échelle, mise à jour de la version, gestion des secrets/sauvegardes, accès à la base de données |
| 5 — Observer | Manual | Interrogation de Cloud Logging ; consultation des métriques Cloud Monitoring |
| 6 — Dépanner | Manual | Diagnostic des problèmes de révision, de serveur de messagerie, de session, de base de données, de job d'initialisation et de build |
| 7 — Supprimer | Automated | La suppression (corbeille) retire toutes les ressources du module |
