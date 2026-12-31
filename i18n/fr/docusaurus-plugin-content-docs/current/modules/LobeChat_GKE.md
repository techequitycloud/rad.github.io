---
title: "LobeChat sur GKE Autopilot"
description: "Référence de configuration pour déployer LobeChat sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/LobeChat_GKE.md @ 2ea88681 sha256:932bda488d02 -->

# LobeChat sur GKE Autopilot {#lobechat-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/LobeChat_GKE.png" alt="LobeChat on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

LobeChat est une interface de chat LLM moderne et open source (développée avec Next.js) qui permet aux utilisateurs de dialoguer avec de nombreux fournisseurs de modèles — OpenAI, Anthropic, Google et d'autres — via une interface unique et soignée, les utilisateurs fournissant leurs propres clés API côté client. Ce module déploie LobeChat sur **GKE Autopilot** par-dessus le socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par LobeChat ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls et le cycle de vie du déploiement —, reportez-vous au [guide du module socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte LobeChat sur RAD et comment cela se compare {#what-lobechat-costs-on-rad-and-how-that-compares}

**LobeChat sur le module GKE Autopilot de RAD coûte environ 26 $ par mois dans votre propre projet.** RAD facture 40 crédits une seule fois par déploiement dans votre propre projet (36 crédits, soit 10 % de moins, dans un projet géré par RAD). Les builds sont inclus dans le prix. Si vous n'en avez besoin que de temps en temps, un projet géré par RAD peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires, ce qui ramène ce montant mensuel à quelques dollars — consultez la section **Le suspendre gratuitement**, ci-dessous.


### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 40 crédits (4,00 $ au prix de la recharge) | 36 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civils UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients constituent l'exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **26 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Comptabilisé à l'heure en crédits ; RAD publie **63 crédits par jour**, soit environ 1 890 par mois (environ 189 $ au prix de la recharge ; estimé à partir des prix publics de Google et incluant les frais de cluster) |
| Qui possède quoi | Vous êtes propriétaire du projet et de sa facturation ; RAD le déploie et le met à jour | RAD est propriétaire du projet, avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console et un solde minimum acheté est maintenu en réserve |

**Pourquoi les deux colonnes diffèrent.** Le montant pour un projet géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ par mois) et le socle partagé du projet. Dans votre propre projet, le niveau gratuit (free tier) de Google couvre les frais de gestion d'un cluster par compte de facturation, hypothèse retenue pour le calcul dans votre propre projet. Ce montant est estimé à partir des prix publics de Google, car l'historique GKE géré par RAD est encore insuffisant pour le mesurer précisément ; il n'est donc pas affiché lors de la confirmation du déploiement. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit leur montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans le cadre d'une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins dans le cadre d'un abonnement mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 0,5 vCPU / 1 Gio | 20 $ |
| Cloud NAT et réseau | 5 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre seul cluster, sinon ~73 $ |
| **Total** | **environ 26 $** |

### Comment cela se compare {#how-it-compares}

- LobeChat est une **interface** de chat, et non un service hébergé disposant de sa propre formule — il est sans état par défaut (pas de base de données, de Redis ou de stockage persistant), et les utilisateurs fournissent leurs propres clés API de fournisseur. Il n'existe pas d'équivalent SaaS comparable doté d'un prix courant vérifiable : le coût qui compte ici est l'utilisation du modèle lui-même, qui est facturée par le fournisseur dont chaque utilisateur fournit la clé, et non par RAD ou par LobeChat.
- Comparaison avec l'auto-hébergement (self-managed) : avec 0,5 vCPU / 1 Gio, l'empreinte de LobeChat est inférieure à celle de n'importe quelle classe de VPS de référence habituelle (un Hetzner CPX22 ou un droplet DigitalOcean de 4 Go, tous deux à ~24 $/mois, étant dimensionnés pour une charge de travail plus lourde). Une instance moins chère et plus petite suffirait donc — les 26 $ par mois de RAD incluent la facturation par pod de GKE Autopilot, la mise en réseau gérée et le stockage plutôt qu'une simple machine virtuelle que vous devez patcher vous-même.
- La véritable décision consiste généralement à choisir entre « auto-héberger l'interface ou utiliser le produit de chat hébergé d'un fournisseur (par exemple, les applications web ChatGPT ou Gemini) » plutôt qu'entre « auto-héberger ou payer pour un LobeChat hébergé » — personne ne vend de LobeChat hébergé en tant que produit payant aujourd'hui.


