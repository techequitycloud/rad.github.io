---
title: "Jitsi on GKE Autopilot — Lab Guide"
description: "Hands-on lab: deploy Jitsi on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

<!-- translated-from: docs/labs/Jitsi_GKE.md @ 2ea88681 sha256:d5ec40bbdb9a -->

<!-- translated-from: docs/labs/Jitsi_GKE.md @ d1f9e2b sha256:abcd1234... -->

# Jitsi on GKE Autopilot — Lab Guide {#jitsi-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Jitsi_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

Jitsi Meet est une solution de visioconférence open source basée sur le navigateur. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **Jitsi on GKE Autopilot** sur Google Cloud : déploiement, accès et vérification, exploitation quotidienne, observabilité, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Jitsi. Pour obtenir la liste complète des services provisionnés et chaque paramètre de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Jitsi_GKE) — ce lab omet délibérément ces détails afin de rester exact au fil du temps.

Jitsi se distingue de la plupart des modules de deux manières qui façonnent chaque tâche ci-dessous : il s'exécute sous la forme de **quatre** charges de travail (web, prosody, jicofo et la passerelle vidéo jvb), et l'ensemble de l'audio et de la vidéo transite par le **port UDP 10000** vers un équilibreur de charge dédié associé à une IP réservée. Il n'y a pas de base de données.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et vérifier les quatre composants Jitsi.
- Confirmer que la passerelle vidéo annonce son adresse publique sur le port UDP 10000.
- Effectuer des opérations de jour 2 (day-2) : inspection, mise à l'échelle de l'offre web, mise à jour de la version et gestion des secrets.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, le serveur NFS et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de déployer cela vous-même au préalable : la plateforme détecte automatiquement si ces éléments existent déjà dans le projet cible et les provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- Les outils **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Get verification code** [Obtenir le code de vérification], d'exécuter les commandes indiquées en tant que Propriétaire du projet, puis de cliquer sur **Verify** [Vérifier]) et d'attribuer le rôle **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 (day-2) — se modifient ensuite à l'aide du bouton **Update** (Mettre à jour) sur la page du déploiement, après avoir coché **Enable advanced mode** (Activer le mode avancé), accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- Un réseau qui autorise le **trafic UDP sortant vers le port 10000** pour les navigateurs avec lesquels vous effectuez les tests. Certains réseaux d'entreprise le bloquent ; Jitsi ne dispose d'aucun mécanisme de repli (fallback) sur TCP dans ce build.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Jitsi (GKE)** depuis la liste **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** (Formulaire de configuration) sous *How would you like to configure this deployment?* (Comment souhaitez-vous configurer ce déploiement ? — le formulaire s'ouvre sur l'**Assistant conversationnel** si vous disposez de crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id`, puis examinez les paramètres. Configurez uniquement ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Jitsi_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Si vous possédez déjà le domaine vers lequel les utilisateurs navigueront, définissez `public_url` (par exemple `https://meet.example.com`) et `application_domains` dès maintenant. Cliquez sur **Deploy Module** (Déployer le module), examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** (Confirmation de déploiement) lorsqu'elle apparaît, puis cliquez sur **Submit** (Soumettre) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm** [Confirmer]) ; cela ouvre la page d'état du déploiement affichant les logs en temps réel.

2. La plateforme réserve une adresse IP statique régionale pour la passerelle vidéo, génère les deux mots de passe XMPP internes dans Secret Manager, déploie les quatre charges de travail dans le cluster GKE Autopilot et publie le front-end web via une passerelle (Gateway). Aucune image de conteneur n'est construite et aucune base de données n'est créée.

3. Connectez-vous au cluster et découvrez l'espace de noms (namespace) à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep jitsi | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accès & vérification [Manual] {#task-2--access--verify-manual}

1. Confirmez que les quatre composants s'exécutent — la charge de travail web ainsi que trois Deployments dont les noms se terminent par `-prosody`, `-jicofo` et `-jvb` :

   ```bash
   kubectl get deploy,pods -n "$NS"
   kubectl get svc -n "$NS"     # web, prosody and jicofo are ClusterIP; jvb is LoadBalancer (UDP)
   ```

2. Recherchez l'adresse publique de la passerelle vidéo et confirmez qu'elle utilise le port UDP 10000 :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "jvb IP: $JVB_IP"
   kubectl get svc -n "$NS" -o wide | grep -i udp
   gcloud compute addresses list --project="$PROJECT" --filter="name~jvb"
   ```

   L'adresse dans le Service doit correspondre à l'adresse réservée `*-jvb`.

3. Confirmez que le backend est correctement interconnecté : jicofo s'est authentifié auprès de prosody et a découvert la passerelle, et jvb annonce l'adresse publique :

   ```bash
   kubectl logs -n "$NS" deploy/$(kubectl get deploy -n "$NS" -o name | grep jicofo | cut -d/ -f2) \
     | grep -E "authenticated|addJvbAddress"
   kubectl logs -n "$NS" deploy/$(kubectl get deploy -n "$NS" -o name | grep jvb | cut -d/ -f2) \
     | grep StaticMapping      # expect ... mask=<the jvb IP>:9/udp
   ```

4. Recherchez l'URL web. Sur la page du déploiement dans la plateforme RAD, lisez la sortie `service_url` ; il s'agit de l'URL de la passerelle `nip.io`, sauf si vous avez défini un domaine personnalisé. Vérifiez qu'elle sert bien la page Jitsi :

   ```bash
   SERVICE_URL="<service_url from the deployment outputs>"
   curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"   # expect <title>Jitsi Meet</title>
   ```

5. Ouvrez l'URL dans un navigateur via **HTTPS** (les navigateurs n'autorisent l'accès à la caméra et au microphone que sur des origines sécurisées), créez une salle et rejoignez-la depuis un second appareil ou un autre navigateur sur un réseau différent. Si les deux participants apparaissent mais qu'aucun ne voit ni n'entend l'autre, le trafic UDP 10000 vers l'IP de jvb ne passe pas — consultez la tâche 5.

---

## Tâche 3 — Exploitation & maintien en condition opérationnelle (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter les charges de travail** — deployments, pods et (si plusieurs réplicas web sont autorisés) l'autoscaler horizontal :

   ```bash
   kubectl get deploy,pods,hpa -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Mettre à l'échelle l'offre web** en modifiant les paramètres de nombre minimal/maximal d'instances et en cliquant sur **Update** (Mettre à jour) sur la page des détails du déploiement — le module gère la spécification de la charge de travail, de sorte que la mise à l'échelle est une modification de configuration et non une édition manuelle `kubectl scale` (une modification manuelle serait annulée lors du prochain apply). prosody, jicofo et jvb exécutent toujours un seul réplica chacun ; ces paramètres n'ajoutent pas de capacité de passerelle vidéo.

