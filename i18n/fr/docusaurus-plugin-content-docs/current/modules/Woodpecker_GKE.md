---
title: "Woodpecker CI sur GKE Autopilot"
description: "Guide de configuration pour le déploiement de Woodpecker CI sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Woodpecker_GKE.md @ 2ea88681 sha256:fe4975e578a4 -->

# Woodpecker CI sur GKE Autopilot {#woodpecker-ci-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Woodpecker_GKE.png" alt="Woodpecker CI on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Woodpecker CI est un moteur CI/CD léger et natif conteneur — une alternative plus simple et auto-hégeable à Drone. Les pipelines sont définis sous forme de fichiers YAML, et chaque étape de pipeline s'exécute dans son propre conteneur. Woodpecker prend en charge GitHub, Gitea, Forgejo, GitLab et Bitbucket en tant que « forges » (le terme employé par Woodpecker pour désigner l'hôte Git connecté). Ce module déploie Woodpecker sur **GKE Autopilot** par-dessus le socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

**Il n'y a pas de `Woodpecker_CloudRun`, et il n'y en aura pas.** Le backend d'exécution de Woodpecker (`WOODPECKER_BACKEND=kubernetes`) a besoin d'un véritable accès à l'API Kubernetes pour créer dynamiquement un pod pour chaque étape de pipeline — Cloud Run ne dispose d'aucun privilège pour le mode docker-in-docker et d'aucune API Kubernetes à appeler. Consultez [Woodpecker_Common](Woodpecker_Common.md) pour les détails complets ; il s'agit de la même classe architecturale d'écart que les autres modules **Common + GKE uniquement** de ce catalogue (Kopia, RocketChat, Immich, Temporal, Prowlarr, VictoriaMetrics, Plausible, LobeChat, Supabase).

Ce guide se concentre sur les services cloud utilisés par Woodpecker et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, mise à l'échelle automatique, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls et cycle de vie du déploiement —, reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Woodpecker CI sur RAD, et comment cela se compare {#what-woodpecker-ci-costs-on-rad-and-how-that-compares}

**Exécuter Woodpecker CI sur des pods GKE Autopilot dans votre propre projet Google Cloud coûte environ 136,37 $/mois en frais Google Cloud**, en plus de frais de module RAD uniques de 175 crédits prélevés au moment du déploiement. Woodpecker nécessite une base de données PostgreSQL en arrière-plan, ce qui représente, avec le pod lui-même, l'essentiel de ces 136,37 $. Dans un projet géré par RAD, les frais de module tombent à 157,5 crédits (10 % de moins) et le coût de fonctionnement est décompté à l'heure en crédits au lieu d'être facturé directement par Google — consultez la section [Suspendre gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous pour découvrir l'avantage exclusif des projets gérés par RAD qu'un VPS auto-hébergé ne peut pas égaler. Woodpecker est proposé sur GKE uniquement — il n'existe pas de variante Cloud Run pour ce module.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module (unique) | 175 crédits | 157,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build à la création, 5 mises à jour par mois (mois civil UTC) gratuites puis 2 crédits chacune, aucun frais pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients constituent l'exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût de fonctionnement Google Cloud | 136,37 $/mois, facturé par Google au tarif public | ~136 crédits/jour, décomptés au tarif public majoré de la marge de RAD |

**Coût de fonctionnement par défaut dans votre propre projet**

| Ressource | USD/mois (tarif public Google, us-central1) |
|---|---|
| Pod GKE Autopilot, 2 vCPU / 4 Gio | 79,35 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre unique cluster, sinon ~73 $ |
| **Total** | **136,37 $** |

*Les frais de gestion du cluster GKE sont exclus du total ci-dessus car ils sont répartis entre toutes les applications GKE du projet — 0 $ s'il s'agit de la seule, sinon environ 73 $/mois partagés entre toutes celles que vous exécutez.*

### Comment cela se compare {#how-it-compares}

