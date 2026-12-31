---
title: "LiteLLM on GKE Autopilot"
description: "Configuration reference for deploying LiteLLM on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/LiteLLM_GKE.md @ cd6b5825 sha256:9d25cd8f5696 -->

# LiteLLM sur GKE Autopilot {#litellm-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/LiteLLM_GKE.png" alt="LiteLLM on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

LiteLLM est un proxy LLM open-source et une passerelle IA qui fournit une API unifiée compatible OpenAI auprès de plus de 100 fournisseurs, notamment OpenAI, Anthropic, Google Gemini, Azure OpenAI, AWS Bedrock et Ollama. Les organisations l'utilisent pour centraliser le suivi des dépenses en IA, gérer des clés API virtuelles, appliquer des limites de taux (rate limits) et obtenir une visibilité complète sur l'utilisation des modèles. Ce module déploie LiteLLM sur **GKE Autopilot** au-dessus du socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par LiteLLM et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, trafic entrant (ingress), mise à l'échelle automatique, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte LiteLLM sur RAD, et comment cela se compare {#what-litellm-costs-on-rad-and-how-that-compares}

**LiteLLM sur le module GKE Autopilot de RAD coûte environ 129 $US par mois dans votre propre projet, sans facturation par requête.** RAD facture 110 crédits une seule fois par déploiement dans votre propre projet (99 crédits, soit 10 % de moins, dans un projet géré par RAD). Les builds sont inclus dans le prix. La même application se déploie également sur Cloud Run pour environ 77 $US par mois — consultez le [guide Cloud Run](LiteLLM_CloudRun.md) pour l'option la moins coûteuse. Si vous n'en avez besoin qu'occasionnellement, un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, ce qui réduit la facture mensuelle à quelques dollars — voir **Faites une pause gratuitement** ci-dessous.


### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 110 crédits (11,00 $ US au prix de la recharge) | 99 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **129 $US par mois** pour la configuration par défaut (tableau ci-dessous) | Facturé à l'heure en crédits ; RAD publie **137 crédits par jour**, soit environ 4 110 par mois (environ 411 $US au prix de la recharge ; estimé d'après les prix publics de Google et incluant les frais de cluster) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

**Pourquoi les deux colonnes diffèrent.** Le chiffre géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ US par mois) et la fondation partagée du projet. Dans votre propre projet, le niveau gratuit de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que le chiffre du projet propre suppose. Il est estimé à partir des prix catalogue de Google, car il n'y a pas encore suffisamment d'historique GKE géré par RAD pour le mesurer, de sorte que la confirmation de déploiement ne le cite pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ US pour une recharge ponctuelle, et moins pour un plan mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 2 vCPU / 2 Go | 72 $US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre seul cluster, sinon ~73 $ |
| **Total** | **environ 129 $US** |

### Comment cela se compare {#how-it-compares}

- **Portkey**, une passerelle LLM hébergée offrant un ensemble de fonctionnalités
  similaires d'API unifiée/suivi des coûts, coûte **49 US$ par mois sur son plan
  Production**, couvrant 100 000 requêtes enregistrées par mois, avec une
  utilisation au-delà facturée par tranches de 9 US$ par 100 000 requêtes.
- Le module LiteLLM de RAD coûte environ 129 $US par mois dans votre propre projet — davantage que Portkey à faible volume, mais il n'y a pas de facturation par requête, et chaque prompt, réponse et clé d'API de fournisseur reste au sein d'une infrastructure que vous contrôlez plutôt de transiter par la passerelle d'un tiers.
- Comparaison avec l'auto-hébergement : son pod GKE de 2 vCPU / 2 Go se rapproche d'une instance GCP Compute Engine e2-standard-2 (2 vCPU / 8 Go, ~49 $US/mois) — mais vous devez alors gérer vous-même PostgreSQL, les correctifs de sécurité et la disponibilité de la passerelle ; Cloud SQL géré par RAD, Secret Manager et la surveillance s'en chargent.


### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si LiteLLM s'exécute dans **un projet géré par RAD pour vous**, vous avez une deuxième option
qui va bien au-delà de la mise à l'échelle à zéro : **supprimez l'ensemble du projet et
restaurez-le dans les 30 jours pour presque rien.** Cela convient bien mieux à LiteLLM dont
vous n'avez besoin qu'occasionnellement — pour l'évaluer, un environnement de démonstration,
une charge de travail saisonnière ou intermittente — que de le faire fonctionner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment ça marche.** La suppression d'un projet géré par RAD délie d'abord sa facturation, puis demande à Google
  de supprimer le projet. Google ne supprime pas le projet immédiatement : il le conserve,
  récupérable, pendant 30 jours. Comme la facturation est déjà déliée, rien n'est facturé pendant qu'il
  attend. Contrairement à la suppression d'un module, cela ne détruit pas la base de données, aucune VM ou la
  ressource de calcul une par une — l'ensemble du projet, et tout ce qu'il contient, s'arrête simplement.
- **La restauration est une vérification, pas une reconstruction.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google de récupérer le projet et de rattacher son compte de facturation, puis vous demande d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Comme rien n'a été détruit individuellement, cette mise à jour trouve les mêmes ressources déjà présentes — c'est une vérification, pas une reconstruction, et une mise à jour ne facture jamais les frais de module à nouveau. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), donc une restauration ne coûte normalement aucun crédit.
- **Un mois d'utilisation occasionnelle peut donc coûter quelques dollars, et non pas 411 $US par mois pour le laisser tourner en continu.**
  Déployez LiteLLM, utilisez-le pendant un certain temps, puis supprimez le projet. Restaurez-le la prochaine fois que vous en aurez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez les frais de module qu'une seule fois, ainsi que le temps pendant lequel il a réellement été actif.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (pas un projet dont RAD gère uniquement la facturation), et vous le restaurez vous-même dans les 30 jours — après cela, Google le supprime définitivement. La restauration est admise comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours dépasser le seuil du palier (100 crédits pour le palier sandbox que la plupart des utilisations d'évaluation conviennent). Google indique que la plupart des services sont de nouveau pleinement fonctionnels dans les 36 heures suivant une restauration.
- **Une véritable lacune : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes et autres fichiers générés sont écrits dans un bucket à l'intérieur du projet, et ce bucket conserve les objets supprimés pendant seulement 7 jours (suppression douce de Cloud Storage, telle que configurée par le module) ; ne comptez donc pas dessus une fois que vous supprimez le projet, même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé LiteLLM et souhaitez conserver ce travail, extrayez une sauvegarde (vers Google Drive ou un bucket hors du projet) avant de supprimer. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.


### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

L'option ci-dessus s'applique uniquement à un projet géré par RAD ; **dans votre propre projet, ou une fois le délai de 30 jours écoulé, la méthode pour cesser de payer consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) — 110 crédits (11,00 $US) au total. La suppression ne fait faire des économies qu'à partir du moment où LiteLLM serait resté inactif assez longtemps pour amortir le coût de ce redéploiement par rapport à son propre coût de fonctionnement — environ **3 jours ou plus**, que ce soit dans votre propre projet (environ 4,31 $US par jour) ou dans un projet géré par RAD (137 crédits par jour).
- **La majeure partie du coût d'exécution est généralement partagée.** Pour LiteLLM,
  il s'agit de la base de données. Ils ne s'arrêtent que si rien d'autre dans le projet
  ne les utilise, donc la suppression de cette application pendant que quelque chose
  d'autre partage le projet n'économise que la partie calcul de cette application.
- **Conservez d'abord vos données.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde avant de la supprimer si vous voulez la conserver.


### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour
  une classe. Chaque participant obtient l'application dans son propre projet
  Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation
  définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit
  chaque participant paie la sienne. Tout est supprimé à la fin de la session
  et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.


**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing Catalog ; frais RAD et estimation des crédits quotidiens de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restauration et ce qu'il dit sur les objets Cloud Storage sans suppression logicielle ; [Portkey](https://portkey.ai/pricing). Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.


## 1. Vue d'ensemble {#1-overview}

