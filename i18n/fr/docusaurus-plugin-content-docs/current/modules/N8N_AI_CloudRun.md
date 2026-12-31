---
title: "N8N AI on Cloud Run"
description: "Référence de configuration pour déployer N8N AI sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/N8N_AI_CloudRun.md @ cd6b5825 sha256:fcb29c9343ec -->

# N8N AI on Cloud Run {#n8n-ai-on-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/N8N_AI_CloudRun.png" alt="N8N AI on Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

n8n est une plateforme open source d'automatisation des workflows dotée d'une interface visuelle basée sur des nœuds pour connecter des services, exécuter de la logique et créer des pipelines propulsés par l'IA. Ce module déploie n8n sur **Cloud Run v2** aux côtés de deux services d'IA compagnons — **Qdrant** (base de données vectorielle pour le RAG et la recherche sémantique) et **Ollama** (inférence LLM locale pour une IA axée sur la confidentialité) — sur le socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par n8n AI et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité de service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — référez-vous au [guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Quel est le coût de N8N_AI sur RAD et comment se compare-t-il ? {#what-n8n_ai-costs-on-rad-and-how-that-compares}

**Exécuter N8N_AI dans votre propre projet GCP coûte environ 101,98 $/mois en frais Google Cloud si vous laissez n8n en veille lorsqu'il est inactif, et environ 186 $/mois avec la configuration par défaut, qui maintient un conteneur n8n actif 24h/24 ; les frais de module de RAD s'élèvent à un montant unique de 175 crédits (ou 157,5 crédits dans un projet géré par RAD), couvrant la configuration et le support — et non la facture cloud courante, que Google vous facture directement dans votre propre projet ou que RAD facture au prorata horaire en crédits dans un projet géré.**
Ou consultez le guide GKE pour l'autre cible de déploiement ; dans les deux cas, si vous déployez dans un projet géré par RAD, vous pouvez tout mettre en pause gratuitement lorsque vous ne l'utilisez pas — voir [Pause it for free](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | 175 crédits, une fois | 157,5 crédits, une fois (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût de fonctionnement Google Cloud | ~$101,98/mois si n8n est en veille lorsqu'il est inactif, environ 186/mois avec la valeur par défaut "always-on" ; facturé sur votre propre compte de facturation au tarif public de Google | ~67 crédits/jour si n8n est en veille lorsqu'il est inactif, plus avec la valeur par défaut ; facturé à l'heure par RAD au tarif public majoré d'une marge |

**Coût d'exécution dans votre propre projet, pour un site qui se met en veille en cas d'inactivité**

| Ressource | US$/mois (prix catalogue Google, us-central1) |
|---|---|
| Cloud Run, 2x vCPU / 4 GiB avec `min_instance_count = 0` et `cpu_always_allocated = false` (scaleToZero, pas la valeur par défaut) | 31,53 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ |
| **Total** | **101,98 $** |

**Ces chiffres concerné un site qui se met en veille en cas d'inactivité** (`min_instance_count = 0` et `cpu_always_allocated = false`). Ce n'est pas le comportement par défaut. Par défaut, un conteneur tourne 24 h/24 et est facturé comme tel, ce qui fait que la ligne Cloud Run et le total sont plus élevés. Les autres lignes restent identiques. Le chiffre des crédits par jour ci-dessus s'applique également au site en veille. Vérifiez le coût estimé dans la boîte de dialogue **Deployment Confirmation** (Confirmation du déploiement) avant de déployer.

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

La suppression ne permet de faire des économies qu'à partir du moment où N8N_AI serait resté inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son coût de fonctionnement quotidien (par rapport au total du projet personnel ci-dessus, cela représente environ 5 jours ou plus pour un site qui se met en veille en cas d'inactivité, et moins avec le paramètre par défaut actif en permanence). La majeure partie du coût de fonctionnement ici provient généralement de la base de données et de la VM de fichiers/cache partagée ; elles ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise. Par conséquent, supprimer cette application alors qu'un autre élément partage le projet ne permet d'économiser que la partie calcul propre à cette application.

**Conservez d'abord les données :** les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing Catalog ; radmodules.dev/pricing pour les propres frais de RAD et les estimations de crédits quotidiens ; https://cloud.google.com/resource-manager/docs/delete-restore-projects pour les mécanismes de pause/restauration.

## 1. Vue d'ensemble {#1-overview}

n8n AI s'exécute sous la forme d'un conteneur Node.js sur Cloud Run v2. Le déploiement assemble un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Service Node.js, 2 vCPU / 4 GiB par défaut, mise à l'échelle automatique basée sur les requêtes |
| Base de données | Cloud SQL pour PostgreSQL 15 | Obligatoire — n8n nécessite PostgreSQL ; le moteur est fixe |
| Fichiers partagés | Filestore (NFS) | Volume persistant partagé pour les données des workflows ; découverte de l'hôte Redis par défaut |
| Stockage d'objets | Cloud Storage (GCS Fuse) | Bucket de données IA partagé monté sur `/mnt/gcs` |
| Cache & queue | Redis | Adresse transmise à n8n ; utilisée uniquement si vous configurez vous-même le mode file d'attente |
| Base de données vectorielle | Qdrant (service Cloud Run compagnon) | Service Cloud Run interne uniquement ; non accessible publiquement |
| Inférence LLM | Ollama (service Cloud Run compagnon) | Service Cloud Run interne uniquement ; non accessible publiquement |
| Secrets | Secret Manager | `N8N_ENCRYPTION_KEY` et `N8N_SMTP_PASS` générés automatiquement |
| Trafic entrant | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut ; équilibreur de charge HTTPS optionnel + domaine personnalisé via Cloud Armor |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Le moteur de base de données est figé par la configuration commune ; `database_type` utilise `POSTGRES_15` par défaut. Le remplacer par MySQL provoque un échec du démarrage de n8n.
- **`N8N_ENCRYPTION_KEY` est généré automatiquement** et stocké dans Secret Manager. Pensez à en faire une sauvegarde avant de
  détruire le module — les identifiants chiffrés avec une clé ne peuvent pas être déchiffrés avec une
  clé différente.
- **Qdrant et Ollama sont des services Cloud Run distincts**, déployés dans le même projet et accessibles uniquement depuis le VPC. Ils ne sont pas joignables publiquement.
- **La persistance GCS Fuse** permet de conserver l'index vectoriel de Qdrant et les poids de modèle d'Ollama de manière durable lors des redémarrages de conteneurs et des nouvelles révisions.
- **Un conteneur n8n reste actif par défaut** (`min_instance_count = 1`, `cpu_always_allocated = true`). n8n lance les workflows planifiés à partir du conteneur en cours d'exécution, de sorte que sans conteneur, ils s'arrêtent sur un site inactif. Il est facturé 24 h/24. Définissez `0` et `false` pour permettre à n8n de se mettre en veille : c'est plus économique, mais les workflows planifiés attendent alors la prochaine visite. Un site qui a enregistré sa propre valeur, ainsi qu'un `0` enregistré, conserve ce paramètre. Un site qui n'en a jamais enregistré obtient la nouvelle valeur par défaut (ainsi que son coût) lors de sa prochaine mise à jour : configurez `0` et `false` avant la mise à jour si vous ne le souhaitez pas.
- **Une seule instance de n8n s'exécute.** Sans le mode file d'attente, plusieurs instances risqueraient d'exécuter le même déclencheur
  plus d'une fois. Le module n'en lance donc qu'une seule, à moins que `environment_variables` ne définisse
  `EXECUTIONS_MODE = "queue"`. Redis n'est utilisé que dans ce mode, que le module ne configure pas.
- **Le premier propriétaire est créé pour vous** à partir de `admin_email` et d'un mot de passe généré, avant que
  le site ne soit rendu public. Le mot de passe se trouve dans le secret désigné par la sortie `admin_password_secret`.
- **`/metrics` est désactivé**, car aucune connexion n'est requise. `N8N_METRICS = "true"` dans
  `environment_variables` l'active ; ne le faites que si le site n'est pas public.

---


**Ses propres bases de données Redis.** Sur le Redis partagé du tenant, ce site utilise son propre bloc de dix bases de données ; la plateforme attribue la première en tant que `RAD_REDIS_DATABASE`. Jusqu'au 2026-12-26, il utilisait la base de données 0, que tous les autres sites de cette application au sein du tenant utilisaient également, de sorte qu'un site pouvait lire le cache d'un autre et récupérer ses jobs en attente. Lors de la première mise à jour suivant cette date, le site bascule vers ses propres bases de données, et le contenu de l'ancienne est abandonné, une seule fois : les utilisateurs peuvent avoir à se reconnecter, et un job qui était en attente à ce moment-là ne s'exécute pas. Si `redis_host` est défini (un serveur Redis qui vous est propre), rien ne change.

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de services et de ressources sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service n8n AI et les compagnons IA {#a-cloud-run--the-n8n-ai-service-and-ai-companions}

n8n s'exécute en tant que service Cloud Run v2. Qdrant et Ollama s'exécutent chacun en tant que services Cloud Run compagnons distincts dans le même projet, accessibles uniquement en interne via le VPC.

- **Console :** Cloud Run → sélectionnez chaque service pour consulter les révisions, le trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe n8nai-<tenant-id> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service n8nai-<tenant-id> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence,
l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

n8n stocke toutes les définitions de workflows, l'historique des exécutions et les identifiants dans une instance gérée Cloud SQL pour PostgreSQL 15. Le service se connecte de manière privée via le sidecar **Cloud SQL Auth Proxy** sur un socket Unix. Lors du premier déploiement, un job d'initialisation crée la base de données et l'utilisateur de l'application.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, le nom de la base de données, l'utilisateur et le secret Secret Manager contenant le mot de passe sont tous affichés dans la section [Outputs](#5-outputs). Pour le modèle de connexion, les sauvegardes automatisées et la rotation des mots de passe, consultez [App_CloudRun](App_CloudRun.md).

### C. Filestore (NFS) et Cloud Storage (GCS Fuse) {#c-filestore-nfs-and-cloud-storage-gcs-fuse}

**Filestore (NFS)** fournit un volume persistant partagé monté dans le service n8n pour les données de workflows et la persistance des identifiants entre les instances. Il sert également d'hôte de découverte Redis par défaut lorsque `redis_host` est vide.

**Cloud Storage** est monté via GCS Fuse dans les trois services (n8n, Qdrant, Ollama) pour assurer la persistance des données spécifiques à l'IA :

- Index vectoriel de Qdrant à `/mnt/gcs/qdrant`
- Poids de modèle d'Ollama à `/mnt/gcs/ollama/models`
- Données de workflow n8n sur `/home/node/.n8n`

- **Console :** Filestore → Instances ; Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<ai-data-bucket>/   # bucket name is in the Outputs
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour en savoir plus sur les montages NFS, GCS Fuse et les options CMEK.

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
  gcloud run services describe n8nai-<tenant-id> \
    --project "$PROJECT" --region "$REGION" \
    --format='yaml(spec.template.spec.containers[0].env)'
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  ```

### E. Qdrant — base de données vectorielle {#e-qdrant--vector-database}

Qdrant fournit une recherche de similarité vectorielle haute performance pour les pipelines RAG, les intégrations de documents et la mémoire IA au sein des workflows n8n. Il s'exécute en tant que service Cloud Run compagnon interne uniquement, joignable depuis n8n via la variable d'environnement `QDRANT_URL`.

- **Console :** Cloud Run → sélectionnez le service Qdrant.
- **CLI :**
  ```bash
  gcloud run services describe qdrant-<tenant-id> --project "$PROJECT" --region "$REGION"
  # Confirm QDRANT_URL in the n8n service
  gcloud run services describe n8nai-<tenant-id> --project "$PROJECT" --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

### F. Ollama — serveur LLM local {#f-ollama--local-llm-server}

Ollama exécute des modèles de langage open source (Llama 3, Mistral, Gemma) sur votre infrastructure, permettant une inférence IA respectueuse de la confidentialité sans dépendance vis-à-vis d'API externes. C'est un service Cloud Run interne uniquement ; `OLLAMA_HOST` est injecté dans n8n.

- **Console :** Cloud Run → sélectionnez le service Ollama.
- **CLI :**
  ```bash
  gcloud run services describe ollama-<tenant-id> --project "$PROJECT" --region "$REGION"
  # Confirm OLLAMA_HOST in the n8n service
  gcloud run services describe n8nai-<tenant-id> --project "$PROJECT" --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

### G. Secret Manager {#g-secret-manager}

La clé de chiffrement n8n et le mot de passe SMTP sont générés automatiquement et stockés dans Secret Manager, puis injectés dans la révision Cloud Run au moment de l'exécution.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<encryption-key-secret> --project "$PROJECT"
  ```

Le nom du secret du mot de passe de la base de données se trouve dans la section [Sorties](#5-outputs). Consultez [App_CloudRun](App_CloudRun.md) pour plus de détails sur l'injection et la rotation.

### H. Réseau & Ingress {#h-networking--ingress}

Le service est accessible via son URL `run.app` par défaut. Un équilibreur de charge HTTPS externe avec un domaine personnalisé (utilisant Cloud Armor), Cloud CDN et des contrôles VPC pour le trafic entrant/sortant peut être ajouté. Pour les webhooks publics, `ingress_settings` doit rester `"all"`.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe n8nai-<tenant-id> \
    --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les domaines personnalisés et les adresses IP statiques.

### I. Cloud Logging et Monitoring {#i-cloud-logging--monitoring}

Les journaux des conteneurs sont acheminés vers Cloud Logging ; les métriques Cloud Run et Cloud SQL sont acheminées vers Cloud Monitoring. Des tests de disponibilité et des règles d'alerte facultatifs sont disponibles.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read n8nai-<tenant-id> \
    --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application IA N8N {#3-n8n-ai-application-behaviour}

> **La dernière minute peut manquer après un plantage.** La base de données en direct, avec les collections de son service Qdrant
> (n8n lui-même utilise Cloud SQL), se trouve dans un bucket Cloud Storage, et le bucket reçoit les modifications un
> peu plus tard que l'application ne les écrit. Mesuré sur PocketBase : une copie du bucket avait 53 secondes
> de retard, et 7 enregistrements sur 115 manquaient après une restauration à partir de celui-ci. Cela n'a pas été mesuré sur cette application,
> qui stocke ses données de la même manière. Il en va de même pour chaque sauvegarde nocturne, qui copie le bucket.

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation se connecte à Cloud SQL via la
  socket Unix du proxy d'authentification et crée la base de données PostgreSQL `n8n_db` ainsi que l'utilisateur `n8n_user`,
  accorde tous les privilèges, puis arrête proprement le proxy. Le job est idempotent et peut
  être relancé sans risque.
- **Clé de chiffrement.** `N8N_ENCRYPTION_KEY` est générée automatiquement lors du premier déploiement et stockée dans Secret Manager. **Sauvegardez ce secret avant de détruire le module.** Tous les identifiants n8n (clés API, jetons OAuth, mots de passe de workflows) sont chiffrés avec cette clé ; ils ne peuvent pas être déchiffrés après un nouvel apply avec une clé différente.
- **Sondes de santé.** La sonde de vivacité (startup probe) cible `GET /` sur le port 5678 avec un délai initial
  de 120 secondes, ce qui laisse à n8n le temps de se connecter à PostgreSQL et de charger l'état des workflows.
  Cloud Run ne transmettra pas le trafic tant que la sonde de vivacité n'aura pas réussi.
- **URLs des webhooks et de l'éditeur.** `WEBHOOK_URL` et `N8N_EDITOR_BASE_URL` sont définies sur
  l'URL de service prédite avant le déploiement de la révision afin que les webhooks fonctionnent sans nouvel apply
  post-déploiement.
- **Mises à jour de version.** Modifier `application_version` build une image avec cette version de n8n, et n8n met à niveau sa base de données au premier démarrage. Sauvegardez d'abord la base de données : n8n ne prend pas en charge le retour arrière vers une version antérieure.
- **Mise à l'échelle à zéro et démarrages à froid (cold starts).** Par défaut, une instance reste active, il n'y a donc pas de démarrage à froid
  après une période d'inactivité. Avec `min_instance_count = 0` et `cpu_always_allocated = false`,
  les instances s'arrêtent lorsqu'elles sont inactives. Les déclencheurs planifiés attendent alors la visite suivante, et la première
  requête déclenche un démarrage à froid qui inclut l'initialisation de n8n par rapport à la base de données — cela peut
  prendre entre 30 et 60 secondes.
- **Mot de passe SMTP.** `N8N_SMTP_PASS` est généré automatiquement comme valeur fictive (placeholder). Remplacez la valeur du secret dans Secret Manager par de vrais identifiants SMTP avant d'activer l'envoi d'e-mails.
- **Inspecter les jobs Cloud Run :**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plateforme de déploiement. Seuls les paramètres
spécifiques ou notables pour n8n AI sont listés ; chaque autre entrée est héritée de
[App_CloudRun](App_CloudRun.md) avec son comportement standard et ses valeurs par défaut.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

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
| `description` | _(set)_ | Annotation de description du service. |
| `application_version` | `2.49.9` | La version de n8n à installer : une version exacte, 2.4.7 ou plus récente. `latest` installe la version 2.49.9. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `2000m` | CPU par instance n8n. 2 vCPU recommandés pour les workflows d'IA. |
| `memory_limit` | `4Gi` | Mémoire par instance n8n. 4 Gio minimum pour les workflows d'IA. |
| `min_instance_count` | `1` | Instances minimales. Un conteneur s'exécute, et est facturé, en continu, afin que les déclencheurs planifiés continuent de fonctionner sur un site inactif. Définissez `0` avec `cpu_always_allocated = false` pour permettre au site de se mettre en veille en cas d'inactivité : plus économique, mais les workflows planifiés attendent la visite suivante. |
| `cpu_always_allocated` | `true` | Le conteneur conserve son CPU entre les requêtes, ce qui permet aux déclencheurs planifiés de fonctionner sans visiteur. Définissez `false` avec `min_instance_count = 0` pour ne payer que lorsque le site est utilisé ; les workflows planifiés attendent la visite suivante. |
| `max_instance_count` | `1` | Utilisé uniquement avec `EXECUTIONS_MODE = "queue"` ; sinon, une seule copie s'exécute. |
| `container_port` | `5678` | n8n écoute sur le port 5678. Ne pas modifier. |
| `execution_environment` | `gen2` | Requis pour les montages NFS. Conserver comme `gen2`. |
| `timeout_seconds` | `300` | Durée maximale des requêtes ; à augmenter pour les workflows d'inférence IA longs. |
| `enable_cloudsql_volume` | `true` | Sidecar Cloud SQL Auth Proxy pour les connexions socket. |
| `cloudsql_volume_mount_path` | `/cloudsql` | Chemin du système de fichiers où la socket Unix du proxy d'authentification Cloud SQL est montée. Utilisé uniquement lorsque `enable_cloudsql_volume = true`. |
| `traffic_split` | `[]` | Répartir le trafic entre les révisions pour des déploiements sécurisés. |
| `max_revisions_to_retain` | `7` | Anciennes révisions à conserver dans Artifact Registry. |

### Groupe 5 — Contrôle d'accès et d'ingress {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Réseaux autorisés à accéder au service. **Doit être `all` pour les webhooks publics.** |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Comment le trafic sortant est acheminé via le VPC. |
| `enable_iap` | `false` | Exiger la connexion Google. **Remarque :** l'activation d'IAP bloque les webhooks publics. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder lorsque l'IAP est activé. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | Espaces réservés SMTP | Paramètres non sensibles. Les variables principales de n8n sont auto-injectées ; ne définissez pas `N8N_PORT`, `DB_TYPE`, `DB_POSTGRESDB_*`, `N8N_ENCRYPTION_KEY`, `WEBHOOK_URL`, `QDRANT_URL` ou `OLLAMA_HOST`. |
| `secret_environment_variables` | `{}` | Références Secret Manager. À utiliser pour les clés d'API de fournisseurs d'IA externes. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant le déploiement. |
| `secret_rotation_period` | `2592000s` | Période de notification de rotation (30 jours). |

**Courrier.** Remplissez `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_SSL` et `EMAIL_FROM` dans `environment_variables` ; le script
de démarrage les transmet à n8n sous les noms propres de n8n (`N8N_SMTP_*`). `SMTP_SSL` est `true` pour le port 465 et `false` pour le port 587,
où n8n active le chiffrement de lui-même. `EMAIL_FROM` est nécessaire lorsque le nom d'utilisateur n'est pas une adresse e-mail (SendGrid : `apikey`). Google Cloud bloque le port 25 vers les serveurs externes. Le mot de passe est `SMTP_PASSWORD`
(sous forme de référence dans `secret_environment_variables`) ou une nouvelle version du secret derrière `N8N_SMTP_PASS`. Quiconque définit
`N8N_SMTP_HOST` utilise les noms propres de n8n pour tous ces éléments, et les noms ci-dessus sont alors ignorés.

### Groupe 7 — Sauvegarde et maintenance {#group-7--backup--maintenance}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; augmenter à 30–90 pour la production/conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | options de restauration | Restaurer à partir d'une sauvegarde lors du déploiement. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site dans lequel vous restaurez : les clés du site qui a effectué la sauvegarde. Voir ci-dessous. |

**Clés après une restauration.** Une partie de ce que cette application conserve est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` la nomme) — `N8N_ENCRYPTION_KEY` : les identifiants enregistrés dans n8n (les comptes et les clés d'API que ses workflows utilisent). Elle ne figure pas dans une sauvegarde effectuée depuis cette version ; les plus anciennes la contiennent, voir ci-dessous. Chaque sauvegarde en note une empreinte, et une restauration dans un site doté d'une autre clé s'arrête avant de modifier quoi que ce soit et indique la marche à suivre. Conservez la valeur là où vous conservez les copies de vos sauvegardes (`gcloud secrets versions access latest --secret=NAME`) et transmettez-la au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { N8N_ENCRYPTION_KEY = "..." }`. Une clé n'est générée que lors de la création du secret du site ; sur un site existant, le paramètre ne modifie rien. Détails : le guide App_CloudRun, section « Keys after a restore ».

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

### Groupe 8 — CI/CD et Binary Authorization {#group-8--cicd--binary-authorization}

Intégration standard App_CloudRun Cloud Build / Cloud Deploy — voir
[App_CloudRun](App_CloudRun.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`, `binauthz_evaluation_mode`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 9 — NFS et SQL personnalisé {#group-9--nfs--custom-sql}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `nfs_instance_name` / `nfs_instance_base_name` | _(set)_ | Instance NFS existante / nom de base pour une instance intégrée (inline). Parmi celles-ci, `nfs_instance_base_name` n'a aucun effet et n'apparaît pas dans le formulaire. |
| `enable_custom_sql_scripts` / `custom_sql_scripts_bucket` / `custom_sql_scripts_path` / `custom_sql_scripts_use_root` | désactivé | Exécuter SQL à partir d'un bucket GCS après le provisionnement. |

### Groupe 10 — Équilibreur de charge, CDN et rétention d'images {#group-10--load-balancer-cdn--image-retention}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attacher une politique Cloud Armor HTTPS LB + WAF. |
| `application_domains` | `[]` | Noms d'hôtes personnalisés ; nécessite `enable_cloud_armor`. |
| `admin_ip_ranges` | `[]` | CIDR avec accès privilégié. |
| `enable_cdn` | `false` | Cloud CDN sur le backend du LB. |
| `max_images_to_retain` | `7` | Images de conteneur max conservées par révision. |
| `delete_untagged_images` | `true` | Purger les images orphelines/sans tag d'Artifact Registry. |
| `image_retention_days` | `30` | Seuil de suppression d'images basé sur l'âge. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Volume Filestore partagé pour les données de workflow et la découverte de l'hôte Redis. |
| `nfs_mount_path` | `/mnt/nfs` | Chemin de montage à l'intérieur du conteneur. |
| `create_cloud_storage` | `true` | Provision GCS buckets. |
| `storage_buckets` | `[]` | Buckets supplémentaires au-delà du bucket de données IA provisionné automatiquement. |
| `gcs_volumes` | `[]` | Montages GCS Fuse supplémentaires. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixé — ne pas modifier. n8n nécessite PostgreSQL. |
| `db_name` | `n8n_db` | Nom de la base de données PostgreSQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `n8n_user` | Utilisateur de l'application. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `enable_auto_password_rotation` | `false` | Rotation du mot de passe de la base de données sans interruption de service. |
| `rotation_propagation_delay_sec` | `90` | Secondes après la rotation pour redémarrer les instances. |
| `db_host_env_var_name` / `db_name_env_var_name` / `db_user_env_var_name` / `db_port_env_var_name` / `service_url_env_var_name` | `""` | Alias pour les détails de connexion injectés en tant que variables d'environnement supplémentaires. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Vos propres jobs de configuration. Ils s'exécutent en plus de `db-init` et `n8n-prepare` ; un job portant l'un de ces noms remplace le job existant. |
| `cron_jobs` | `[]` | Jobs Cloud Run planifiés pour les exportations de workflows ou la maintenance. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/` — délai de 120s | Sonde de démarrage n8n ; permet la connexion à la base de données et le chargement des workflows. |
| `liveness_probe` | HTTP `/` — délai de 30s | Sonde de vivacité n8n. |
| `startup_probe_config` | TCP — activé | Sonde de démarrage App_CloudRun-standard. |
| `health_check_config` | HTTP — activé | Sonde de vivacité App_CloudRun-standard. |
| `uptime_check_config` | désactivé — `/` | Test de disponibilité Cloud Monitoring ; désactivé par défaut — activez-le une fois que le point de terminaison est accessible publiquement. |
| `alert_policies` | `[]` | Politiques d'alerte métrique facultatives. |

### Groupe 21 — Redis {#group-21--redis}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | Transmettre une adresse Redis à n8n. Utilisé uniquement en mode file d'attente (queue mode), que le module ne configure pas. |
| `redis_host` | `""` | Laisser vide pour utiliser l'IP du serveur NFS ; définir explicitement pour une instance Memorystore. |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis facultatif (sensible). |

### Group 22 — AI Components {#group-22--ai-components}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_ai_components` | `true` | Master toggle. Set `false` to deploy n8n without Qdrant or Ollama. |
| `enable_qdrant` | `true` | Déployer Qdrant en tant que service Cloud Run interne. |
| `qdrant_version` | `v1.21.0` | Tag d'image Qdrant. Épinglez une version spécifique pour la stabilité en production. |
| `enable_ollama` | `true` | Déployer Ollama en tant que service Cloud Run interne. |
| `ollama_version` | `0.40.25` | Tag d'image Ollama. Épinglez une version spécifique pour la stabilité en production. |
| `ollama_model` | `llama3.2` | Modèle par défaut déclaré. Remarque : cette variable n'est actuellement pas transmise au service Ollama — les modèles doivent être téléchargés (pull) séparément au niveau de l'API Ollama. |

### Groupe 23 — VPC Service Controls et journalisation d'audit {#group-23--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `organization_id` | `""` | Requis lorsque `enable_vpc_sc = true`. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `admin_password_secret` | Secret contenant le mot de passe généré du premier propriétaire. |
| `service_name` | Nom du service Cloud Run pour n8n. |
| `service_url` | URL par défaut `run.app` du service n8n. |
| `service_location` | Région dans laquelle le service s'exécute. |
| `stage_services` | URL de service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL du LB HTTPS externe (quand Cloud Armor est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom / utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (sensible) / port. |
| `storage_buckets` | Created Cloud Storage buckets (including the AI data bucket). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs de configuration. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `cicd_configuration` | État et détails CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Connected repo details. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et état CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `N8N_ENCRYPTION_KEY` (auto-generated) | Back up immediately | Critical | Changing after first run permanently destroys all saved n8n credentials. |
| `application_name` | `n8nai` — défini une seule fois | Critique | Immuable après le premier apply ; le renommer recrée toutes les ressources GCP avec perte de données. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_type` | `POSTGRES_15` | Critique | n8n nécessite PostgreSQL ; passer à MySQL ou NONE interrompt le démarrage. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | Activer sans un `backup_file` valide fait échouer le job d'importation et bloque le démarrage. |
| `enable_qdrant` | `true` | Élevé | Les flux de travail RAG actifs échouent à l'exécution avec des erreurs de connexion si Qdrant est supprimé. |
| `enable_ollama` | `true` | Critique | Les workflows utilisant le nœud LLM local échouent ; à désactiver uniquement en cas d'utilisation exclusive de fournisseurs d'IA externes. |
| `redis_host` | `""` (NFS) ou explicite | Critique | Lorsque Redis est activé mais que `redis_host` et NFS ne sont pas définis, le démarrage de n8n échoue. |
| `memory_limit` | `4Gi` | High | AI workflows (embedding, vector search, LLM chaining) cause OOM kills below 4 GiB. |
| `ingress_settings` | `all` pour les webhooks publics | Élevé | `internal` ou `internal-and-cloud-load-balancing` bloquent la livraison des webhooks externes. |
| `max_instance_count` | `1` | Élevé | Davantage de copies sans mode file d'attente peuvent exécuter le même déclencheur plus d'une fois ; le module l'empêche. |
| `min_instance_count` | `1` (par défaut) | Moyen | `0` arrête les déclencheurs planifiés lorsque n8n est inactif et provoque des délais de démarrage à froid (30 à 60s) ; les webhooks manquent le premier événement pendant la phase de chauffe. |
| `enable_nfs` | `true` | Élevé | Sans NFS, les données des workflows ne sont pas partagées entre les instances et la découverte de l'hôte Redis échoue. |
| `enable_iap` | uniquement avec des crédits OAuth valides | Élevé | L'activer sans `iap_authorized_users` / `iap_authorized_groups` bloque tout accès. IAP bloque également les webhooks publics. |
| `backup_retention_days` | `7` (augmenter pour la production) | Moyen | Trop court pour la rétention de conformité. |
| `execution_environment` | `gen2` | Élevé | `gen1` ne prend pas en charge les montages NFS ; l'intégration Filestore nécessite `gen2`. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité de service, mise à l'échelle et concurrence, entrée (ingress) et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_CloudRun](App_CloudRun.md)**. La configuration d'application spécifique à n8n AI partagée avec la variante GKE est décrite dans **[N8N_AI_Common](N8N_AI_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : N8N_AI sur Cloud Run](../labs/N8N_AI_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [N8N AI sur GKE Autopilot](N8N_AI_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [N8N AI Common — Shared Application Configuration](N8N_AI_Common.md) — the configuration shared by both deployment targets.
- Déployé aux côtés de [LiteLLM sur Google Cloud Run](LiteLLM_CloudRun.md), [Langfuse sur Google Cloud Run](Langfuse_CloudRun.md) dans la solution **AI Automation Starter**.
