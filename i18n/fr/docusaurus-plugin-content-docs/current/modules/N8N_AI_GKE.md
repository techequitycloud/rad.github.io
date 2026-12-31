---
title: "N8N AI sur GKE Autopilot"
description: "Référence de configuration pour déployer N8N AI sur GKE Autopilot avec le module RAD — variables, architecture, réseau et exploitation."
---

<!-- translated-from: docs/modules/N8N_AI_GKE.md @ cd6b5825 sha256:5c816c1bf073 -->

# N8N AI sur GKE Autopilot {#n8n-ai-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/N8N_AI_GKE.png" alt="N8N AI on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

n8n est une plateforme d'automatisation de workflows open source dotée d'une interface visuelle basée sur des nœuds pour
connecter des services, exécuter de la logique et créer des pipelines propulsés par l'IA. Ce module déploie
n8n sur **GKE Autopilot** aux côtés de deux services d'IA compagnons — **Qdrant** (base de données vectorielle
pour le RAG et la recherche sémantique) et **Ollama** (inférence de LLM local pour une IA axée sur la confidentialité) — sur
la base du socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google
Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par n8n AI et sur la manière de les explorer et de les exploiter depuis
la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE
(Workload Identity, trafic entrant, mise à l'échelle automatique, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement), reportez-vous au
[guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Quel est le coût de N8N_AI sur RAD et comment se compare-t-il ? {#what-n8n_ai-costs-on-rad-and-how-that-compares}

**Exécuter N8N_AI dans votre propre projet GCP coûte environ 149,81 $/mois en frais Google Cloud ; les frais de module de RAD s'élèvent à un montant unique de 175 crédits (ou 157,5 crédits dans un projet géré par RAD), couvrant la configuration et le support — et non la facture cloud courante, que Google vous facture directement dans votre propre projet ou que RAD facture à l'heure en crédits dans un projet géré.**
Si un coût d'exécution inférieur importe plus que la cible de déploiement, consultez le guide Cloud Run pour l'option la moins coûteuse ; sinon, si vous déployez dans un projet géré par RAD, vous pouvez tout suspendre gratuitement lorsque vous ne l'utilisez pas — consultez la section [Suspendre gratuitement](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | 175 crédits, une fois | 157,5 crédits, une fois (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | ~149,81 $/mois, facturé à votre propre compte de facturation au prix catalogue de Google | ~146 crédits/jour, mesuré à l'heure par RAD au prix catalogue plus marge |

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | US$/mois (prix catalogue Google, us-central1) |
|---|---|
| Pod GKE Autopilot, 2x vCPU / 4 Gio | 79,35 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ si c'est votre seul cluster, sinon ~73 $ |
| **Total** | **149,81 $** |

### Comment cela se compare {#how-it-compares}

- Il n'existe pas de SaaS managé officiel vérifié pour N8N_AI avec lequel comparer, donc la référence honnête est un VPS nu : un modèle Hetzner CPX22 (2 vCPU / 4 Go) coûte environ **24 $/mois**, un Droplet DigitalOcean 2 vCPU / 4 Go est également à **24 $/mois**, et une instance Compute Engine e2-standard-2 sur GCP (2 vCPU / 8 Go) revient à environ **49 $/mois** — auxquels s'ajoute le temps passé par l'administrateur pour les sauvegardes, les correctifs de sécurité et les mises à niveau, que Cloud SQL managé, Secret Manager et la surveillance de RAD prennent en charge pour vous.
- RAD n'a pas vocation à être moins cher qu'un VPS en termes pécuniaires, et ne l'est généralement pas — pour une pile d'automatisation IA axée sur la confidentialité (workflows + recherche vectorielle + hébergement de LLM local), le véritable argument réside dans ce que RAD gère pour vous (sau sauvegardes, correctifs, secrets, surveillance) plutôt que dans le prix affiché.
- Quoi qu'il en soit, il s'agit d'une pile d'automatisation IA axée sur la confidentialité (workflows + recherche vectorielle + hébergement de LLM local), de sorte que le coût d'exécution ci-dessus est ce qui pèse réellement sur la facture, et non les frais de module — et ce coût d'exécution est celui que vous pouvez suspendre (voir ci-dessous).

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

**C'est le titre pour un projet géré par RAD.** La suppression d'un projet géré par RAD délie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet — la suppression logicielle récupérable de 30 jours de Google. Contrairement à la suppression d'un module, cela ne démantèle pas Cloud SQL, aucune VM ou la ressource de calcul une par une : l'ensemble du projet s'arrête simplement, et rien n'est facturé pendant qu'il attend, car la facturation est déjà déliée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, dans les 30 jours et uniquement par le propriétaire du projet,
demande à Google de récupérer le projet et de rattacher son compte de
facturation, puis vous demande d'exécuter une mise à jour sur chaque
déploiement pour confirmer que tout est revenu. Comme rien n'a été détruit
individuellement, cette mise à jour trouve les mêmes ressources déjà présentes
— c'est une vérification, pas une reconstruction, et une mise à jour ne facture
jamais les frais de module à nouveau. Les mises à jour sont incluses dans le
prix (5 par mois pour chaque déploiement), donc une restauration ne coûte
normalement aucun crédit.

Ce qu'il faut : vous devez être propriétaire du projet (pas un projet dont RAD
gère uniquement la facturation), vous devez le restaurer vous-même dans les 30
jours — après cela, Google le supprime définitivement — et la restauration est
admise comme la création d'un nouveau projet, donc votre solde de crédits
achetés doit toujours dépasser le seuil du palier (100 crédits pour le palier
sandbox qui convient à la plupart des utilisations d'étude/démo). Google
affirme que la plupart des services sont à nouveau pleinement fonctionnels dans
les 36 heures suivant une restauration.

**Une lacune réelle :** les sauvegardes nocturnes sont écrites dans un seau (bucket) à l'intérieur du projet, et ce seau ne conserve les objets supprimés que pendant 7 jours (suppression douce Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé l'application et souhaitez conserver ce travail, copiez une sauvegarde vers l'extérieur (sur Google Drive ou dans un seau hors du projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet (ou une fois la fenêtre de restauration de 30 jours dépassée), l'alternative consiste
à supprimer purement et simplement N8N_AI et à le redéployer ultérieurement. Un redéploiement entraîne à nouveau des frais de module (les builds sont inclus), soit 175 crédits.

La suppression ne permet de faire des économies que si N8N_AI devait par la suite rester inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son propre coût d'exécution journalier — par rapport au total dans votre propre projet mentionné ci-dessus, cela représente environ 4 jours ou plus. La majeure partie du coût d'exécution provient généralement de la base de données et de la VM de fichiers/cache partagée ; celles-ci ne s'arrêtent que lorsque plus rien dans le projet ne les utilise, de sorte que supprimer cette application alors qu'une autre partage le projet ne permet d'économiser que la part de calcul propre à cette application.

**Conservez d'abord les données :** les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing Catalog ; radmodules.dev/pricing pour les propres frais de RAD et les estimations de crédits quotidiens ; https://cloud.google.com/resource-manager/docs/delete-restore-projects pour les mécanismes de pause/restauration.

## 1. Vue d'ensemble {#1-overview}

N8N AI s'exécute en tant que charge de travail de workflow Node.js aux côtés des déploiements Kubernetes de Qdrant et d'Ollama.
Le déploiement associe un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Déploiements n8n + Qdrant + Ollama, 2 vCPU / 4 Gio par défaut pour n8n |
| Base de données | Cloud SQL pour PostgreSQL 15 | Obligatoire — n8n nécessite PostgreSQL ; le moteur est fixe |
| Stockage objet | Cloud Storage (GCS Fuse) | Bucket de données d'IA partagé monté sur `/mnt/gcs` ; données de workflow sur `/home/node/.n8n` |
| Fichiers partagés | Filestore (NFS) | Volume NFS partagé pour la persistance inter-réplicas ; sert également d'hôte Redis par défaut |
| Cache & queue | Redis | Adresse transmise à n8n ; utilisée uniquement si vous configurez vous-même le mode file d'attente |
| Base de données vectorielle | Qdrant (dans le cluster) | Déployé en tant que Kubernetes Deployment associé ; service ClusterIP strictement interne |
| Inférence LLM | Ollama (dans le cluster) | Déployé en tant que Kubernetes Deployment associé ; service ClusterIP strictement interne |
| Secrets | Secret Manager | `N8N_ENCRYPTION_KEY` et `N8N_SMTP_PASS` générés automatiquement ; synchronisés avec les Kubernetes Secrets |
| Ingress | Cloud Load Balancing | LoadBalancer externe, domaine personnalisé facultatif + certificat géré via la Gateway API |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Le moteur de base de données est figé par la configuration commune ;
  modifier `database_type` pour y mettre MySQL provoque un échec au démarrage.
- **`N8N_ENCRYPTION_KEY` est généré automatiquement** et stocké dans Secret Manager. Pensez à en faire une sauvegarde avant de
  détruire le module — les identifiants chiffrés avec une clé ne peuvent pas être déchiffrés avec une
  clé différente.
- **Qdrant et Ollama s'exécutent en tant que Kubernetes Deployments internes** dans le même espace de noms que
  n8n, chacun doté d'un service ClusterIP. Ils ne sont pas exposés en dehors du cluster.
- **La persistance GCS Fuse** garantit la durabilité de l'index vectoriel de Qdrant (`/mnt/gcs/qdrant`) et des poids de
  modèle d'Ollama (`/mnt/gcs/ollama/models`) lors des redémarrages de pods.
- **Une seule instance de n8n s'exécute.** Sans le mode file d'attente, plusieurs instances risqueraient d'exécuter le même déclencheur
  plus d'une fois. Le module n'en lance donc qu'une seule, à moins que `environment_variables` ne définisse
  `EXECUTIONS_MODE = "queue"`. Redis n'est utilisé que dans ce mode, que le module ne configure pas.
- **Le premier propriétaire est créé pour vous** à partir de `admin_email` et d'un mot de passe généré, avant que
  le site ne soit rendu public. Le mot de passe se trouve dans le secret désigné par la sortie `admin_password_secret`.
- **`/metrics` est désactivé**, car aucune connexion n'est requise. `N8N_METRICS = "true"` dans
  `environment_variables` l'active ; ne le faites que si le site n'est pas public.
- **`min_instance_count` a pour valeur par défaut `0`.** Le HPA de GKE ne prend pas en charge la mise à l'échelle à zéro de la
  même manière que Cloud Run ; définissez-le sur `1` pour garantir la disponibilité des webhooks.

---


**Ses propres bases de données Redis.** Sur le Redis partagé du tenant, ce site utilise son propre bloc de dix bases de données ; la plateforme attribue la première en tant que `RAD_REDIS_DATABASE`. Jusqu'au 2026-12-26, il utilisait la base de données 0, que tous les autres sites de cette application au sein du tenant utilisaient également, de sorte qu'un site pouvait lire le cache d'un autre et récupérer ses jobs en attente. Lors de la première mise à jour suivant cette date, le site bascule vers ses propres bases de données, et le contenu de l'ancienne est abandonné, une seule fois : les utilisateurs peuvent avoir à se reconnecter, et un job qui était en attente à ce moment-là ne s'exécute pas. Si `redis_host` est défini (un serveur Redis qui vous est propre), rien ne change.

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION`, `NAMESPACE` et `SERVICE` sont définis. `SERVICE` est la sortie `service_name` :
le Deployment n8n porte ce nom, les autres sont `$SERVICE-qdrant` et `$SERVICE-ollama`. Si vous avez modifié `application_name`, utilisez votre
nom à la place de `n8nai` après `-c` et dans `app=`. L'espace de noms
et les autres identifiants sont indiqués dans la section [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail IA n8n {#a-gke-autopilot--the-n8n-ai-workload}

n8n, Qdrant et Ollama s'exécutent chacun sous la forme d'un Kubernetes Deployment distinct dans le même espace de noms.
Le composant Horizontal Pod Autoscaling gère le nombre de réplicas (replicas) de n8n entre les limites minimale et maximale.
Qdrant et Ollama sont fixés à un réplica chacun.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez chaque charge de travail pour afficher les pods, les révisions
  et les événements. Kubernetes Engine → Services & Ingress affiche les adresses IP externes et les points de terminaison ClusterIP.
- **CLI :**
  ```bash
  kubectl get deployments,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/"$SERVICE" -c n8nai --tail=100
  kubectl logs -n "$NAMESPACE" deploy/"$SERVICE-qdrant" --tail=50
  kubectl logs -n "$NAMESPACE" deploy/"$SERVICE-ollama" --tail=50
  kubectl describe hpa -n "$NAMESPACE"
  ```

Consultez [App_GKE](App_GKE.md) pour plus de détails sur Autopilot, la mise à l'échelle et le type de charge de travail.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

n8n stocke toutes les définitions de flux de travail, l'historique d'exécution et les identifiants dans une instance gérée Cloud
SQL pour PostgreSQL 15. Les pods s'y connectent de manière privée via le sidecar **Cloud SQL Auth Proxy**
par le biais d'un socket Unix à `127.0.0.1`. Lors du premier déploiement, un job `db-init` crée la
base de données et l'utilisateur de l'application.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, le nom de la base de données, l'utilisateur et le secret Secret Manager contenant le mot de passe sont tous affichés dans les [Sorties](#5-outputs). Pour le modèle de connexion, les sauvegardes automatisées et la rotation des mots de passe, consultez [App_GKE](App_GKE.md).

### C. Cloud Storage (GCS Fuse) et Filestore (NFS) {#c-cloud-storage-gcs-fuse-and-filestore-nfs}

Un compartiment (bucket) **Cloud Storage** partagé est monté dans chaque conteneur via GCS Fuse :

- Données de flux de travail et identifiants n8n à `/home/node/.n8n`
- Index vectoriel de Qdrant à `/mnt/gcs/qdrant`
- Poids de modèle d'Ollama à `/mnt/gcs/ollama/models`

**Filestore (NFS)** est activé par défaut ; il fournit un volume persistant partagé pour
les données multi-réplicas et sert également de point de terminaison Redis par défaut.

- **Console :** Cloud Storage → Buckets (Compartiments) pour le compartiment de données IA ; Filestore → Instances pour
  le partage NFS.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<ai-data-bucket>/          # bucket name is in the Outputs
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  kubectl exec -n "$NAMESPACE" deploy/"$SERVICE" -c n8nai -- df -h | grep -E "gcs|nfs"
  ```

Voir [App_GKE](App_GKE.md) pour le provisionnement NFS, GCS Fuse et les options CMEK.

### D. Redis {#d-redis}

Le module transmet une adresse Redis à n8n, mais n8n n'utilise Redis qu'en **mode file d'attente (queue mode)**. Ce
module ne configure pas le mode file d'attente : il ne définit aucune `EXECUTIONS_MODE` et ne lance aucun worker, de sorte que n8n
s'exécute dans son mode par défaut et n'utilise pas Redis. Pour configurer vous-même le mode file d'attente, définissez
`EXECUTIONS_MODE = "queue"` dans `environment_variables` et exécutez les workers n8n ; cela n'a
pas été testé avec ce module. Lorsqu'aucun hôte Redis n'est défini et que NFS est activé, l'adresse est l'IP
du serveur NFS.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  kubectl describe pod -n "$NAMESPACE" -l app=n8nai | grep -E "REDIS"
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  ```

### E. Qdrant — base de données vectorielle {#e-qdrant--vector-database}

Qdrant fournit une recherche de similarité vectorielle haute performance pour les pipelines RAG, les vectorisations de documents
(embeddings) et la mémoire IA au sein des flux de travail n8n. Il est déployé en tant que Kubernetes Deployment interne
et est accessible depuis n8n via la variable d'environnement `QDRANT_URL`,
qui pointe vers son service ClusterIP.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez le Deployment se terminant par `-qdrant`.
- **CLI :**
  ```bash
  kubectl get deployment "$SERVICE-qdrant" -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/"$SERVICE-qdrant" --tail=50
  # Confirm QDRANT_URL is injected into n8n
  kubectl describe pod -n "$NAMESPACE" -l app=n8nai | grep QDRANT_URL
  # Check Qdrant's health endpoint from inside the cluster
  kubectl exec -n "$NAMESPACE" deploy/"$SERVICE" -c n8nai -- curl -s "http://$SERVICE-qdrant:6333/healthz"
  ```

### F. Ollama — serveur LLM local {#f-ollama--local-llm-server}

Ollama exécute des modèles de langage open source (Llama 3, Mistral, Gemma) directement sur votre
infrastructure, permettant une inférence IA axée sur la confidentialité sans dépendance envers des API externes. Il s'agit
d'un Kubernetes Deployment interne ; `OLLAMA_HOST` est injecté dans n8n pour l'atteindre.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez le Deployment se terminant par `-ollama`.
- **CLI :**
  ```bash
  kubectl get deployment "$SERVICE-ollama" -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/"$SERVICE-ollama" --tail=50
  # Confirm OLLAMA_HOST is injected into n8n
  kubectl describe pod -n "$NAMESPACE" -l app=n8nai | grep OLLAMA_HOST
  # List models loaded in Ollama (from inside the cluster)
  kubectl exec -n "$NAMESPACE" deploy/"$SERVICE" -c n8nai -- curl -s "http://$SERVICE-ollama:11434/api/tags"
  ```

Un nouveau site ne contient aucun modèle de langage. Chargez celui de votre choix (noms : https://ollama.com/library) ; il doit tenir dans
`memory_limit`, qui s'applique à la fois à n8n et à Ollama (pour chacun) : une valeur plus élevée est facturée deux fois. Le modèle est conservé dans le compartiment et reste donc présent après le remplacement du pod ; la première requête après ce remplacement
prend plus de temps le temps que le modèle soit lu à nouveau.

```bash
kubectl exec -n "$NAMESPACE" deploy/"$SERVICE-ollama" -c ollama -- ollama pull smollm:135m   # a very small one, to try it
```

Dans n8n, utilisez `OLLAMA_HOST` comme URL de base pour l'identifiant Ollama.

### G. Secret Manager {#g-secret-manager}

La clé de chiffrement n8n et le mot de passe SMTP sont générés automatiquement et stockés en tant que secrets Secret
Manager, puis synchronisés avec les Kubernetes Secrets et injectés dans les pods au moment de l'exécution.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<encryption-key-secret> --project "$PROJECT"
  ```

Le nom du secret du mot de passe de la base de données se trouve dans les [Sorties](#5-outputs). Voir
[App_GKE](App_GKE.md) pour l'intégration et la rotation de Secret Store CSI.

### H. Réseau & Ingress {#h-networking--ingress}

Par défaut, la charge de travail est exposée via une adresse IP Cloud Load Balancing externe. La prise en charge des domaines personnalisés
via la Kubernetes Gateway API avec un certificat géré par Google est activée par défaut (`enable_custom_domain = true`),
et une adresse IP statique est réservée par défaut afin que l'adresse
persiste lors des redéploiements.

- **Console :** Services réseau → Équilibrage de charge ; Réseau VPC → Adresses IP.
- **CLI :**
  ```bash
  kubectl get gateway,httproute,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour en savoir plus sur les domaines personnalisés, Cloud CDN et l'adresse IP statique.

### I. Cloud Logging et Monitoring {#i-cloud-logging--monitoring}

Les flux stdout/stderr des pods sont acheminés vers Cloud Logging ; les métriques de GKE et Cloud SQL sont acheminées vers Cloud
Monitoring. Des tests de disponibilité et des stratégies d'alerte facultatifs sont disponibles.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud logging read \
    'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application IA N8N {#3-n8n-ai-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job Kubernetes `db-init` s'exécute avant que le Deployment n8n ne démarre. Il crée la base de données PostgreSQL `n8n_db` et l'utilisateur `n8n_user` via le socket de Cloud SQL Auth Proxy, accorde tous les privilèges et arrête proprement le proxy. Le job est idempotent et peut être relancé en toute sécurité.
- **Clé de chiffrement.** `N8N_ENCRYPTION_KEY` est générée automatiquement lors du premier déploiement et stockée dans Secret Manager. **Sauvegardez ce secret avant de détruire le module.** Tous les identifiants n8n (clés API, jetons OAuth, mots de passe de workflows) sont chiffrés avec cette clé ; ils ne peuvent pas être déchiffrés après un nouvel apply avec une clé différente.
- **Sondes de santé.** La sonde de démarrage cible `GET /` sur le port 5678 avec un délai initial de 120 secondes, ce qui laisse à n8n le temps de se connecter à PostgreSQL et de charger l'état des workflows. La sonde de vivacité vérifie le même chemin après le démarrage.
- **URLs du webhook et de l'éditeur.** `WEBHOOK_URL` et `N8N_EDITOR_BASE_URL` sont définies sur l'URL de service prédite avant la création du Deployment, afin que les webhooks fonctionnent sans nouvel apply post-déploiement.
- **Mises à jour de version.** Modifier `application_version` build une image avec cette version de n8n, et n8n met à niveau sa base de données au premier démarrage. Sauvegardez d'abord la base de données : n8n ne prend pas en charge le retour arrière vers une version antérieure.
- **Mot de passe SMTP.** `N8N_SMTP_PASS` est généré automatiquement comme valeur fictive (placeholder). Remplacez la valeur du secret dans Secret Manager par de vrais identifiants SMTP avant d'activer l'envoi d'e-mails.
- **Inspecter les jobs et CronJobs planifiés :**
  ```bash
  kubectl get jobs -n "$NAMESPACE" --sort-by=.metadata.creationTimestamp
  kubectl get cronjobs -n "$NAMESPACE"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour n8n IA sont listés ; tous les autres entrées sont héritées de [App_GKE](App_GKE.md) avec son comportement standard et ses valeurs par défaut.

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
| `application_name` | `n8nai` | Nom de base pour les ressources. **Ne pas modifier après le premier déploiement.** |
| `application_display_name` | `N8N AI Starter Kit` | Nom convivial affiché dans la Console. |
| `description` | _(défini)_ | Annotation de description de la charge de travail. |
| `application_version` | `2.49.9` | La version de n8n à installer : une version exacte, 2.4.7 ou plus récente. `latest` installe la version 2.49.9. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `2000m` | CPU par pod n8n ; hérité également par Ollama. 2 vCPU recommandés. |
| `memory_limit` | `4Gi` | Mémoire par pod n8n ; héritée également par Ollama. 4 GiB minimum pour les charges de travail IA. |
| `min_instance_count` | `0` | Nombre minimal de réplicas n8n. Définir à `1` pour une disponibilité continue des webhooks. |
| `max_instance_count` | `1` | Utilisé uniquement avec `EXECUTIONS_MODE = "queue"` ; sinon, une seule copie s'exécute. |
| `enable_cloudsql_volume` | `true` | Sidecar Cloud SQL Auth Proxy pour les connexions socket. |
| `enable_vertical_pod_autoscaling` | `false` | Laisser Autopilot ajuster automatiquement les requêtes de ressources. |
| `timeout_seconds` | `300` | Durée maximale des requêtes ; à augmenter pour les workflows d'inférence IA longs. |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | Valeurs fictives SMTP | Paramètres non sensibles. Les variables principales de n8n sont injectées automatiquement ; ne définissez pas `N8N_PORT`, `DB_TYPE`, `DB_POSTGRESDB_*`, `N8N_ENCRYPTION_KEY`, `WEBHOOK_URL`, `QDRANT_URL` ou `OLLAMA_HOST`. |
| `secret_environment_variables` | `{}` | Correspondance entre var d'env et nom de secret Secret Manager. À utiliser pour les clés API de fournisseurs d'IA externes. |
| `secret_rotation_period` | `2592000s` | Fréquence des notifications de rotation de Secret Manager (30 jours). Configure une notification Pub/Sub lorsqu'une rotation est due. |

**Courrier.** Remplissez `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_SSL` et `EMAIL_FROM` dans `environment_variables` ; le script
de démarrage les transmet à n8n sous les noms propres de n8n (`N8N_SMTP_*`). `SMTP_SSL` est `true` pour le port 465 et `false` pour le port 587,
où n8n active le chiffrement de lui-même. `EMAIL_FROM` est nécessaire lorsque le nom d'utilisateur n'est pas une adresse e-mail (SendGrid : `apikey`). Google Cloud bloque le port 25 vers les serveurs externes. Le mot de passe est `SMTP_PASSWORD`
(sous forme de référence dans `secret_environment_variables`) ou une nouvelle version du secret derrière `N8N_SMTP_PASS`. Quiconque définit
`N8N_SMTP_HOST` utilise les noms propres de n8n pour tous ces éléments, et les noms ci-dessus sont alors ignorés.

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Comment le service est exposé. |
| `session_affinity` | `None` | n8n IA est sans état (stateless) entre les instances grâce à Redis. Ne pas modifier vers `ClientIP` sauf si nécessaire. |
| `workload_type` | `null` | Se résout automatiquement en StatefulSet lorsque le stockage par pod est activé. |
| `network_tags` | `['nfsserver']` | Requis pour les règles de pare-feu de connectivité NFS. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster décide des étiquettes (tags) de ses machines. |
| `gke_cluster_name` | `""` | Laisser vide pour la découverte automatique. |
| `namespace_name` | `""` | Laisser vide pour une génération automatique. |
| `prereq_subnet_cidr_override` | `""` | Remplacement pour le CIDR du sous-réseau primaire VPC intégré. Laisser vide dérive un /24 unique par déploiement à partir de l'ID de déploiement aléatoire ; définir sur la valeur précédemment appliquée sur les déploiements existants pour éviter le remplacement de ressources. |

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Activer les modèles de PVC (PVC templates) dans le StatefulSet. Définir `true` sélectionne automatiquement StatefulSet. |
| `stateful_pvc_size` | `10Gi` | Taille de stockage pour chaque PVC. |
| `stateful_pvc_mount_path` | `/data` | Chemin du conteneur où le PVC est monté. |
| `stateful_pvc_storage_class` | `standard-rwo` | Kubernetes StorageClass pour les PVC. |

### Groupe 8 — Quota de ressources {#group-8--resource-quota}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_resource_quota` | `false` | Plafonner les comptes de CPU/mémoire/objets de l'espace de noms. |
| `quota_memory_requests` / `quota_memory_limits` | `""` | **L'utilisation d'unités binaires est obligatoire (`4Gi`, `8192Mi`)** — les entiers bruts sont traités comme des octets et bloquent le placement. |

### Groupe 9 — Politiques de fiabilité {#group-9--reliability-policies}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protéger la disponibilité pendant les mises à niveau de nœuds. |
| `pdb_min_available` | `1` | Augmenter `min_instance_count` au-dessus de 1 si vous avez besoin d'une marge d'éviction. |
| `enable_topology_spread` | `false` | Répartir les pods n8n, Qdrant et Ollama entre les zones. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/` — délai de 120s | Sonde de démarrage n8n ; un délai généreux permet la connexion à la bdd et le chargement des workflows. |
| `liveness_probe` | HTTP `/` — délai de 30s | Sonde de vivacité n8n. |
| `startup_probe_config` | TCP — activé | Sonde de démarrage standard d'App_GKE. |
| `health_check_config` | HTTP `/` — activé | Sonde de vivacité standard d'App_GKE. |
| `uptime_check_config` | désactivé | Activer pour la surveillance de production. |
| `alert_policies` | `[]` | Politiques d'alerte métrique facultatives. |

### Groupe 11 — Automatisation de la charge de travail {#group-11--workload-automation}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Vos propres jobs de configuration. Ils s'exécutent en plus de `db-init` et `n8n-prepare` ; un job portant l'un de ces noms remplace le job existant. |
| `cron_jobs` | `[]` | CronJobs planifiés pour les tâches périodiques (exports, maintenance). |
| `additional_services` | `[]` | Deployments de sidecars ou d'assistants supplémentaires aux côtés de n8n. |

### Groupe 12 — CI/CD et intégration GitHub {#group-12--cicd--github-integration}

Intégration standard App_GKE Cloud Build / Cloud Deploy — voir
[App_GKE](App_GKE.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Volume Filestore partagé pour les données de workflows et la découverte de l'hôte Redis par défaut. |
| `nfs_mount_path` | `/mnt/nfs` | Chemin de montage à l'intérieur du conteneur. |
| `nfs_volume_name` | `nfs-data-volume` | Nom de volume pour le montage NFS. À remplacer lors du montage d'un deuxième partage NFS en plus du premier. |

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provision GCS buckets. |
| `storage_buckets` | `[]` | Buckets supplémentaires au-delà du bucket de données IA provisionné automatiquement. |
| `gcs_volumes` | `[]` | Montages GCS Fuse supplémentaires. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 15 — Redis {#group-15--redis}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | Transmettre une adresse Redis à n8n. Utilisé uniquement en mode file d'attente (queue mode), que le module ne configure pas. |
| `redis_host` | `""` | Laisser vide pour utiliser l'IP du serveur NFS ; définir explicitement pour une instance Memorystore. |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis facultatif (sensible). |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `db_name` | `n8n_db` | Nom de la base de données PostgreSQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `n8n_user` | Utilisateur de l'application. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `enable_auto_password_rotation` | `false` | Rotation du mot de passe de la base de données sans interruption de service. |
| `enable_mysql_plugins` | `false` | Activer l'installation automatique de plugins MySQL. Uniquement applicable aux bases de données MySQL ; `N8N_AI_Common` fixe `database_type` à PostgreSQL 15, ce qui rend cette option sans effet pour la base de données propre à n8n. |
| `mysql_plugins` | `[]` | Liste des plugins MySQL à installer (par ex. `validate_password`, `audit_log`). Uniquement applicable aux bases de données MySQL. |

### Groupe 17 — Sauvegarde et maintenance {#group-17--backup--maintenance}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; augmenter à 30–90 pour la production/conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` | options de restauration | Restaurer à partir d'une sauvegarde lors du déploiement. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site dans lequel vous restaurez : les clés du site qui a effectué la sauvegarde. Voir ci-dessous. |

**Clés après une restauration.** Une partie des données conservées par cette application est stockée sous une clé générée par ce module et conservée dans un secret du site (l'output `data_key_secrets` la nomme) — `N8N_ENCRYPTION_KEY` : les identifiants enregistrés dans n8n (les comptes et clés API utilisés par ses workflows). Cette clé ne figure pas dans une sauvegarde réalisée depuis cette version ; les versions plus anciennes la contiennent, voir ci-dessous. Chaque sauvegarde note son empreinte, et une restauration dans un site doté d'une autre clé s'interrompt avant d'effectuer le moindre changement et indique la marche à suivre. Conservez la valeur là où vous stockez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et transmettez-la au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { N8N_ENCRYPTION_KEY = "..." }`. Une clé n'est attribuée qu'à la création du secret du site ; sur un site existant, le paramètre ne change rien. Détails : le guide App_GKE, « Keys after a restore ».

**Les sauvegardes plus anciennes contiennent la clé.** n8n écrit sa clé en clair dans son propre dossier sur le disque partagé, et les sauvegardes effectuées
avant cette version copiaient ce dossier. La clé se trouve dans une telle archive sous le nom `nfs_files/n8n/.n8n/config`, à côté de la
base de données : quiconque peut lire l'archive peut ouvrir tous les identifiants enregistrés dans n8n. Les sauvegardes effectuées depuis omettent
ce fichier unique, et le journal du job de sauvegarde l'indique ; n8n recrée le fichier à son prochain démarrage. Pour les plus anciennes :

- Vérifiez quelles archives la contiennent : `gcloud storage cat gs://BUCKET/backups/backup-TIME.tar.gz | tar -tz | grep n8n/.n8n/config`
- Restreignez l'accès au bucket de sauvegardes, ainsi qu'à tout emplacement où vous avez copié une archive.
- Effectuez d'abord une nouvelle sauvegarde. Supprimez ensuite les anciennes archives dont vous n'avez plus besoin :
  `gcloud storage rm gs://BUCKET/backups/backup-TIME.tar.gz`. Une archive supprimée peut encore être récupérée pendant un certain temps,
  car le bucket conserve les fichiers supprimés. Le job de sauvegarde supprime également les archives de plus de `backup_retention_days`,
  mais il conserve toujours les trois plus récentes.
- Si une personne qui n'aurait pas dû lire une archive a pu le faire, modifiez les mots de passe et les jetons des comptes
  enregistrés dans n8n. Ne modifiez pas `N8N_ENCRYPTION_KEY` elle-même : ce qui y est enregistré ne pourrait plus être lu.

### Groupe 18 — Scripts SQL personnalisés {#group-18--custom-sql-scripts}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — exécuter du SQL à partir d'un bucket GCS après le provisionnement. Voir
[App_GKE](App_GKE.md).

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provision Kubernetes Gateway API for custom hostnames + managed certificate. |
| `application_domains` | `[]` | Noms d'hôtes à servir. |
| `reserve_static_ip` | `true` | IP externe stable sur les redéploiements. |

### Groupe 20 — Identity-Aware Proxy (IAP) {#group-20--identity-aware-proxy-iap}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Require Google sign-in in front of n8n. **Note:** enabling IAP blocks public webhook endpoints. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Requis lorsque IAP est activé (sensible). |

> Une personne autorisée à accéder à une application protégée par IAP réussit également la connexion Google des autres applications protégées par IAP dans le même projet :
> n'en prévoyez qu'une par projet, ou les mêmes personnes pour toutes. Plus de détails dans [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Groupe 21 — Cloud Armor et CDN {#group-21--cloud-armor--cdn}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attacher une politique Cloud Armor (WAF) au backend Ingress. |
| `admin_ip_ranges` | `[]` | CIDR autorisés à un accès privilégié. |
| `cloud_armor_policy_name` | _(défini)_ | Nom de la politique. |
| `enable_cdn` | `false` | Enable Cloud CDN on the backend. |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

### Group — AI Components {#group--ai-components}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_ai_components` | `true` | Master toggle. Set `false` to deploy n8n without Qdrant or Ollama. |
| `enable_qdrant` | `true` | Deploy Qdrant as an internal-only Kubernetes Deployment. |
| `qdrant_version` | `v1.21.0` | Tag d'image Docker Qdrant. Épinglez une version spécifique pour la stabilité en production. |
| `enable_ollama` | `true` | Deploy Ollama as an internal-only Kubernetes Deployment. |
| `ollama_version` | `0.40.25` | Tag d'image Docker Ollama. Épinglez une version spécifique pour la stabilité en production. |
| `ollama_model` | `llama3.2` | Déclaration de modèle par défaut. Remarque : cette variable n'est actuellement pas transmise au service Ollama — les modèles doivent être récupérés (pull) séparément au niveau de l'API Ollama. |

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `admin_password_secret` | Secret contenant le mot de passe généré du premier propriétaire. |
| `service_name` | Kubernetes Service name for the n8n workload. |
| `namespace` | Namespace all workloads (n8n, Qdrant, Ollama) run in. |
| `service_cluster_ip` | In-cluster ClusterIP for the n8n Service. |
| `stage_service_cluster_ips` | Mappage des ClusterIP pour les services spécifiques à l'étape (Cloud Deploy). |
| `service_external_ip` | IP externe du LoadBalancer (lorsqu'une IP statique est réservée). |
| `service_url` | URL to reach the n8n UI. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` | Application database name (`n8n_db`). |
| `database_user` | Application database user (`n8n_user`). |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (127.0.0.1 via Auth Proxy) / port. |
| `storage_buckets` | Created Cloud Storage buckets (including the AI data bucket). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | État et canaux de surveillance. |
| `initialization_jobs` / `db_import_job` | Noms des jobs de configuration et d'importation (facultatif). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `cicd_configuration` | État et détails CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Connected repo details. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et état CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `N8N_ENCRYPTION_KEY` (auto-generated) | Back up immediately | Critical | Changing after first run permanently destroys all saved n8n credentials. |
| `application_name` | `n8nai` — défini une fois | Critique | Immuable après le premier déploiement ; le renommage recrée toutes les ressources GCP et Kubernetes avec perte de données. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `enable_backup_import` | `false` sauf restauration | Critique | L'activation sans un `backup_file` valide fait échouer le job d'importation. |
| `quota_memory_requests` / `_limits` | unités binaires | Critique | Les entiers nus sont des octets et bloquent toute planification de pod. |
| `enable_qdrant` | `true` | Élevé | Les flux de travail RAG actifs échouent à l'exécution avec des erreurs de connexion si Qdrant est supprimé. |
| `enable_ollama` | `true` | Critique | Les workflows utilisant le nœud LLM local échouent ; à désactiver uniquement en cas d'utilisation exclusive de fournisseurs d'IA externes. |
| `redis_host` | `""` (NFS) ou explicite | Critique | Lorsque Redis est activé mais que `redis_host` et NFS ne sont pas définis, le démarrage de n8n échoue. |
| `memory_limit` | `4Gi` | High | AI workflows (embedding, vector search, LLM chaining) cause OOM kills below 4 GiB. |
| `max_instance_count` | `1` | Élevé | Davantage de copies sans mode file d'attente peuvent exécuter le même déclencheur plus d'une fois ; le module l'empêche. |
| `min_instance_count` | `1` pour les webhooks | Moyen | `0` peut laisser les webhooks sans pod cible ; l'état du HPA peut être incohérent sur GKE. |
| `enable_nfs` | `true` | Critique | Qdrant et Ollama utilisent GCS Fuse sur le compartiment de données d'IA ; sans cela, les fichiers de modèles et les index vectoriels sont perdus lors du redémarrage du pod. |
| `enable_iap` | only with valid OAuth creds | High | Enabling without `iap_oauth_client_id` / `iap_oauth_client_secret` blocks all access. IAP also blocks public webhooks. |
| `backup_retention_days` | `7` (augmenter pour la production) | Moyen | Trop court pour la rétention de conformité. |
| `pdb_min_available` vs `min_instance_count` | laisser de la marge | Moyen | `1`/`1` peut bloquer les mises à niveau de nœuds (un seul pod ne peut pas être évincé). |

---

Pour connaître le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration applicative spécifique à n8n AI partagée avec la variante Cloud Run est décrite dans **[N8N_AI_Common](N8N_AI_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : N8N_AI sur GKE Autopilot](../labs/N8N_AI_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [N8N AI sur Cloud Run](N8N_AI_CloudRun.md) — la même application sur Cloud Run, pour lorsque vous avez besoin de l'autre cible de déploiement.
- [N8N AI Common — Shared Application Configuration](N8N_AI_Common.md) — the configuration shared by both deployment targets.