LiteLLM s'exécute en tant que charge de travail proxy basée sur Python. Le déploiement connecte un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pods proxy Python, 2 vCPU / 2 Go par défaut, mise à l'échelle horizontale automatique |
| Base de données | Cloud SQL pour PostgreSQL 15 | Obligatoire — l'ORM Prisma de LiteLLM utilise PostgreSQL pour les clés virtuelles et le suivi des dépenses |
| Stockage d'objets | Cloud Storage | Facultatif — aucun bucket créé par défaut |
| Cache | Redis | Facultatif — réduit la latence et le coût pour les requêtes LLM identiques répétées |
| Secrets | Secret Manager | Clé principale et clé de salage auto-générées ; clés API du fournisseur LLM injectées à l'exécution |
| Ingress | Cloud Load Balancing | LoadBalancer externe, domaine personnalisé facultatif + certificat géré |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** L'ORM Prisma de LiteLLM nécessite PostgreSQL
  pour la gestion des clés virtuelles et le suivi des dépenses ; changer le moteur
  empêche le démarrage.
- **Une image de conteneur personnalisée est construite par Cloud Build.** L'image
  intègre un `entrypoint.sh` qui assemble `DATABASE_URL` à partir des
  variables d'environnement `DB_*` injectées par la fondation à l'exécution.
- **`LITELLM_MASTER_KEY` et `LITELLM_SALT_KEY` sont auto-générées** et stockées
  dans Secret Manager. La clé de salage ne doit jamais être renouvelée après
  l'émission de clés virtuelles — toutes les clés virtuelles existantes deviendraient
  définitivement invalides.
- **`STORE_MODEL_IN_DB = "true"` est défini automatiquement**, permettant la gestion des
  modèles à l'exécution et l'interface utilisateur d'administration sans redémarrage
  des conteneurs.
- **Redis est désactivé par défaut.** Activez-le pour les déploiements à réplicas multiples afin de partager les compteurs de limitation de débit (rate limit) et les caches de réponses entre les pods.
- **La sonde de démarrage cible `/health/readiness`**, ce qui valide la
  connectivité à la base de données et confirme que les migrations Prisma sont terminées avant que le trafic ne
  soit acheminé vers le pod.

---