- Woodpecker CI est distribué uniquement sous forme de logiciel auto-hébergé — son site de projet ne propose aucune offre SaaS hébergée (vérifié le 8 octobre 2026), la comparaison se résume donc à « gérer un VPS soi-même » ou « laisser RAD gérer la même stack reposant sur Postgres ».
- Une comparaison auto-hébergée : un Hetzner CPX22 (2 vCPU/4 Go) coûte environ 24 $/mois, un Droplet DigitalOcean 2 vCPU/4 Go coûte également 24 $/mois, et une instance GCP Compute Engine e2-standard-2 (2 vCPU/8 Go) revient à environ 49 $/mois — de quoi exécuter ensemble le serveur Woodpecker, un agent et Postgres, pour un prix facial inférieur à la stack GKE gérée par RAD.
- Ce que ce prix n'inclut pas : les sauvegardes, les correctifs de sécurité, le renouvellement des certificats TLS et la charge opérationnelle liée au maintien d'un serveur CI à jour et en ligne — les services gérés Cloud SQL, Secret Manager et la surveillance de RAD prennent cela en charge pour vous.

### Suspendre gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

C'est l'avantage phare d'un projet géré par RAD, et cela ne coûte rien pendant la suspension.
La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet — bénéficiant de la suppression douce récupérable de 30 jours propre à Google. Contrairement à la suppression d'un module unique, cela ne supprime **pas** un à un Cloud SQL, une quelconque machine virtuelle ou ressource de calcul : le projet tout entier s'arrête simplement, et rien n'est facturé pendant son inactivité puisque la facturation est déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront exploitables après leur restauration ; il ne faut donc pas compter sur la restauration comme méthode de récupération d'un projet supprimé. Avant de supprimer, assurez-vous d'avoir réalisé des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, réalisable dans les 30 jours et uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous invite à lancer une mise à jour (Update) sur chaque déploiement pour confirmer que tout est revenu en place. Étant donné qu'aucune ressource n'a été individuellement détruite, cette mise à jour retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification et non d'une reconstruction, et une mise à jour ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Ce que cela requiert : vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez le restaurer vous-même dans un délai de 30 jours — passé ce délai, Google le supprime définitivement — et la restauration est traitée comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours couvrir le plancher du palier (100 crédits pour le palier bac à sable (sandbox) utilisé par la plupart des sessions d'étude/démo conviennent). Google indique que la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.

Un point important à noter : les sauvegardes nocturnes sont écrites dans un compartiment (bucket) situé à l'intérieur du projet, et ce compartiment conserve les objets supprimés pendant seulement 7 jours (suppression douce Cloud Storage, telle que configurée par le module) ; ne comptez donc pas dessus une fois le projet supprimé, même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Woodpecker CI et souhaitez conserver ce travail, copiez une sauvegarde à l'extérieur (vers Google Drive ou un compartiment hors du projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Ne payer qu'en cas d'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois les 30 jours écoulés sur un projet géré par RAD, il n'y a pas de suspension gratuite — la suppression supprime définitivement les ressources, et ramener Woodpecker CI implique de le redéployer à partir de zéro. Cela coûte 175 crédits (les frais de module ; les builds sont inclus).

La suppression ne permet de faire des économies que si Woodpecker CI devait par ailleurs rester inutilisé assez longtemps pour amortir ce coût de redéploiement par rapport à son propre coût de fonctionnement — pour Woodpecker CI, cela représente environ 4 jours ou plus. L'essentiel de ce coût de fonctionnement provient généralement de la base de données — elle ne s'arrête que lorsque plus rien d'autre dans le projet ne l'utilise, de sorte que supprimer cette application alors qu'une autre partage le projet ne permet d'économiser que sa propre part de calcul.

Conservez d'abord vos données : les sauvegardes nocturnes vont dans un compartiment inclus dans le déploiement et sont supprimées avec lui, pensez donc à copier la dernière sauvegarde avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés (Managed Environments) {#lab-sessions-and-managed-environments}

Sessions de lab, pour la formation : un formateur anime une session pour une classe. Chaque participant dispose de l'application dans son propre projet Google Cloud pendant une durée de 15 minutes à 24 heures, dans la limite d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque emplacement, soit chaque participant paie pour son propre compte.
Tout est supprimé à la fin de la session et les crédits inutilisés sont restitués au formateur.

Environnements gérés, pour les cabinets de conseil : un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il alimente, et règle directement avec le client. Si le solde du portefeuille faibli, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, incluant le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou paiement mobile.

**Sources (8 octobre 2026) :** prix publics de l'API Google Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les frais propres de RAD et les estimations de crédits journaliers ; [documentation Google sur la suppression et la restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les affirmations concernant la pause et la restauration.

## 1. Vue d'ensemble {#1-overview}

Woodpecker s'exécute sous la forme d'un **pod unique regroupant le serveur et l'agent** dans un seul conteneur, adossé à Cloud SQL PostgreSQL :

| Capacité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Un pod exécute à la fois le serveur (API HTTP + interface web) et l'agent (exécuteur d'étapes de pipeline), 2 vCPU / 4 Gio par défaut |
| Base de données | Cloud SQL pour PostgreSQL 15 | Le serveur migre automatiquement son propre schéma au démarrage ; aucun job de migration séparé |
| Exécution des pipelines | GKE Autopilot, via un RBAC délimité à l'espace de noms `Role` | L'agent crée dynamiquement un pod Kubernetes (ainsi que des PVC, Services et Secret nécessaires) pour chaque étape de pipeline, dans le MÊME espace de noms que celui où s'exécute l'agent lui-même |
| Secrets | Secret Manager | Un secret : `WOODPECKER_AGENT_SECRET`, authentifiant la connexion gRPC co-localisée serveur ⟷ agent |
| Forge (hôte git) | aucun provisionné — externe | Valeurs Gitea/Forgejo fictives par défaut ; pointez vers une véritable instance après le déploiement |
| Ingress | Cloud Load Balancing | `LoadBalancer` par défaut ; le déploiement de référence a utilisé `ClusterIP` en raison d'un quota d'adresses IP externes épuisé (voir la section §6) |

**Valeurs par défaut judicieuses utiles à connaître d'emblée :**

- **Le serveur et l'agent sont co-localisés dans un seul pod, et non deux.** La version officielle de Woodpecker fournit le serveur et l'agent sous forme de deux images distinctes (docker-compose les exécute comme deux conteneurs). Ce module greffe le binaire de l'agent sur l'image du serveur et le lance en tant que processus en arrière-plan avant d'exécuter la commande `exec` sur le serveur — ce qui est nécessaire car le backend Kubernetes de l'agent doit s'exécuter sous le MÊME ServiceAccount Kubernetes que celui doté du RBAC privilégié accordé par ce module, et le mécanisme générique de type `additional_services` de GKE n'exécute pas de déploiements sidecar sous le propre ServiceAccount de l'application principale (seul le déploiement principal le fait).
- **L'agent nécessite un RBAC élevé au sein du cluster.** `Woodpecker_GKE` de `woodpecker.tf` provisionne directement un `kubernetes_role_v1` + `kubernetes_role_binding_v1` délimité à l'espace de noms (aucune modification du socle `App_GKE` n'a été nécessaire). Voir la section §3 pour tous les détails.
- **Aucune balise `:latest` n'existe en amont, par conception.** Confirmé en conditions réelles : `docker run woodpeckerci/woodpecker-server:latest` affiche simplement un avis concernant le schéma de balises et s'arrête — une mesure délibérée visant à prévenir les mises à niveau majeures accidentelles. `application_version = "latest"` se résout en interne vers une version `v3.21.0` épinglée.
- **Les deux images amont sont véritablement sans distribution (distroless).** Confirmé via `docker
  export` : l'ensemble du système de fichiers racine (rootfs) se compose du binaire unique et de `/etc/passwd,group,
  hosts` — aucun shell du tout. L'image personnalisée greffe un binaire `busybox:musl` statique (la balise par défaut `busybox:stable` est liée dynamiquement et échoue dans ce rootfs dépourvu de bibliothèque C standard) afin de permettre l'exécution du point d'entrée cloud.
- **Le serveur exige impérativement une forge pour pouvoir démarrer.** Confirmé en conditions réelles : l'omission de la configuration de la forge entraîne un arrêt fatal (« forge not configured »), et non une page vide dégradée. Ce module utilise par défaut des valeurs Gitea/Forgejo fictives afin de se déployer proprement ; les déclencheurs de pipeline réels nécessitent qu'une vraie forge soit enregistrée après le déploiement (§6).
- **Instance unique, non négociable.** `max_instance_count` est strictement plafonné à `1` par une validation au moment de la planification (plan-time) — chaque pod exécute un serveur et un agent co-localisés, et le serveur de Woodpecker ne dispose d'aucune coordination multi-instance documentée ou vérifiée pour son propre état stocké en base de données.
- **Point de terminaison de santé :** `GET /healthz`, confirmé en conditions réelles comme renvoyant `204 No
  Content`, sans authentification.

---

## 2. Services Google Cloud et méthodes d'exploration {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Woodpecker {#a-gke-autopilot--the-woodpecker-workload}

Un pod unique exécute à la fois le serveur et l'agent (déploiement par défaut).

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Woodpecker pour afficher le pod et les événements.
- **CLI :**
  ```bash
  kubectl get deployment,pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deployment/<service-name> --tail=100
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment fonctionnent la planification Autopilot et Workload Identity.

### B. Cloud SQL — PostgreSQL 15 {#b-cloud-sql--postgresql-15}

```bash
gcloud sql instances list --project "$PROJECT"
gcloud sql databases list --instance=<instance-name> --project "$PROJECT"
```

Aucun job de migration séparé ne s'exécute — confirmé en conditions réelles : le serveur de Woodpecker migre automatiquement son propre schéma au démarrage (« Initializing Schema » apparaît automatiquement face à une base de données vide). Seul un job `db-init` (création du rôle et de la base de données) s'exécute lors du premier déploiement.

### C. Secret Manager — un secret {#c-secret-manager--one-secret}

```bash
gcloud secrets list --project "$PROJECT" --filter="name~agent-secret"
gcloud secrets versions access latest --project "$PROJECT" --secret=<secret-name>
```

`WOODPECKER_AGENT_SECRET` authentifie la connexion gRPC interne entre le serveur et l'agent co-localisés. Consultez [Woodpecker_Common §2](Woodpecker_Common.md#2-woodpecker_agent_secret--the-one-generated-secret) pour plus de détails.

### D. RBAC — les permissions d'exécution de pipeline de l'agent {#d-rbac--the-agents-pipeline-execution-permissions}

```bash
kubectl get role,rolebinding -n "$NAMESPACE"
kubectl describe role <resource-prefix> -n "$NAMESPACE"
```

Un objet `Role` délimité à l'espace de noms accorde les droits `{persistentvolumeclaims, services,
secrets: create, delete}`, `{pods: watch, create, delete, get, list}` et `{pods/log: get}` — tirés directement du modèle RBAC officiel du chart Helm de Woodpecker, et non devinés. Le sujet `RoleBinding` correspond au propre ServiceAccount Kubernetes du pod, lié par son nom. Consultez [Woodpecker_Common §6](Woodpecker_Common.md#6-kubernetes-execution-backend) et la section §3 ci-dessous pour le mécanisme complet.

### E. Réseau et ingress {#e-networking--ingress}

```bash
kubectl get svc -n "$NAMESPACE"
gcloud compute addresses list --project "$PROJECT"
```

`service_type` utilise par défaut `LoadBalancer` (externe), ce qui correspond à la valeur par défaut du socle. Les webhooks de la forge doivent pouvoir atteindre ce serveur depuis Internet pour que les pipelines se déclenchent automatiquement — voir la section §6 pour connaître l'écart de configuration du déploiement de référence concernant `ClusterIP` et savoir quand le rétablir.

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

La sortie standard et le flux d'erreur (stdout/stderr) du pod sont acheminés vers Cloud Logging ; les métriques GKE sont acheminées vers Cloud Monitoring.

```bash
gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
  --project "$PROJECT" --limit 50
```

Un objet `uptime_check_config` est disponible, désactivé par défaut, ciblant `/healthz`.

---

## 3. Comportement de l'application Woodpecker {#3-woodpecker-application-behaviour}

- **Serveur et agent co-localisés, un seul conteneur.** `entrypoint.sh` lance l'agent en tant que processus en arrière-plan, puis exécute la commande `exec` sur le serveur au premier plan :
  ```sh
  if [ "${1:-}" = "/bin/woodpecker-server" ]; then
    /bin/woodpecker-agent &
  fi
  exec "$@"
  ```
  Cela est nécessaire car le mécanisme générique de type `additional_services` de GKE exécute un déploiement sidecar sous le ServiceAccount par défaut de l'espace de noms, et non sous le propre ServiceAccount Kubernetes de l'application principale — or le backend Kubernetes de l'agent doit s'exécuter sous l'identité à laquelle le RBAC `Role`/`RoleBinding` décrit ci-dessous accorde réellement des permissions.
- **RBAC, lié uniquement par le nom du ServiceAccount.** Confirmé en conditions réelles via `kubectl
  get deployment -o jsonpath='{.spec.template.spec.serviceAccountName}'` : `App_GKE` nomme le KSA (Kubernetes ServiceAccount) du pod d'après le préfixe de ressource **délimité au locataire (tenant-scoped)** (par ex. `gkee6a1e84d`) bien que le KSA réside à l'intérieur de l'espace de noms **délimité à l'application (app-scoped)** (par ex. `woodpeckergkee6a1e84d`). Le sujet `RoleBinding` utilise ce nom délimité au locataire. Cela a nécessité son propre bloc `provider "kubernetes" {}` (`Woodpecker_GKE/provider-auth.tf`) — la configuration interne du fournisseur Kubernetes propre à `App_GKE` est privée pour ce module et n'est pas héritée par le module d'application appelant.
- **Un disque par pipeline, une machine par pipeline.** Les étapes d'un pipeline partagent un disque de 10 Go qu'une seule machine peut utiliser à la fois, le module maintient donc sur la même machine les étapes qui s'exécutent conjointement (`WOODPECKER_BACKEND_K8S_STORAGE_RWX=false` et `WOODPECKER_BACKEND_K8S_POD_AFFINITY`). Sur les sites déployés avant le 28-12-2026, chaque pipeline restait indéfiniment bloqué à sa première étape : mettez un tel site à jour et relancez le pipeline.
- **Les services et les étapes parallèles ont besoin d'espace sur une machine.** Une étape qui ne spécifie aucune ressource réserve 100m de CPU et 512 Mo, et peut en utiliser davantage lorsque la machine en dispose. Si un pipeline doté de services reste à l'état « pending », sa machine est saturée : réduisez les chiffres de ses étapes à l'aide de `backend_options.kubernetes.resources.requests`, ou relancez-le. Les étapes s'exécutant les unes après les autres ne sont pas concernées. Attribuez à un build lourd des valeurs qui lui sont propres et plus élevées.
- **Les pods de pipeline s'exécutent dans le propre espace de noms de l'agent.** `WOODPECKER_BACKEND_K8S_NAMESPACE` est défini sur l'espace de noms réel délimité à l'application du pod, de sorte que l'attribution RBAC est un objet `Role` cloisonné à l'espace de noms, et non un objet `ClusterRole` à l'échelle du cluster.
- **La configuration de la forge est requise pour démarrer, et non seulement pour se connecter.** Confirmé en conditions réelles : le serveur s'arrête de manière fatale (« forge not configured ») si aucune forge n'est définie — contrairement à d'autres applications de ce catalogue (par ex. Outline) qui démarrent correctement sans fournisseur d'authentification et affichent simplement une page de connexion vide. Des valeurs Gitea/Forgejo fictives (`WOODPECKER_GITEA_URL`, `WOODPECKER_GITEA_CLIENT`, `WOODPECKER_GITEA_SECRET` — de simples variables d'environnement, et non adossées à Secret Manager) permettent au module de se déployer proprement dès son installation initiale ; un opérateur doit les remplacer par une véritable application OAuth enregistrée sur une instance Gitea/Forgejo effective après le déploiement.
- **Chemin de santé.** Les deux sondes ciblent `GET /healthz`, confirmé en conditions réelles comme renvoyant `204 No Content`, sans authentification.
- **Ports.** `8000` est le véritable port HTTP (confirmé via `docker inspect`) ; `9000` est la connexion gRPC interne de l'agent vers le serveur, jamais exposée via le Service Kubernetes puisque les deux processus partagent un seul pod.
- **Écrivain unique, instance unique.** `max_instance_count` est strictement plafonné à `1` au moment de la planification — le serveur de Woodpecker ne dispose d'aucune coordination multi-instance documentée ou vérifiée pour son propre état stocké en base de données.
- **Les mises à jour recréent le pod.** Une modification de version reconstruit l'image personnalisée (serveur + agent + busybox, re-greffés) et recrée le pod unique.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement de la même manière qu'elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Woodpecker sont répertoriés ; toutes les autres entrées sont héritées du socle [App_GKE](App_GKE.md) avec leur comportement et valeurs par défaut standard. Consultez `modules/Woodpecker_GKE/README.md` pour la référence exhaustive des entrées, groupe par groupe.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court permettant de rendre les noms de ressources uniques par environnement. |
| `support_users` | `[]` | Adresses électroniques disposant d'un accès au projet et recevant les alertes de surveillance. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `woodpecker` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Se résout en interne vers une version `v3.21.0` épinglée — Woodpecker ne publie aucune balise `latest`. |
| `deploy_application` | `true` | Définir `false` pour provisionner l'infrastructure uniquement. |
| `display_name` / `description` | (obsolète, voir §7) | Hérité de la source du clone Immich de ce module — ne vous fiez pas au texte fourni ; les valeurs décrivent la gestion de photos/vidéos, et non Woodpecker CI. |

> **Avant la mise à jour vers la version v3.21.0.** Avec `application_version = "latest"`, un site effectue cette étape lors de sa prochaine mise à jour. Réalisez d'abord une sauvegarde : la nouvelle version modifie les données du site, et la version v3.16.0 pourrait ne plus être en mesure de les lire par la suite. Pour revenir en arrière, installez un nouveau site avec `application_version = "v3.16.0"` et restaurez cette sauvegarde en son sein. Cette procédure de retour arrière n'a pas été testée.

### Groupe 4 — Exécution et mise à l'échelle (Runtime & Scaling) {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `cpu_limit` | `2000m` | Limite de CPU pour le conteneur co-localisant serveur et agent. |
| `memory_limit` | `4Gi` | Limite de mémoire pour le conteneur co-localisant serveur et agent. |
| `container_port` | `8000` | Confirmé via `docker inspect` de l'image réelle étiquetée `v3`. |
| `min_instance_count` | `1` | |
| `max_instance_count` | `1` | **Strictement plafonné par une validation au moment de la planification** — voir §3. |
| `enable_cloudsql_volume` | `true` | Sidecar socket Unix pour Cloud SQL Auth Proxy. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image construite dans Artifact Registry. |
| `forge_url` | `http://forgejo.example.internal` | Espace réservé (placeholder). Pointer vers une véritable instance Gitea/Forgejo après le déploiement — voir §6. |
| `forge_client_id` / `forge_client_secret` | `placeholder-client-id` / `placeholder-client-secret` | Identifiants d'application OAuth fictifs. |
| `admin_username` | `admin` | Nom(s) d'utilisateur de forge se voyant accorder les droits d'administrateur Woodpecker lors de la première connexion. |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres en texte brut supplémentaires, fusionnés par-dessus les valeurs par défaut de forge/backend du module. |
| `secret_environment_variables` | `{}` | Références Secret Manager supplémentaires injectées en tant que variables d'environnement. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Le déploiement de référence a utilisé `ClusterIP` en raison d'un quota épuisé — voir §6. |
| `workload_type` | `null` | Se résout toujours par `Deployment` pour ce module (aucun cas d'usage `stateful_pvc_enabled`). |
| `termination_grace_period_seconds` | `60` | Secondes s'écoulant entre SIGTERM et SIGKILL. |

### Groupe 7 — StatefulSet {#group-7--statefulset}

Non utilisé par ce module — l'état de Woodpecker réside entièrement dans Cloud SQL, et il n'y a pas d'état de système de fichiers par pod à persister via un PVC.

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` / `liveness_probe` | HTTP `/healthz` | Confirmé en conditions réelles : `204 No Content`, sans authentification. |
| `uptime_check_config` | désactivé | Si activé, cible `/healthz`. |

### Groupe 11 — Jobs et tâches planifiées {#group-11--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | La valeur vide par défaut se résout vers l'unique job `db-init` de `Woodpecker_Common` — Woodpecker migrant son propre schéma au démarrage, aucun job de migration séparé n'existe. |
| `cron_jobs` | `[]` | CronJobs Kubernetes. |

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | Désactivé par défaut. Woodpecker CI ne possède aucune bibliothèque de médias et aucune utilité fonctionnelle pour NFS. |

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Crée le compartiment `data` par défaut — inutilisé par Woodpecker. |

### Groupe 16 — Base de données {#group-16--database}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `db_name` | `woodpecker_db` Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. | |
| `db_user` | `woodpecker_user` Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. | |
| `database_type` | fixe `POSTGRES_15` par `Woodpecker_Common` | Miroir inerte sur la propre variable `database_type` de ce module. |

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionner une passerelle (Gateway) pour un nom d'hôte personnalisé. |
| `reserve_static_ip` | `true` | Le déploiement de référence a utilisé `false` en raison d'un quota épuisé — voir §6. |

### Groupe 20 — Identity-Aware Proxy (IAP) {#group-20--identity-aware-proxy-iap}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Requiert un domaine personnalisé et les deux identifiants OAuth, validés au moment de la planification. |

> Une personne autorisée à accéder à une application via IAP réussit également l'authentification Google des autres applications protégées par IAP dans le même projet :
> n'en prévoyez qu'une par projet, ou les mêmes utilisateurs pour toutes. Pour en savoir plus, consultez [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Groupe 21 — Redis et Cloud Armor {#group-21--redis--cloud-armor}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | **Non confirmé comme étant requis sur le plan fonctionnel** — le point d'entrée de `Woodpecker_Common` ne lit jamais `REDIS_HOST`/`REDIS_PORT`. Voir §7. |

### Groupes 8, 9, 12, 17, 18 et 22 {#groups-8-9-12-17-18-22}

Comportement standard de `App_GKE` — Quotas de ressources, Politiques de fiabilité, CI/CD et Binary Authorization, Sauvegarde et maintenance, SQL personnalisé (non applicable), VPC Service Controls. Consultez [App_GKE](App_GKE.md).

---

## 5. Sorties (Outputs) {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du Service Kubernetes. |
| `namespace` | Espace de noms dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` / `service_external_ip` | ClusterIP / IP externe LoadBalancer (lorsqu'elle est réservée). |
| `web_url` | Lit `additional_service_urls["web"]` — **résout `null`** sur un déploiement standard, dans la mesure où aucun service supplémentaire `"web"` n'est câblé par défaut. |
| `database_instance_name` / `database_name` / `database_user` / `database_password_secret` / `database_host` / `database_port` | Identité et détails de connexion de Cloud SQL. |
| `storage_buckets` | Compartiments Cloud Storage créés (le compartiment par défaut `data` — inutilisé). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `initialization_jobs` | Noms des jobs d'initialisation créés (le `db-init` par défaut). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journaux d'audit et état CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment de la planification.** Ce module transmet sa configuration via le moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs et les combinaisons au moment de la planification. Le composant `Woodpecker_GKE` rejette en outre `validation.tf`, `max_instance_count > 1` et `enable_iap = true` si les deux identifiants OAuth ne sont pas fournis.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| Configuration de la forge (`forge_url`/`forge_client_id`/`forge_client_secret`) | Remplacer les trois par une véritable application OAuth enregistrée sur une véritable instance Gitea/Forgejo après le déploiement | **Élevé** | Le serveur démarre et se déclare en bonne santé avec les valeurs fictives, mais les pipelines ne se déclenchent jamais et la connexion via la forge ne fonctionne pas — un déploiement ayant l'air fonctionnel mais en réalité inutilisable pour la CI. |
| `service_type` / `reserve_static_ip` | `LoadBalancer` / `true` dès que le quota d'adresses IP externes le permet | **Élevé** | Le déploiement de référence a utilisé `ClusterIP` / `false` uniquement parce que le quota `IN_USE_ADDRESSES` du projet de test était épuisé. Les webhooks de forge (événements push/PR) doivent pouvoir atteindre ce serveur depuis Internet — un déploiement en `ClusterIP` ne peut pas les recevoir et les pipelines ne se déclencheront pas automatiquement. |
| `max_instance_count` | `1` (appliqué au moment de la planification) | **Critique** | Chaque pod exécute un serveur et un agent co-localisés ; plus d'un réplica exécuterait plusieurs serveurs sur la même base de données sans coordination vérifiée. |
| Sondes de santé | Laisser en HTTP `/healthz` (valeur par défaut du module) | **Moyen** | `/healthz` est confirmé comme étant non authentifié et renvoie `204` ; pointer une sonde vers un point de terminaison authentifié bloquerait le déploiement progressif (rollout). |
| `enable_nfs` | Conserver `false` | **Faible** | Correct par défaut. Le configurer à `true` provisionne un montage NFS inutilisé dans le pod sans effet fonctionnel, et cela n'est pas gratuit. |
| `enable_redis` | Laisser par défaut ; non confirmé comme requis | **Faible** | La description affirme que Redis est « REQUIRED » (requis), mais le point d'entrée de `Woodpecker_Common` ne lit jamais `REDIS_HOST`/`REDIS_PORT` — il semble s'agir d'un reste inerte provenant de la source du clone du module, et non d'un comportement vérifié de Woodpecker CI. |

---

Pour en savoir plus sur le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC et mise en miroir d'images —, consultez **[App_GKE](App_GKE.md)**. La configuration de l'application spécifique à Woodpecker est décrite dans **[Woodpecker_Common](Woodpecker_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Woodpecker CI sur GKE Autopilot](../labs/Woodpecker_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase.
- [Woodpecker Common — Configuration d'application partagée](Woodpecker_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Gitea sur Google Cloud Run](Gitea_CloudRun.md), [Hoppscotch sur Google Cloud Run](Hoppscotch_CloudRun.md), [GlitchTip sur Google Cloud Run](GlitchTip_CloudRun.md) dans la solution **Source Control & CI/CD**.