### Le suspendre gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si LobeChat s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une seconde option qui va bien au-delà de la mise à l'échelle à zéro (scaling to zero) : **supprimer le tout et le restaurer dans les 30 jours pour un coût quasi nul.** Cette solution convient beaucoup mieux à un LobeChat dont vous n'avez besoin que ponctuellement — pour une évaluation, un environnement de démonstration, une charge de travail saisonnière ou intermittente — que de le faire tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, sera utilisable après sa restauration ; il ne faut donc pas compter sur la restauration comme méthode infaillible pour récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas immédiatement le projet : elle le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est engendré pendant cette période d'attente. Contrairement à la suppression d'un module unique, cela ne détruit pas un à un la base de données, les éventuelles machines virtuelles ou les ressources de calcul : le projet entier, ainsi que tout ce qu'il contient, s'arrête simplement.
- **La restauration est une vérification, pas un rebuild.** Dans un délai de 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu en l'ordre. Comme rien n'a été détruit individuellement, cette mise à jour (Update) retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification et non d'un rebuild, et un Update ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Un mois d'utilisation occasionnelle peut donc coûter quelques dollars, et non les 189 $ par mois nécessaires pour le maintenir en marche.** Déployez LobeChat, utilisez-le pendant un certain temps, puis supprimez le projet. Restaurez-le la prochaine fois que vous en aurez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois et pour le temps où il a réellement été actif.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation) et vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement. La restauration est admise de la même manière que la création d'un nouveau projet : votre solde de crédits achetés doit toujours respecter le seuil minimal du palier (100 crédits pour le palier bac à sable (sandbox) auquel correspondent la plupart des évaluations). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Une lacune notable : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes et autres fichiers générés sont écrits dans un bucket situé à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage (soft delete), telle que configurée par le module) ; ne comptez donc pas dessus une fois que vous avez supprimé le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé LobeChat et souhaitez conserver ce travail, extrayez une sauvegarde (vers Google Drive ou un bucket situé en dehors du projet) avant de procéder à la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.


### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

L'option ci-dessus s'applique uniquement à un projet géré par RAD ; **dans votre propre projet, ou une fois le délai de 30 jours écoulé, la méthode pour cesser de payer consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) — 40 crédits (4,00 $) au total. La suppression ne permet de faire des économies que si LobeChat devait par ailleurs rester inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son propre coût de fonctionnement — soit environ **6 jours ou plus**, à la fois dans votre propre projet (environ 0,86 $ par jour) et dans un projet géré par RAD (63 crédits par jour).
- **La majeure partie du coût de fonctionnement est généralement partagée.** Pour LobeChat, il s'agit de la base de données. Ceux-ci ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise ; par conséquent, supprimer cette application alors qu'une autre partage le projet ne permet d'économiser que la part de calcul propre à cette application.
- **Conservez vos données au préalable.** Les sauvegardes nocturnes sont envoyées dans un bucket situé à l'intérieur du déploiement et sont supprimées avec lui ; veillez donc à extraire la dernière sauvegarde avant la suppression si vous souhaitez la conserver.


### Sessions de lab et environnements gérés (Managed Environments) {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur lance une session pour une classe. Chaque participant dispose de l'application dans son propre projet Google Cloud pendant une durée allant de 15 minutes à 24 heures, dans la limite d'un quota fixé par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance l'ensemble des places, soit chaque participant paie pour sa propre utilisation. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés (Managed Environments), pour les cabinets de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il alimente, et règle directement avec le client. Si le portefeuille s'épuise, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de facture inattendue. À la fin, le partenaire transmet le projet et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou paiement mobile.


