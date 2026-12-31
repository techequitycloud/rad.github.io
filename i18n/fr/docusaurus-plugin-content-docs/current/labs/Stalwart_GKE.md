---
title: "Stalwart sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer Stalwart sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Stalwart_GKE.md @ 2ea88681 sha256:cf65529ed760 -->

# Stalwart sur GKE Autopilot — Guide de lab {#stalwart-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Stalwart_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** 60 à 90 minutes

Stalwart est un serveur de messagerie open-source qui gère SMTP, IMAP, POP3, JMAP et
ManageSieve à partir d'un unique binaire. Ce lab vous guide à travers l'ensemble du
cycle de vie opérationnel du module **Stalwart sur GKE Autopilot** sur Google Cloud :
déployez-le, accédez-y et vérifiez-le, exploitez-le au quotidien, observez-le,
diagnostiquez les problèmes courants et supprimez-le.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google
Cloud**, et non sur les fonctionnalités du produit Stalwart ou sur l'exécution d'un
domaine de messagerie de production. Pour obtenir la liste complète des services
approvisionnés et chaque paramètre de configuration (organisé par groupe), consultez
le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Stalwart_GKE) — ce
lab évite délibérément de dupliquer ces détails afin de rester exact au fil du
temps.

> **Ce que ce lab peut et ne peut pas montrer.** Il vérifie que Stalwart démarre avec
> Cloud SQL et que les ports de messagerie sont publiés sur l'équilibreur de charge.
> Il ne peut pas montrer le trafic de messagerie en transit : cela nécessite un vrai
> domaine avec des enregistrements MX et un DNS inverse, et Google Cloud bloque
> **sortant** le port 25 de chaque VM et pod, donc l'envoi vers d'autres domaines
> nécessite un relais smart-host sur le port 587.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et vérifier la charge de travail ainsi que ses sept ports publiés.
- Effectuer les opérations de jour 2 : inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et le stockage.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL pour MySQL,
  Artifact Registry et les comptes de service partagés dont dépend ce module). Vous
  n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte
  automatiquement si cela existe déjà dans le projet cible et le provisionne avant ce
  module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et
  `gcloud auth application-default login` effectués.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir un code de vérification** (**Get verification code**), exécutez les commandes affichées en tant que propriétaire du projet, puis cliquez sur **Vérifier** (**Verify**)) et d'attribuer le rôle **Propriétaire** (**Owner**) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de dimensionnement et de version des tâches de jour 2 — se modifient ensuite via **Mettre à jour** (**Update**) sur la page du déploiement après avoir coché **Activer le mode avancé** (**Enable advanced mode**), accessible à tout compte tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- **`openssl`** et **`nc`** (netcat) sur votre poste de travail, pour les vérifications de ports de la tâche 2.

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Le module crée l'administrateur (`admin` avec un mot de passe aléatoire) dans Secret Manager ; vous le lisez
   à la tâche 2. Pour choisir le vôtre à la place, créez un secret avec la valeur `username:password` et associez-le
   comme indiqué dans le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Stalwart_GKE).