**Ses propres bases de données Redis.** Sur le Redis partagé du tenant, ce site utilise son propre bloc de dix bases de données ; la plateforme attribue la première en tant que `RAD_REDIS_DATABASE`. Jusqu'au 2026-12-26, il utilisait la base de données 0, que tous les autres sites de cette application au sein du tenant utilisaient également, de sorte qu'un site pouvait lire le cache d'un autre et récupérer ses jobs en attente. Lors de la première mise à jour suivant cette date, le site bascule vers ses propres bases de données, et le contenu de l'ancienne est abandonné, une seule fois : les utilisateurs peuvent avoir à se reconnecter, et un job qui était en attente à ce moment-là ne s'exécute pas. Si `redis_host` est défini (un serveur Redis qui vous est propre), rien ne change.

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail LiteLLM {#a-gke-autopilot--the-litellm-workload}

Les pods LiteLLM sont planifiés sur Autopilot, qui facture le processeur et la mémoire que les pods
demandent réellement. L'autoscaling horizontal (Horizontal Pod Autoscaling) dimensionne le déploiement entre le
nombre minimal et maximal de réplicas.

- **Console :** Kubernetes Engine → Workloads → sélectionnez la charge de travail LiteLLM pour
  voir les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche
  l'adresse IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

Voir [App_GKE](App_GKE.md) pour la gestion d'Autopilot, de la mise à l'échelle et du type de charge de travail
(Deployment vs StatefulSet).

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

LiteLLM stocke toutes les clés virtuelles, les journaux d'utilisation, les enregistrements de coûts et les règles de routage des modèles dans une instance gérée Cloud SQL pour PostgreSQL 15. Les pods y accèdent de manière privée via le conteneur d'accompagnement (sidecar) **Cloud SQL Auth Proxy** sur un socket Unix, de sorte qu'aucune adresse IP publique n'est exposée. Lors du premier déploiement, un job d'initialisation crée la base de données de l'application et l'utilisateur.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les
  sauvegardes, les indicateurs et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, le nom de la base de données, l'utilisateur et le secret Secret Manager contenant
le mot de passe sont tous affichés dans la section [Sorties](#5-outputs). Pour le modèle
de connexion, les sauvegardes automatisées et la rotation des mots de passe, consultez
[App_GKE](App_GKE.md).

### C. Cloud Storage {#c-cloud-storage}

Aucun bucket de stockage n'est créé par défaut. Des buckets peuvent être déclarés via la
variable `storage_buckets` et montés via GCS Fuse lorsque `gcs_volumes` est défini —
par exemple, pour livrer un `config.yaml` au conteneur sans reconstruire
l'image.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<bucket-name>/
  ```

Voir [App_GKE](App_GKE.md) pour GCS Fuse et les options CMEK.

### D. Cache Redis {#d-redis-cache}

Redis prend en charge la mise en cache optionnelle des réponses de LiteLLM et les compteurs partagés de limitation de débit.
Lorsque `enable_redis = true` est défini, les variables d'environnement `REDIS_HOST`, `REDIS_PORT` et (en option)
`REDIS_PASSWORD` sont injectées automatiquement dans les pods.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  ```

### E. Secret Manager {#e-secret-manager}

`LITELLM_MASTER_KEY` (la clé d'API administrateur principale, préfixée par `sk-`) et
`LITELLM_SALT_KEY` (utilisée pour hacher les clés virtuelles) sont générées automatiquement et
stockées dans Secret Manager. Les clés d'API des fournisseurs LLM (par ex. `OPENAI_API_KEY`) sont
injectées en référençant des secrets préexistants via `secret_environment_variables`.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  # Retrieve the master key:
  gcloud secrets versions access latest --secret=<master-key-secret> --project "$PROJECT"
  ```

Le nom du secret du mot de passe de la base de données se trouve dans les [Sorties](#5-outputs). Voir
[App_GKE](App_GKE.md) pour l'intégration et la rotation de Secret Store CSI.

### F. Réseau et ingress {#f-networking--ingress}

Par défaut, la charge de travail est exposée via une IP externe de Cloud Load Balancing.
Un domaine personnalisé avec un certificat géré par Google peut être activé, et une IP statique
peut être réservée afin que l'adresse survive aux redéploiements.

- **Console :** Services réseau → Équilibrage de charge ; Réseau VPC → Adresses IP.
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et
les détails de l'IP statique.

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les flux stdout/stderr des pods vers Cloud Logging ; les métriques GKE et Cloud
SQL vers Cloud Monitoring. Des tests de disponibilité et des politiques
d'alerte facultatifs sont disponibles.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application LiteLLM {#3-litellm-application-behaviour}

- **Configuration de la base de données lors du premier déploiement.** Un job d'initialisation crée la
  base de données LiteLLM et l'utilisateur, et accorde les privilèges avant le démarrage de l'application. Il
  se connecte à Cloud SQL via l'Auth Proxy et est idempotent.
- **Migrations Prisma au démarrage.** LiteLLM exécute ses migrations d'ORM Prisma à
  chaque démarrage de pod, de sorte que la mise à niveau de la version de l'application applique automatiquement les modifications de schéma. La sonde de vivacité (liveness) attend que `/health/readiness` renvoie 200,
  confirmant que les migrations sont terminées avant d'acheminer le trafic vers le pod.
- **UI d'administration.** L'interface d'administration de LiteLLM est disponible à l'adresse `/ui` sur l'URL du service.
  Authentifiez-vous avec la `LITELLM_MASTER_KEY` (récupérez-la depuis Secret Manager).
  Depuis l'interface utilisateur, vous pouvez ajouter des modèles, créer des clés virtuelles, définir des budgets et consulter des
  tableaux de bord d'utilisation — le tout sans redémarrer le conteneur.
- **Ajout de clés de fournisseur LLM.** Les clés API de fournisseur ne sont pas
  gérées par ce module. Fournissez-les au moment du déploiement via
  `secret_environment_variables` (mappant chaque variable d'environnement à un secret
  Secret Manager préexistant), ou ajoutez-les après le déploiement via
  l'interface utilisateur d'administration ou le point de terminaison API
  `/model/new` en utilisant la clé principale.
- **Gestion des clés virtuelles.** Utilisez l'API `/key/generate` avec la
  clé principale pour émettre des clés virtuelles par équipe ou par utilisateur
  avec des limites de débit et des budgets de dépenses. Ces clés sont stockées
  dans PostgreSQL et salées avec `LITELLM_SALT_KEY`.

  ```bash
  # Retrieve the master key then create a virtual key:
  MASTER_KEY=$(gcloud secrets versions access latest --secret=<master-key-secret> --project "$PROJECT")
  curl -X POST "https://<service-url>/key/generate" \
    -H "Authorization: Bearer $MASTER_KEY" \
    -H "Content-Type: application/json" \
    -d '{"key_alias": "team-a", "max_budget": 10.0}'
  ```
- **Points de terminaison de santé.** `/health/readiness` valide la connectivité de
  la base de données et l'achèvement de la migration Prisma ; `/health/liveliness`
  confirme que le processus proxy est en cours d'exécution. Ceux-ci sont
  utilisés respectivement comme sondes de démarrage et de vivacité.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls
les paramètres spécifiques ou notables pour LiteLLM sont répertoriés ; tous les autres paramètres sont hérités
de [App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | E-mails ayant accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources pour le suivi des coûts/propriétés. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `litellm` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | `LiteLLM AI Gateway` | Nom convivial affiché dans la console. |
| `description` | _(défini)_ | Annotation de description de la charge de travail. |
| `application_version` | `main-stable` | Tag de version de l'image LiteLLM ; épingler à une version spécifique pour la stabilité en production. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `2000m` | CPU par pod ; 2 vCPU recommandés. |
| `memory_limit` | `2Gi` | Mémoire par pod ; augmentez-la à `4Gi` pour les déploiements à haut débit. |
| `min_instance_count` | `1` | Réplicas minimaux. Conservez ≥ 1 pour éviter les démarrages à froid (cold starts) sur la passerelle API. |
| `max_instance_count` | `3` | Réplicas maximum (plafond de l'autoscaler). |
| `container_port` | `4000` | Port natif de LiteLLM. |
| `timeout_seconds` | `600` | Délai d'expiration de la requête ; à augmenter pour les appels d'inférence LLM de longue durée. |
| `enable_cloudsql_volume` | `true` | Sidecar Cloud SQL Auth Proxy pour les connexions de socket Unix. |
| `enable_vertical_pod_autoscaling` | `false` | Permet à Autopilot d'ajuster automatiquement les requêtes de ressources (désactive HPA). |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{ LITELLM_LOG="INFO", NUM_WORKERS="1" }` | Paramètres non secrets supplémentaires. Les variables LiteLLM principales sont définies automatiquement. |
| `secret_environment_variables` | `{}` | Mappage de la variable d'environnement → nom du secret Secret Manager. Utiliser pour injecter les clés API du fournisseur LLM. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Comment le service est exposé. |
| `session_affinity` | `ClientIP` | Routage avec affinité de session (sticky routing) ; utile lorsqu'un client réutilise une connexion ouverte vers le même pod. |
| `workload_type` | `null` | Se résout automatiquement en StatefulSet lorsque le stockage par pod est activé. |
| `network_tags` | `["nfsserver"]` | Tags de nœud/pod pour les règles de pare-feu. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les tags de ses machines. |

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Active les templates PVC ; sélectionne automatiquement le type de charge de travail StatefulSet. |
| `stateful_pvc_size` | `10Gi` | Taille de stockage pour chaque PVC. |
| `stateful_pvc_mount_path` | `/data` | Chemin du conteneur où le PVC est monté. |
| `stateful_pvc_storage_class` | `standard-rwo` | Kubernetes StorageClass pour les PVC. |

### Groupe 8 — Quota de ressources {#group-8--resource-quota}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_resource_quota` | `false` | Déclaré par souci de parité de convention ; non référencé par le déploiement de ce module (aucun ResourceQuota n'est créé). |
| `quota_memory_requests` / `quota_memory_limits` | `""` | Non référencé par ce module. S'il est relié via un autre module, il doit utiliser des unités binaires (`4Gi`, `8192Mi`) — les entiers bruts sont interprétés comme des octets et bloquent le placement. |

### Groupe 9 — Politiques de fiabilité {#group-9--reliability-policies}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protéger la disponibilité pendant les mises à niveau de nœuds. |
| `pdb_min_available` | `1` | Augmenter `min_instance_count` au-dessus de 1 si vous avez besoin d'une marge d'éviction. |
| `enable_topology_spread` | `false` | Répartir les pods sur plusieurs zones. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | `/health/readiness` | Sonde HTTP ; valide la connectivité à la base de données et les migrations Prisma avant d'acheminer le trafic. |
| `liveness_probe` | `/health/liveliness` | Sonde HTTP ; confirme que le processus proxy est en cours d'exécution. |
| `uptime_check_config` | désactivé | Test de disponibilité Cloud Monitoring facultatif. |
| `alert_policies` | `[]` | Politiques d'alerte métrique facultatives. |

### Groupe 11 — Jobs et tâches planifiées {#group-11--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour utiliser le job de configuration de base de données intégré de LiteLLM_Common. |
| `cron_jobs` | `[]` | CronJobs Kubernetes planifiés pour la maintenance ou les tâches de fond. |

### Groupe 12 — CI/CD et intégration GitHub {#group-12--cicd--github-integration}

Intégration standard App_GKE Cloud Build / Cloud Deploy — voir
[App_GKE](App_GKE.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | NFS n'est pas requis pour LiteLLM ; activer uniquement pour la livraison de fichiers de configuration partagés. |
| `nfs_mount_path` | `/mnt/nfs` | Chemin de montage à l'intérieur du conteneur. |

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provisionner les buckets déclarés dans `storage_buckets`. |
| `storage_buckets` | `[]` | Aucun bucket créé par défaut. |
| `gcs_volumes` | `[]` | Montages de volume GCS Fuse pour la livraison de fichiers de configuration. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES` | Fixe — ne pas modifier ; LiteLLM nécessite PostgreSQL 15. |
| `db_name` | `litellm_db` | Nom de la base de données. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `litellm_user` | Utilisateur de l'application. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `enable_auto_password_rotation` | `false` | Rotation du mot de passe de la base de données sans interruption de service. |

### Groupe 17 — Sauvegarde et maintenance {#group-17--backup--maintenance}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; augmentez à 30–90 pour la production. |
| `enable_backup_import` / `backup_source` / `backup_file` | options de restauration | Restaurer à partir d'une sauvegarde lors du déploiement. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site dans lequel vous restaurez : les clés du site qui a effectué la sauvegarde. Voir ci-dessous. |

**Clés après un retour arrière.** Une partie de ce que cette application conserve est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` la nomme) — `LITELLM_SALT_KEY` : les identifiants des modèles et des fournisseurs que LiteLLM conserve dans sa base de données. Elle ne se trouve pas dans une sauvegarde. Chaque sauvegarde en consigne une empreinte, et un retour arrière vers un site doté d'une autre clé s'arrête avant de modifier quoi que ce soit et indique la marche à suivre. Conservez la valeur là où vous gardez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et transmettez-la au site dans lequel vous effectuez le retour arrière lors de son premier déploiement : `restore_data_keys = { LITELLM_SALT_KEY = "..." }`. Une clé n'est créée que lors de la génération du secret du site ; sur un site existant, le paramètre ne change rien. Détails : le guide App_GKE, « Clés après un retour arrière » (Keys after a restore). |

### Groupe 18 — Scripts SQL personnalisés {#group-18--custom-sql-scripts}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — exécuter du SQL à partir d'un bucket GCS après le provisionnement. Voir
[App_GKE](App_GKE.md).

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionne le routage Gateway API pour les noms d'hôtes personnalisés + un certificat géré. |
| `application_domains` | `[]` | Noms d'hôtes à servir. |
| `reserve_static_ip` | `true` | IP externe stable sur les redéploiements. |

### Groupe 20 — Identity-Aware Proxy (IAP) {#group-20--identity-aware-proxy-iap}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Exige une connexion Google en amont de LiteLLM. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Requis lorsque IAP est activé (sensible). |

> Une personne autorisée à accéder à une application protégée par IAP réussit également la connexion Google des autres applications protégées par IAP dans le même projet :
> n'en prévoyez qu'une par projet, ou les mêmes personnes pour toutes. Plus de détails dans [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Groupe 21 — Cache Redis {#group-21--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Activer Redis pour la mise en cache des réponses et les compteurs de limite de débit partagés. |
| `redis_host` | `""` | Point de terminaison Redis ; requis lorsque `enable_redis = true`. |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis facultatif (sensible). |

### Groupe 21 — Cloud Armor {#group-21--cloud-armor}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attacher une politique Cloud Armor (WAF) au backend Ingress. |
| `admin_ip_ranges` | `[]` | CIDR autorisés à un accès privilégié. |
| `cloud_armor_policy_name` | `default-waf-policy` | Nom de la politique. |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel la charge de travail s'exécute. |
| `service_cluster_ip` | ClusterIP intra-cluster. |
| `stage_service_cluster_ips` | Mappage des ClusterIP pour les services spécifiques à l'étape. |
| `service_external_ip` | IP externe du LoadBalancer (lorsqu'une IP statique est réservée). |
| `service_url` | URL pour accéder à LiteLLM. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` | Nom de la base de données de l'application. |
| `database_user` | Utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (127.0.0.1 via le proxy d'authentification) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | État et canaux de surveillance. |
| `initialization_jobs` / `db_import_job` | Noms des jobs de configuration et d'importation (facultatif). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `cicd_configuration` | État et détails CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Dépôt connecté. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et état CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant la clé maîtresse générée ; c'est également le mot de passe de la page d'administration /ui (nom d'utilisateur : admin). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `database_type` | `POSTGRES` / `POSTGRES_15` | Critique | LiteLLM nécessite PostgreSQL ; modifier le moteur rompt l'ORM Prisma et empêche le démarrage. |
| `enable_cloudsql_volume` | `true` | Critique | Le sidecar Auth Proxy est requis pour la connectivité de la base de données ; le désactiver entraîne l'échec de Prisma au démarrage. |
| `LITELLM_SALT_KEY` | auto-généré, jamais renouvelé | Critique | La rotation de la clé de salage invalide toutes les clés virtuelles précédemment émises ; tous les consommateurs d'API perdent l'accès immédiatement. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `enable_backup_import` | `false` sauf restauration | Critique | L'activation sans un `backup_file` valide fait échouer le job d'importation. |
| `quota_memory_requests` / `_limits` | unités binaires | Critique | Les entiers bruts sont des octets et bloquent toute planification. |
| `ingress_settings` / `service_type` | restreindre pour la production | Critique | Un LoadBalancer public expose l'endpoint de la clé maître ; utilisez `ClusterIP` avec une passerelle authentifiée pour les déploiements internes. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | fournir si IAP activé | Critique | Des valeurs manquantes empêchent l'initialisation de la passerelle IAP et rendent le service inaccessible. |
| `LITELLM_MASTER_KEY` | auto-généré | Élevé | Traiter comme une information d'identification ; le renouveler casse toutes les intégrations existantes détenant la clé jusqu'à ce qu'elles soient mises à jour. |
| `enable_redis` | `true` pour multi-réplica | Élevé | Sans Redis, les compteurs de limitation de débit (rate limit) sont locaux à chaque pod et ne sont pas partagés ; les quotas ne sont pas appliqués entre les réplicas. |
| `redis_host` | défini lorsque Redis est activé | Élevé | Un hôte vide avec `enable_redis = true` provoque des erreurs de connexion à chaque requête. |
| `min_instance_count` | `1` | Élevé | Les démarrages à froid (cold starts) ajoutent 30 à 60 s de latence et mettent en file d'attente tous les services dépendants. |
| `timeout_seconds` | `600` | Élevé | L'inférence de grands modèles linguistiques peut prendre des minutes ; un délai d'attente trop court provoque des erreurs 504 sur les modèles lents. |
| `application_version` | épingler pour la production | Moyen | LiteLLM publie fréquemment ; les versions non épinglées peuvent modifier le schéma Prisma ou casser les formats de clés virtuelles. |
| `enable_vertical_pod_autoscaling` | `false` sauf en cas d'utilisation de VPA | Moyen | L'activation de VPA désactive HPA ; choisissez l'un ou l'autre. |
| `NUM_WORKERS` | `1` (augmenter pour le débit) | Moyen | Un seul worker sérialise toutes les requêtes ; augmenter à 2–4 et mettre à l'échelle `cpu_limit` proportionnellement pour les passerelles à fort trafic. |
| `backup_schedule` | `0 2 * * *` | Élevé | Sans sauvegardes, une suppression accidentelle détruit toutes les clés virtuelles et l'historique d'utilisation sans possibilité de récupération. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, autoscaling, entrée (ingress) et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration d'application spécifique à LiteLLM, partagée avec la variante Cloud Run, est décrite dans **[LiteLLM_Common](LiteLLM_Common.md)**. |

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : LiteLLM sur GKE Autopilot](../labs/LiteLLM_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase. |
- [LiteLLM sur Google Cloud Run](LiteLLM_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement. |
- [LiteLLM Common — Configuration d'application partagée](LiteLLM_Common.md) — la configuration partagée par les deux cibles de déploiement.