**Sources (8 octobre 2026) :** Prix publics de Google Cloud provenant de l'API Cloud Billing Catalog ; frais RAD et estimation des crédits journaliers provenant de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de suspension/restauration et les précisions concernant les objets Cloud Storage sans suppression logique (soft delete). Les prix sont susceptibles de changer ; vérifiez chaque source avant de vous fier à un montant.


## 1. Vue d'ensemble {#1-overview}

LobeChat s'exécute sous la forme d'une unique charge de travail web Next.js sans état sur Autopilot. Son mode par défaut **stocké côté client** (client-stored) conservant tout l'état dans le navigateur, le déploiement associe un ensemble délibérément minimal de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Pods Next.js, 500m vCPU / 1 Gio par défaut, redimensionnés automatiquement horizontalement |
| Base de données | *(aucune)* | `database_type = "NONE"` — aucune instance Cloud SQL n'est provisionnée ; l'état réside dans le navigateur |
| Stockage objet | *(aucun)* | Sans état — aucun bucket GCS, montage NFS ou PVC déclaré par défaut |
| Cache | Redis (optionnel, désactivé) | Uniquement pour la limitation du taux (rate limiting) / la détection de bots sur les déploiements publics |
| Secrets | Secret Manager (aucun par défaut) | LobeChat ne génère aucun secret ; injectez vous-même les clés de fournisseur si vous le souhaitez |
| Ingress | Cloud Load Balancing | LoadBalancer externe, domaine personnalisé optionnel + certificat géré |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Pas de base de données, pas de secrets, pas de stockage.** LobeChat est sans état en mode stocké côté client — les utilisateurs ajoutent leurs propres clés API de modèle dans le navigateur. Il n'y a rien à sauvegarder et rien à migrer. (Un mode serveur Postgres optionnel existe en amont, mais n'est pas câblé par ce module.)
- **Le port 3210 est fixe.** L'image personnalisée épingle `PORT=3210` et `container_port =
  3210` ; ne le modifiez pas sans reconstruire l'image.
- **La configuration par défaut est de `500m` CPU / `1Gi` mémoire** (`container_resources`). Le processus SSR Next.js de LobeChat (ainsi que ses dépendances de rendu `pdfjs-dist`/`@napi-rs/canvas`) subit des erreurs OOM (Out Of Memory) et `CrashLoopBackOff` à 512 Mio (`JavaScript heap out of memory`) — 1 Gio est le minimum requis pour un démarrage stable ; augmentez davantage `container_resources.memory_limit` en cas de charge plus lourde.
- **1 réplica minimum** (`min_instance_count = 1`, imposé par le câblage). GKE ne prend pas en charge la mise à l'échelle à zéro (scale-to-zero), de sorte qu'au moins un pod est toujours en cours d'exécution pour maintenir l'interface accessible ; `max_instance_count = 3`.
- **Sans état — Deployment, et non StatefulSet.** Il n'y a pas de volume persistant ; les pods peuvent être remplacés librement et mis à l'échelle horizontalement sans prérequis de file d'attente ou de cache.
- **`service_type = LoadBalancer`, `session_affinity = None`.** En l'absence d'état de session côté serveur, les requêtes ne nécessitent aucun routage sticky (sticky routing).
- **Redis est optionnel et désactivé.** Activez-le uniquement pour ajouter une limitation du taux (rate limiting) / une détection de bots en amont d'un déploiement public.
- **`latest` désigne une version fixe.** Le module transforme `latest` en la version fixe 1.143.3, la dernière de cette image (`lobehub/lobe-chat`). Les créateurs poursuivent leur développement sous un autre nom d'image, que ce module n'utilise pas.

---

## 2. Services Google Cloud et méthodes d'exploration {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms (namespace) et les autres identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail LobeChat {#a-gke-autopilot--the-lobechat-workload}

Les pods LobeChat sont planifiés sur Autopilot, qui facture le processeur et la mémoire réellement demandés par les pods. Le module de mise à l'échelle horizontale des pods (Horizontal Pod Autoscaling) dimensionne le déploiement entre le nombre minimal (1) et maximal de réplicas.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail LobeChat pour afficher les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche l'adresse IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

Consultez le guide [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail (Deployment ou StatefulSet) sont gérés.

### B. Aucune base de données {#b-no-database}

LobeChat ne provisionne **aucune instance Cloud SQL** — `database_type = "NONE"`. En mode stocké côté client, chaque conversation, paramètre et clé de fournisseur réside dans le navigateur de l'utilisateur ; il n'y a donc pas de base de données côté serveur à connecter, sauvegarder ou migrer, et aucun conteneur secondaire (sidecar) Cloud SQL Auth Proxy n'est injecté. L'activation du mode serveur Postgres en amont de LobeChat (pour la synchronisation inter-appareils) est hors champ pour ce module.

### C. Aucun stockage objet ni volume persistant {#c-no-object-storage-or-persistent-volume}

Aucun bucket GCS, montage NFS ou PVC de type bloc n'est déclaré par défaut (`storage_buckets` est vide, `enable_nfs = false`, `stateful_pvc_enabled` non défini/`null`). La charge de travail est sans état ; les pods ne transportent aucune donnée persistante.

- **CLI (pour confirmer qu'aucun n'appartient à l'application) :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  kubectl get pvc -n "$NAMESPACE"          # none expected
  ```