2. Ouvrez **Solutions → Catalogue de solutions → Modules RAD** (**Solutions → Solution Catalog → RAD modules**) dans la navigation supérieure de la plateforme RAD, ouvrez **Stalwart (GKE)** depuis la liste **Modules de la plateforme** (**Platform Modules**) pour lancer la configuration, choisissez **Formulaire de configuration** (**Configuration Form**) sous *Comment souhaitez-vous configurer ce déploiement ?* (*How would you like to configure this deployment?*) (le formulaire s'ouvre sur l'**Assistant conversationnel** (**Conversational Assistant**) si vous possédez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id` et examinez les paramètres.
   Ne configurez que ce dont vous avez besoin — le
   [Guide de configuration](https://docs.radmodules.dev/docs/modules/Stalwart_GKE)
   documente chaque paramètre par groupe, avec ses valeurs par défaut. Recommandé pour ce module :
   `max_instance_count = 1` et `application_display_name = "Stalwart Mail Server"`.
   Cliquez sur **Déployer le module** (**Deploy Module**), examinez le coût estimé dans la boîte de dialogue de **Confirmation du déploiement** (**Deployment Confirmation**) lorsqu'elle apparaît et cliquez sur **Soumettre** (**Submit**) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirmer** (**Confirm**)), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

3. La plateforme construit l'image conteneurisée enveloppe (wrapper), réserve une adresse IP statique régionale, crée
   la base de données et l'utilisateur Stalwart dans Cloud SQL (MySQL 8.0) avec son secret de mot de passe,
   et déploie un StatefulSet à réplica unique avec un PVC de 10 Gio à
   `/var/lib/stalwart`, derrière un Service `LoadBalancer` qui publie les ports 443, 25,
   465, 587, 993, 995 et 4190. Il n'y a pas de job d'initialisation d'application — Stalwart crée
   ses propres tables lors de la première connexion. Les premiers déploiements prennent environ **20 à 35 minutes**.

4. Connectez-vous au cluster et découvrez l'espace de noms avec des filtres agnostiques quant au nom :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep stalwart | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all,pvc -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que le pod est en cours d'exécution et lisez les lignes de démarrage écrites par le point d'entrée (entrypoint) —
   elles nomment la cible DataStore et indiquent si un administrateur a été fourni :

   ```bash
   POD=$(kubectl get pods -n "$NS" -o jsonpath='{.items[0].metadata.name}')
   kubectl get pod -n "$NS" "$POD"
   kubectl logs -n "$NS" "$POD" | grep '\[startup\]'
   # [startup] DataStore=MySql 10.x.x.x:3306/... as ... (password via env DB_PASSWORD, not in the file)
   # [startup] recovery_admin=<set>
   ```

   Lisez l'administrateur depuis Secret Manager (la valeur est `username:password`) :

   ```bash
   SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~recovery-admin" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$SECRET" --project="$PROJECT"
   ```

2. Vérifiez l'intégrité depuis l'intérieur du pod. Le port 443 doit répondre ; le port 8080 qui répond
   signifie que Stalwart est toujours sur sa surface de amorçage/récupération (attendu jusqu'à ce que
   la configuration du serveur soit appliquée — voir l'étape 4) :

   ```bash
   kubectl exec -n "$NS" "$POD" -- curl -sk -o /dev/null -w '443:  %{http_code}\n' https://127.0.0.1:443/healthz/live
   kubectl exec -n "$NS" "$POD" -- curl -s  -o /dev/null -w '8080: %{http_code}\n' http://127.0.0.1:8080/healthz/live
   ```

3. Trouvez l'IP externe et confirmez chaque port publié :

   ```bash
   EXTERNAL_IP=$(kubectl get svc -n "$NS" \
     -o jsonpath='{.items[?(@.spec.type=="LoadBalancer")].status.loadBalancer.ingress[0].ip}')
   echo "External IP: $EXTERNAL_IP"
   kubectl get svc -n "$NS" -o jsonpath='{range .items[*].spec.ports[*]}{.name}{"\t"}{.port}{"\n"}{end}'

   for p in 25 443 465 587 993 995 4190; do nc -z -w 3 "$EXTERNAL_IP" "$p" && echo "$p open" || echo "$p closed"; done

   # ManageSieve answers in plain text with Stalwart's own banner:
   nc -w 3 "$EXTERNAL_IP" 4190 | head -3
   ```

   Le port 25 peut apparaître comme fermé **depuis votre poste de travail** si votre propre réseau bloque
   le trafic sortant sur le port 25 — il s'agit d'une restriction côté client, et non du déploiement.

4. **Connaître l'état actuel.** Le module configure uniquement le DataStore de Stalwart.
   Les domaines, écouteurs (listeners) et certificats TLS sont stockés dans la base de données et sont appliqués avec
   `stalwart-cli` (une image distincte, `ghcr.io/stalwartlabs/cli`) sur un domaine de messagerie
   réel — le module ne fait pas cela. Tant que cela n'est pas fait, le port 8080 reste ouvert dans
   le pod et les connexions HTTPS vers `$EXTERNAL_IP` depuis l'extérieur du VPC peuvent être
   fermées sans certificat, même si la vérification interne au pod sur le port 443 renvoie 200.
   C'est l'état attendu d'un déploiement frais, et non un dysfonctionnement.

---

## Tâche 3 — Exploiter et maintenir en fonctionnement (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — StatefulSet, pod, PVC et (uniquement si
   `max_instance_count > 1`) l'autoscaler et le budget de perturbation (disruption budget) :

   ```bash
   kubectl get statefulset,pods,pvc,hpa,pdb -n "$NS"
   kubectl describe statefulset -n "$NS"
   ```

2. **Maintenir un seul réplica.** Si `hpa` apparaît ci-dessus, définissez `max_instance_count = 1`
   via **Mettre à jour** (**Update**) sur la page des détails du déploiement — un deuxième réplica nécessite le coordinateur adossé à Redis de Stalwart, que ce module ne configure pas. La mise à l'échelle est une modification de configuration, et non un `kubectl scale` manuel (une modification manuelle serait
   annulée lors du apply suivant).

3. **Mettre à jour la version de l'application** en modifiant `application_version` pour une autre
   version exacte de Stalwart (par ex. `v0.16.x`) via **Mettre à jour** (**Update**) ; une nouvelle image est construite et le
   StatefulSet redémarre le pod (roll). Si vous reconstruisez sous la **même**
   balise (tag), redémarrez le pod vous-même pour que la nouvelle image soit récupérée :

   ```bash
   kubectl rollout restart statefulset -n "$NS" "$(kubectl get statefulset -n "$NS" -o jsonpath='{.items[0].metadata.name}')"
   ```

4. **Confirmer l'IP statique** vers laquelle les enregistrements MX et DNS doivent pointer :

   ```bash
   gcloud compute addresses list --project="$PROJECT" --filter="name~stalwart" \
     --format="table(name,address,region,status)"
   ```

5. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~stalwart"
   kubectl get secrets,jobs,cronjobs -n "$NS"     # db-create; …-files-export, …-db-export (SUSPEND True)
   ```

   La sauvegarde planifiée est le CronJob `…-files-export` : il sauvegarde d'abord la base de données, puis
   le PVC. `…-db-export` est conservé, suspendu ; un job créé à partir de celui-ci manuellement sauvegarde
   uniquement la base de données. Pour effectuer une sauvegarde immédiate :
   `kubectl create job backup-now --from=cronjob/NAME-files-export -n "$NS"`, avec le nom
   indiqué par la liste ci-dessus.
   Consultez le Guide de configuration, Groupe 17. *Non exécuté sur Stalwart.*

6. **Ouvrir une session de base de données** pour inspection (Stalwart gère ses propres tables — regardez,
   ne modifiez pas) :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   # Role and database are tenant-prefixed (e.g. stalwartdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^stalwart" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — Stalwart enregistre ses journaux dans stdout (la journalisation dans un fichier n'est pas activée), donc tout
   se trouve dans `kubectl logs` et Cloud Logging :

   ```bash
   kubectl logs -n "$NS" "$POD" --tail=50
   ```

   Filtre de l'explorateur de journaux (Logs Explorer) :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et
   de la mémoire des pods, les compteurs de redémarrage et l'utilisation des PVC. Le test de disponibilité (uptime check) du module est
   désactivé par défaut (il sonderait du HTTP simple sur le port 443 en HTTPS exclusif de Stalwart) ; examinez Alertes → Politiques (Alerting → Policies) pour toute politique que vous auriez configurée.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous risquez le plus de rencontrer. Il s'agit de
diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Stalwart.

- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux :
  ```bash
  kubectl describe pod -n "$NS" "$POD"          # Events: scheduling, probe, PVC mount errors
  kubectl logs -n "$NS" "$POD" --previous       # logs from the crashed container
  ```
  Une ligne `FATAL: DB_IP is empty or unset` (ou `DB_NAME` / `DB_USER` / `DB_PASSWORD`)
  signifie que le socle (foundation) n'a pas injecté les paramètres de la base de données — le point d'entrée
  refuse de démarrer plutôt que de retomber sur la surface de amorçage 8080.
- **La sonde de démarrage (startup probe) continue d'échouer :** la sonde est en TCP sur le port 443, qui ne s'attache que lorsque
  Stalwart démarre normalement. Vérifiez dans les journaux s'il y a une erreur de connexion au DataStore et
  confirmez que l'instance Cloud SQL est `RUNNABLE`. Ne « corrigez » **pas** ce problème en pointant
  la sonde vers le port 8080 — ce port répond précisément lorsque Stalwart n'a pas pu démarrer.
- **Le pod est Ready mais le port 8080 répond toujours :** le DataStore est connecté mais aucune configuration de serveur
  (domaines, écouteurs, TLS) n'a été appliquée — voir la tâche 2,
  étape 4. Aucune sonde ne peut détecter cela ; il s'agit d'une vérification opérateur.
- **Erreurs de connexion à la base de données après modification de `database_password_length` :** le
  nouveau mot de passe a atteint Secret Manager mais pas l'utilisateur Cloud SQL. Évitez de le modifier
  sur un déploiement en cours d'exécution.
- **Pod en attente (Pending) / pas d'IP externe :** vérifiez les événements `kubectl describe pod` pour
  des problèmes de ressources ou de quotas, et confirmez que le projet dispose d'une IP externe régionale libre
  pour l'adresse réservée.
- **Le courrier sortant n'arrive jamais ailleurs :** Google Cloud bloque le port 25 sortant.
- Configurez Stalwart pour relayer via un smart host sur le port 587.
- **Erreurs de tirage d'image (Image pull) :** confirmez que l'image existe dans Artifact Registry et que le compte de service
  du nœud peut la récupérer.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du Guide de configuration pour les subtilités liées à des paramètres spécifiques.

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Déploiements** (**Deployments**), ouvrez le déploiement et cliquez sur l'icône de **Corbeille** (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purger** (**Purge**) (depuis la même boîte de dialogue **Supprimer** (**Delete**)) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). La suppression (Delete) supprime tout ce que le module a créé — la charge de travail Kubernetes,
le Service et l'espace de noms, l'adresse IP statique réservée, la base de données et l'utilisateur Stalwart,
le secret du mot de passe de la base de données, les buckets GCS et les images Artifact Registry. Les ressources
possédées par **Services_GCP** (le VPC, le cluster GKE, l'instance Cloud SQL partagée,
le registre) sont gérées séparément et ne sont pas supprimées ici. Le
secret `stalwart-recovery-admin` que vous avez créé manuellement à la tâche 1 n'est pas géré par
le module — supprimez-le vous-même :

```bash
gcloud secrets delete stalwart-recovery-admin --project="$PROJECT"
```

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Image conteneurisée enveloppe, IP statique, base de données Cloud SQL (MySQL 8.0), StatefulSet à réplica unique avec PVC, LoadBalancer avec le port 443 + six ports de messagerie |
| 2 — Accéder et vérifier | Manuel | Le journal de démarrage affiche le DataStore ; 443 sain dans le pod ; les sept ports accessibles ; bannière ManageSieve ; état 8080 compris |
| 3 — Exploiter | Manuel | Inspection de la charge de travail, maintien d'un seul réplica, mise à jour de la version, confirmation de l'IP statique, gestion des secrets/jobs, accès BDD |
| 4 — Observer | Manuel | Interrogation de Cloud Logging ; examen des métriques GKE et des politiques d'alerte |
| 5 — Dépanner | Manuel | Diagnostic des pannes, sondes, état d'amorçage, base de données, IP et problèmes de messagerie sortante |
| 6 — Supprimer | Automatisé | Delete (Corbeille) supprime toutes les ressources du module ; suppression du secret admin créé à la main |