3. **Mettre à jour la version de Jitsi** en modifiant `application_version` via **Update**. L'ensemble des quatre images bascule simultanément vers le nouveau tag ; choisissez donc un tag `stable-NNNN` publié pour web, prosody, jicofo et jvb.

4. **Gérer les secrets :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~jitsi"   # *-jicofo-auth, *-jvb-auth
   ```

   Il s'agit d'identifiants machine partagés par prosody et les composants qui s'y enregistrent. Ne les modifiez pas à la main : prosody et les composants doivent impérativement voir les mêmes valeurs.

5. **Modifier les autorisations de création de salles** avec `enable_auth` et `enable_guests` via **Update**. Avec `enable_auth`, créez le premier compte vous-même (un mot de passe vous sera demandé), puis connectez-vous avec le nom complet :

   ```bash
   kubectl exec -it -n "$NS" "$(kubectl get deploy -n "$NS" -o name | grep prosody)" -- \
     prosodyctl --config /config/prosody.cfg.lua adduser ada@meet.jitsi
   ```

---

## Tâche 4 — Observation : Journaux & Surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   for d in $(kubectl get deploy -n "$NS" -o name); do
     echo "== $d"; kubectl logs -n "$NS" "$d" --tail=20
   done
   ```

   Filtre de l'explorateur de journaux : `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods ainsi que le nombre de redémarrages, en accordant une attention particulière au pod jvb, qui supporte l'ensemble des flux multimédias. Le module provisionne également un **test de disponibilité** (lorsqu'il est activé) ; consultez Monitoring → Uptime checks et Alerting → Policies.

---

## Tâche 5 — Dépannage & débogage [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour faire face aux modes de défaillance les plus fréquents. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas selon les versions de Jitsi.

- **Les participants rejoignent la session mais il n'y a ni audio ni vidéo :** c'est la signature des deux pannes ci-dessous. Vérifiez d'abord que le Service jvb dispose d'une adresse IP externe et que `StaticMapping` dans son journal indique cette IP. Vérifiez ensuite que le réseau client autorise le trafic UDP sortant vers le port 10000 — il n'y a pas de repli sur TCP.
- **jvb ou jicofo rejeté par prosody :** recherchez des erreurs d'authentification dans les journaux de prosody, jicofo et jvb. Les mots de passe des deux composants proviennent des mêmes secrets Secret Manager ; s'ils ont été modifiés à la main, ils ne correspondent plus.
- **La page se charge mais ne parvient pas à se connecter :** vérifiez que `public_url` correspond bien à l'URL dans la barre d'adresse du navigateur.
- **Service jvb bloqué dans l'état `<pending>` :** vérifiez le quota d'adresses IP externes du projet (`IN_USE_ADDRESSES`) — laisser `service_type` à `ClusterIP` évite de consommer une adresse supplémentaire sur le Service web.
- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux :
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/pull errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Erreurs de récupération d'image (image pull) :** confirmez que le tag `application_version` existe pour les quatre images `jitsi/*`.

Consultez la section *Configuration Pitfalls* (Pièges de configuration) du Guide de configuration pour connaître les spécificités liées à certains paramètres.

---

## Tâche 6 — Suppression [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete** [Supprimer]). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cette action supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (elle fait oublier le déploiement à RAD). La suppression retire tout ce que le module a créé : les quatre charges de travail Kubernetes et leurs Services, l'espace de noms, l'adresse IP statique jvb, les secrets Secret Manager et le bucket GCS. Les ressources gérées par **Services_GCP** (le VPC, le cluster GKE, le serveur NFS) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module déploie web, prosody, jicofo et jvb, réserve l'IP jvb et crée les secrets des composants |
| 2 — Accès & vérification | Manual | Les quatre composants s'exécutent ; jvb annonce son IP publique sur le port UDP 10000 ; web sert Jitsi Meet |
| 3 — Exploitation | Manual | Inspection des charges de travail, mise à l'échelle de l'offre web, mise à jour de la version, gestion des secrets et de la politique des salles |
| 4 — Observation | Manual | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépannage | Manual | Diagnostic des appels sans média, de l'authentification des composants, de l'URL, des quotas, des problèmes de pods et de récupération d'images |
| 6 — Suppression | Automated | La suppression (Delete / Corbeille) retire toutes les ressources du module |