### D. Redis (optionnel — limitation du taux / détection de bots) {#d-redis-optional--rate-limiting--bot-detection}

Redis est **désactivé par défaut** (`enable_redis = false`). Activez-le uniquement pour ajouter une limitation du taux (rate limiting) et une détection de bots en amont d'une instance LobeChat publique. Lorsque `enable_redis = true` et `redis_host` sont vides, l'application se replie sur `127.0.0.1`, à moins que le service Redis co-localisé sur NFS ne soit utilisé — définissez explicitement `redis_host` (ou `enable_nfs = true`).

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  # Confirm the Redis env injected into the running pod:
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep -i redis
  ```

### E. Secret Manager {#e-secret-manager}

LobeChat ne génère **aucun secret** — il n'y a pas de clés cryptographiques à protéger. Secret Manager (via le pilote Secret Store CSI) n'est utilisé que si *vous* choisissez d'injecter une clé de fournisseur côté serveur (par exemple, `OPENAI_API_KEY`) via `secret_environment_variables`, qui fait référence à un secret que vous créez.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~lobechat"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez le guide [App_GKE](App_GKE.md) pour l'intégration et la rotation de Secret Store CSI.

### F. Réseau et ingress {#f-networking--ingress}

Par défaut, la charge de travail est exposée via une adresse IP externe Cloud Load Balancing (`service_type = LoadBalancer`). Un domaine personnalisé doté d'un certificat géré par Google peut être activé, et une adresse IP statique réservée afin que l'adresse survive aux redéploiements.

- **Console :** Network services (Services réseau) → Load balancing ; VPC network (Réseau VPC) → IP addresses (Adresses IP).
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez le guide [App_GKE](App_GKE.md) pour plus de détails sur les domaines personnalisés, Cloud CDN et les adresses IP statiques.

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les flux stdout/stderr des pods sont acheminés vers Cloud Logging ; les métriques GKE sont acheminées vers Cloud Monitoring. Des tests de disponibilité (uptime checks) et des règles d'alerte optionnels sont disponibles.

- **Console :** Logging → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards / Alerting (Tableaux de bord / Alertes).
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application LobeChat {#3-lobechat-application-behaviour}

- **Pas de configuration de base de données au premier déploiement.** Il n'y a pas de job `db-init` ni de schéma — la sortie `initialization_jobs` est vide. Le premier démarrage lance simplement le serveur Next.js.
- **Pas de migrations.** En l'absence de base de données côté serveur dans le mode par défaut, la mise à niveau de `application_version` déploie simplement une nouvelle image ; il n'y a aucun schéma à migrer.
- **Pas de compte administrateur / pas d'identifiants par défaut.** Le mode stocké côté client de LobeChat ne dispose d'aucun magasin d'utilisateurs côté serveur. Le seul point de contrôle d'accès est la phrase de passe partagée optionnelle `ACCESS_CODE` (voir ci-dessous) ; sans elle, l'interface est accessible à quiconque atteint l'adresse IP du LoadBalancer.
- **Les utilisateurs fournissent leurs propres clés de modèle.** Chaque utilisateur colle les clés API du fournisseur dans l'interface, conservées dans le stockage local `localStorage` du navigateur. Pour préconfigurer un fournisseur côté serveur à la place, injectez par exemple `OPENAI_API_KEY` (sous forme de secret) et/ou `OPENAI_PROXY_URL` via `secret_environment_variables` / `environment_variables`.
- **Protéger l'accès avec `ACCESS_CODE`.** Pour tout déploiement exposé de l'extérieur, définissez une phrase de passe partagée afin que l'interface de chat (et toutes les clés que les utilisateurs y collent) ne soient pas exposées :
  ```bash
  # via the module: environment_variables = { ACCESS_CODE = "<passphrase>" }
  # verify it reached the running pod:
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep ACCESS_CODE
  ```
- **Chemin de santé (Health path).** Les sondes de démarrage (startup), de vivacité (liveness) et de disponibilité (readiness) ciblent `/` — le serveur Next.js de LobeChat y renvoie le code HTTP 200 une fois démarré, sans authentification. Prévoyez la fenêtre de démarrage par défaut pour le démarrage à froid (cold start) de `next-server`.
- **Port fixe 3210.** L'image personnalisée épingle `PORT=3210` ; `container_port` doit rester `3210`.
- **`imagePullPolicy = Always` pour l'image mise en miroir.** App_GKE force `Always` pour les images personnalisées ou mises en miroir, de sorte qu'un tag reconstruit soit retéléchargé lors du redéploiement plutôt que de servir une couche mise en cache obsolète.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement de la même manière qu'elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour LobeChat sont répertoriés ; toutes les autres entrées sont héritées du guide [App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `lobechat` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Tag de l'image LobeChat ; `latest` désigne la version fixe 1.143.3. |

### Groupe 4 — Exécution et mise à l'échelle (Runtime & Scaling) {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définir `false` pour provisionner uniquement l'infrastructure. |
| `container_resources` | `500m` CPU / `1Gi` mémoire | Requêtes/limites par pod. Le processus Next.js `next-server` (ainsi que les dépendances de rendu `pdfjs-dist`/canvas) subit des pannes OOM au démarrage en dessous de 1 Gio — augmentez encore la mémoire si vous observez la même défaillance sous charge. |
| `min_instance_count` | `1` | Réplicas minimums (GKE ne prend pas en charge la mise à l'échelle à zéro) ; maintient l'interface accessible. |
| `max_instance_count` | `3` | Peut être augmenté en toute sécurité — aucun état partagé côté serveur ni prérequis de file d'attente. |
| `container_port` | `3210` | Port du serveur Next.js de LobeChat. Ne pas modifier sans reconstruire l'image. |
| `enable_image_mirroring` | `true` | Mettre en miroir `lobehub/lobe-chat` dans Artifact Registry. |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Substitutions optionnelles — notamment `ACCESS_CODE` (protéger l'accès à l'interface) et les valeurs par défaut des fournisseurs/thèmes. |
| `secret_environment_variables` | `{}` | Table de correspondance variable d'env → nom de secret Secret Manager. À utiliser pour toute clé de fournisseur côté serveur (par exemple, `OPENAI_API_KEY`). |

### Groupe 6 — Back-end GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Mode d'exposition du service Kubernetes. |
| `workload_type` | `null` | Résout vers un Deployment sans état — LobeChat ne nécessite pas de PVC par pod. |
| `session_affinity` | `None` | Aucun état de session côté serveur, aucun routage sticky n'est donc requis. |

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Laisser non défini — LobeChat est sans état en mode stocké côté client ; aucune donnée n'a besoin d'être persistée par pod. |

### Groupe 15 — Cache Redis {#group-15--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | À activer uniquement pour la limitation du taux / la détection de bots sur les déploiements publics. |
| `redis_host` | `""` | Point de terminaison (endpoint) Redis. À définir explicitement lorsque `enable_redis = true` (si vide, se replie sur `127.0.0.1`). |
| `redis_port` | `6379` | Port Redis. |

Les groupes Back-end de base de données, Sauvegarde et maintenance, Système de fichiers (NFS) et Cloud Storage existent par souci de convention de nommage mais sont **inerts** — `database_type = "NONE"` et aucun bucket/volume n'étant déclaré, ces entrées ne créent aucune ressource. Toutes les autres entrées suivent le comportement standard du guide [App_GKE](App_GKE.md).

---

## 5. Sorties (Outputs) {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms (namespace) dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Table de correspondance des ClusterIP pour les services spécifiques à chaque étape. |
| `service_external_ip` | Adresse IP externe du LoadBalancer (lorsqu'une adresse IP statique est réservée). |
| `service_url` | URL pour accéder à LobeChat. |
| `storage_buckets` | Buckets Cloud Storage créés (vides par défaut). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et référentiel Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut et canaux de surveillance (monitoring). |
| `initialization_jobs` | Noms des jobs d'installation (vides — LobeChat n'en a aucun). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails de la CI/CD (référentiel, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Statut de la journalisation d'audit (audit logging) et de CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan (plan-time validation).** Ce module transmet sa configuration au moteur du socle [App_GKE](App_GKE.md), qui valide les valeurs *et leurs combinaisons* lors de la phase de plan — un `workload_type = "Deployment"` associé à `stateful_pvc_enabled = true`, IAP sans identités autorisées, unités de quota de mémoire binaires, un `redis_port` hors limites. Une configuration invalide fait échouer le **plan** en affichant une erreur claire et explicite avant qu'aucune ressource ne soit créée.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `ACCESS_CODE` | À définir sur tout déploiement exposé | Élevé | Sans cela, l'interface de chat — ainsi que toutes les clés de fournisseur que les utilisateurs y collent — est ouverte à quiconque atteint l'adresse IP du LoadBalancer. |
| Mémoire `container_resources` | `1Gi` (minimum) | Élevé | En dessous de 1 Gio, Next.js `next-server` subit une panne OOM au démarrage (`JavaScript heap out of memory`) et le pod n'atteint jamais l'état Ready. |
| `container_port` | `3210` | Élevé | L'image épingle `PORT=3210` ; une inéquation entraîne l'échec de la connexion de la sonde et le pod ne parvient pas à démarrer. |
| Clés de fournisseur côté serveur | Injecter via `secret_environment_variables` | Élevé | Placer une clé API en texte clair dans `environment_variables` l'expose dans la spécification du pod et les journaux. |
| `min_instance_count` | `1` | Élevé | GKE exige un minimum ≥ 1 ; le garde-fou de validation rejette `0`. Conserver 1 garantit que l'interface reste accessible. |
| `stateful_pvc_enabled` | laisser non défini (`null`) | Moyen | Activer un PVC ajoute un stockage par pod inutile — LobeChat ne persiste rien côté serveur dans le mode par défaut. |
| `enable_redis` | `false` sauf si public | Moyen | Activer sans un `redis_host` joignable (vide → `127.0.0.1`) laisse la limitation du taux non fonctionnelle. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Des entiers bruts correspondent à des octets et bloquent toute planification de pod dans l'espace de noms. |
| `application_version` | `latest` ou un vrai tag `lobehub/lobe-chat` | Moyen | `latest` désigne la version fixe 1.143.3 ; un tag qui n'existe pas provoque l'échec du build. |

---

Pour connaître le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC et mise en miroir des images —, reportez-vous à **[App_GKE](App_GKE.md)**. La configuration de l'application spécifique à LobeChat partagée avec la variante Cloud Run est décrite dans **[LobeChat_Common](LobeChat_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : LobeChat sur GKE Autopilot](../labs/LobeChat_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase.
- [LobeChat Common — Configuration d'application partagée](LobeChat_Common.md) — la configuration partagée par les deux cibles de déploiement.
