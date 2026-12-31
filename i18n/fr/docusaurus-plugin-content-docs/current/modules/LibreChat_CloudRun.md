---
title: "LibreChat sur Google Cloud Run"
description: "Guide de référence de configuration pour déployer LibreChat sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/LibreChat_CloudRun.md @ cd6b5825 sha256:c9ec6eff13bf -->

# LibreChat sur Google Cloud Run {#librechat-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/LibreChat_CloudRun.png" alt="LibreChat on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

LibreChat est une interface de chat IA open source comptant plus de 20 000 étoiles sur GitHub, qui reproduit et étend l'expérience ChatGPT sur plus de 20 fournisseurs de LLM (OpenAI, Anthropic, Google Gemini, Mistral, Groq, Ollama et bien d'autres). Ce module déploie LibreChat sur **Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par LibreChat et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité de service, entrée (ingress) et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte LibreChat sur RAD, et comparaison {#what-librechat-costs-on-rad-and-how-that-compares}

**LibreChat sur le module Cloud Run de RAD coûte environ 46 $ par mois dans un projet Google Cloud qui vous appartient, plus des frais de module uniques de 75 crédits (7,50 $).** LibreChat est gratuit et open source, sans base de données propre dans ce module — les conversations et les paramètres résident sur le serveur de fichiers partagé —, vous ne payez donc que pour le calcul et les fournisseurs de LLM que vous connectez, facturés séparément. Si vous n'en avez besoin que occasionnellement, un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, ramenant ainsi ces 46 $ à quelques dollars par mois. Consultez la section **Pause it for free** ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 75 crédits (7,50 $ US au prix de la recharge) | 67,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **46 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Comptabilisé par heure en crédits ; RAD publie **34 crédits par jour**, soit environ 1 020 par mois (environ 102 $ au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins sur une formule mensuelle. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas de deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 2 vCPU / 2 Go (chaud) | 26,28 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5,00 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ US |
| **Total** | **environ 46 $** |

### Comment cela se compare {#how-it-compares}

- **Il n'existe pas de SaaS LibreChat officiel hébergé** — c'est par conception une interface alternative à ChatGPT auto-hébergée, il n'y a donc pas de prix fournisseur avec lequel comparer.
- **Dimensionné pour ses 2 vCPU / 2 GiB plus un serveur de fichiers partagé, un droplet Hetzner CPX22 ou DigitalOcean 2 vCPU / 4 Go (environ 24 $US/mois)** revient moins cher en espèces — mais vous gérez alors vous-même le serveur de fichiers, les sauvegardes et les correctifs de sécurité, et les appels au fournisseur LLM sont de toute façon facturés séparément.
- Les identifiants gérés de RAD (Secret Manager) et les sauvegardes prennent toute leur importance lorsque plusieurs personnes partagent une seule instance de LibreChat au lieu d'une seule personne l'exécutant sur un ordinateur portable.
- Consultez le [guide GKE](LibreChat_GKE.md) pour un déploiement qui reste disponible pour toute une organisation.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si LibreChat s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une seconde option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer l'entité du projet et le restaurer dans les 30 jours pour presque rien.** Cela convient beaucoup mieux à un LibreChat dont vous n'avez besoin que occasionnellement — projet de cours, démo, évaluation de courte durée — que de le faire tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas le projet immédiatement : elle le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est appliqué pendant cette attente. Contrairement à la suppression d'un seul module, cela ne détruit pas un par un les VM ou le compute propre de LibreChat — tout le projet, et tout ce qu'il contient, s'arrête simplement.
- **La restauration est une vérification, pas une reconstruction.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google de récupérer le projet et de rattacher son compte de facturation, puis vous demande d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Comme rien n'a été détruit individuellement, cette mise à jour trouve les mêmes ressources déjà présentes — c'est une vérification, pas une reconstruction, et une mise à jour ne facture jamais les frais de module à nouveau. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), donc une restauration ne coûte normalement aucun crédit.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (pas un projet que vous apportez et dont RAD ne gère que la facturation), et vous le restaurez vous-même dans les 30 jours — après cela, Google le supprime définitivement. La restauration est admise comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours dépasser le seuil du palier (100 crédits pour le palier sandbox qui convient à la plupart des utilisations d'étude et de démonstration). Google indique que la plupart des services sont de nouveau pleinement fonctionnels dans les 36 heures suivant une restauration.
- **Une vraie lacune : le bucket de sauvegarde ne survit pas.** Les sauvegardes nocturnes de LibreChat sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression douce Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé LibreChat et souhaitez conserver ce travail, copiez une sauvegarde (sur Google Drive ou dans un bucket hors du projet) avant la suppression, de la même manière que pour le workflow de redéploiement ci-dessous. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Ce module maintient Cloud Run à chaud (au moins une instance allouée) plutôt que de passer entièrement à zéro, de sorte qu'une partie de son coût est déjà continue. L'option ci-dessus ne s'applique qu'aux projets gérés par RAD ; **dans votre propre projet, ou une fois la période de 30 jours écoulée, la méthode pour cesser de payer consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 75 crédits (7,50 $US), car RAD recrée le projet et les services partagés avant LibreChat. La suppression ne fait faire des économies que si LibreChat devait autrement rester inutilisé pendant environ six jours ou plus dans votre propre projet (environ 1,52 $US par jour), ou environ deux jours ou plus dans un projet géré par RAD (34 crédits par jour).
- **Supprimer tout ce que LibreChat utilise.** La majeure partie du coût d'exécution provient généralement de la VM de fichiers/cache partagée. Elle ne s'arrête que lorsque plus rien d'autre dans le projet ne l'utilise, de sorte que supprimer LibreChat alors qu'un autre élément partage le projet n'économise que la partie compute propre à LibreChat.
- **Conservez d'abord vos données.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session LibreChat pour une classe. Chaque participant obtient LibreChat dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque emplacement à l'avance, soit chaque participant paie pour le sien. Tout est supprimé à la fin de la session, et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute LibreChat pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille s'épuise, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin de la mission, le partenaire transmet le projet et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix publics Google Cloud issus de l'API Cloud Billing Catalog ; frais RAD et estimation journalière de 21 crédits sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de récupération de 30 jours et ce qui concerne les objets Cloud Storage sans suppression douce. Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

LibreChat s'exécute en tant que conteneur Node.js sur Cloud Run v2. Le déploiement assemble un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Service Node.js, 2 vCPU / 2 Gio par défaut, autoscaling basé sur les requêtes |
| Base de données | MongoDB (sidecar `mongo:7` intégré au pod par défaut) | Cloud SQL n'est pas utilisé ; un MongoDB personnel est possible ; Firestore ne l'est pas |
| Fichiers importés | Disque partagé (NFS) | Dans le dossier `librechat-files` ; le bucket `uploads` est créé mais n'est pas utilisé par LibreChat |
| Secrets | Secret Manager | Clés JWT, clés de chiffrement des identifiants et URI MongoDB générés automatiquement |
| Cache & sessions | Redis (optionnel) | Requis pour les déploiements multi-instances afin de maintenir la cohérence des sessions |
| Ingress | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut, équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Pas de Cloud SQL.** LibreChat utilise MongoDB. Par défaut `mongodb_uri` pointe vers un **sidecar `mongo:7` intégré au pod** (`mongodb://127.0.0.1:27017/LibreChat`), ajouté en tant qu'entrée `additional_containers` dans le même service Cloud Run, avec son répertoire de données sur le volume NFS partagé (`/data/db`). LibreChat ne fonctionne **pas** avec Firestore, dont l'interface MongoDB ne répond pas aux commandes envoyées par LibreChat lors de son démarrage. Un paramètre `mongodb_uri` vide indique Firestore, le module le refuse donc avant de créer quoi que ce soit.
- **Le sidecar MongoDB fait du service un singleton.** Étant donné que ses données résident sur NFS à un chemin unique, `min_instance_count = max_instance_count = 1` par défaut. Pointez vers un MongoDB externe (Atlas ou auto-hébergé) pour dépasser une seule instance.
- **Une base de données Firestore provenant d'une version antérieure n'est jamais supprimée.** Avant que cette option ne soit désactivée, le module en créait une lorsque `mongodb_uri` était vide. La suppression du site la laisse dans le projet : supprimez-la vous-même si elle s'y trouve et qu'elle est vide.
- **Les secrets JWT et d'identifiants sont générés automatiquement** lors du premier déploiement et stockés dans Secret Manager. La rotation de `CREDS_KEY` ou de `CREDS_IV` après que les utilisateurs ont enregistré des identifiants de fournisseurs d'IA rend tous les identifiants stockés indéchiffrables.
- **Le passage à l'échelle à zéro (scale-to-zero) est désactivé par défaut** (`min_instance_count = 1`). Les démarrages à froid de LibreChat peuvent prendre 15 à 30 secondes en raison de la connexion MongoDB et du chargement des ressources.
- **Redis est désactivé par défaut.** Activez-le pour tout déploiement comptant plus d'une instance : sans Redis, l'état des sessions est isolé par instance et les utilisateurs perdent leur session lors des événements de passage à l'échelle.
- **Le délai d'attente (timeout) est défini par défaut à 600 secondes.** Les réponses d'IA de longue durée transmises via le streaming SSE nécessitent un délai d'attente généreux.
- **`max_instance_count` est défini par défaut à `1`** dans la variante Cloud Run. Le déploiement par défaut intègre un sidecar MongoDB dont le répertoire de données réside sur un unique volume NFS partagé ; plusieurs instances écrivant dans le même répertoire de données peuvent provoquer des corruptions. Lorsque vous pointez vers un MongoDB externe, augmentez cette limite sans restriction.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms des services et des ressources sont indiqués dans
les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service LibreChat {#a-cloud-run--the-librechat-service}

LibreChat s'exécute en tant que service Cloud Run v2 qui effectue un passage à l'échelle automatique (autoscaling) en fonction de la charge de requêtes, entre les nombres minimal et maximal d'instances. Chaque déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour des déploiements en douceur (rollouts).

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence,
l'environnement d'exécution et la répartition du trafic.

### B. MongoDB — the LibreChat database {#b-mongodb--the-librechat-database}

LibreChat stocke tout l'historique des discussions, les comptes utilisateurs et la configuration dans MongoDB. Par défaut, un conteneur officiel `mongo:7` s'exécute en tant que **sidecar intégré au pod** dans le même service Cloud Run (`additional_containers`), accessible par le conteneur principal à l'adresse `127.0.0.1:27017`, avec son répertoire de données (`/data/db`) sur le volume NFS partagé. Vous pouvez également pointer `mongodb_uri` vers MongoDB Atlas ou toute instance MongoDB auto-hébergée accessible depuis le VPC.

- **Console :** Cloud Run → le détail de la révision du service affiche le conteneur sidecar `mongo`.
- **CLI :**
  ```bash
  # Inspect the sidecar and its NFS-backed data directory:
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION" --format=json | jq '.spec.template.spec.containers'
  ```

Récupérez l'URI MongoDB dans Secret Manager pour vérifier la connectivité :

```bash
gcloud secrets list --project "$PROJECT" --filter="name~mongo-uri"
gcloud secrets versions access latest --secret=<mongo-uri-secret> --project "$PROJECT"
```

### C. Fichiers téléversés {#c-uploaded-files}

Les images et les documents importés par les utilisateurs sont conservés sur le disque partagé, dans le dossier `librechat-files` (`enable_nfs = true`, par défaut). Ils survivent aux redémarrages et aux mises à jour. Avec `enable_nfs = false`, ils restent à l'intérieur du conteneur et sont perdus lors de son prochain redémarrage.

Les fichiers importés avant cette version n'étaient conservés qu'à l'intérieur du conteneur. La première mise à jour les supprime, comme le faisait chaque redémarrage auparavant ; les discussions sont conservées. Sur Cloud Run, il n'y a aucun moyen de les sauvegarder.

Le module crée également un bucket Cloud Storage avec le suffixe `uploads`. LibreChat ne l'utilise pas.

### D. Secret Manager — auto-generated application secrets {#d-secret-manager--auto-generated-application-secrets}

LibreChat requiert plusieurs secrets cryptographiques générés automatiquement lors du premier déploiement et jamais exposés en texte clair.

| Suffixe du secret | Variable d'environnement | Objectif |
|---|---|---|
| `creds-key` | `CREDS_KEY` | Clé AES-GCM hexadécimale de 32 octets pour les identifiants de fournisseurs enregistrés |
| `creds-iv` | `CREDS_IV` | IV AES-GCM hexadécimal de 16 octets — associé à `CREDS_KEY` |
| `jwt-secret` | `JWT_SECRET` | Signe les jetons d'accès utilisateur |
| `jwt-refresh-secret` | `JWT_REFRESH_SECRET` | Signe les jetons d'actualisation de longue durée |
| `mongo-uri` | `MONGO_URI` | Chaîne de connexion MongoDB |

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### E. Cache Redis (optionnel) {#e-redis-cache-optional}

Redis prend en charge la gestion des sessions de LibreChat et la mise en file d'attente des messages en temps réel. Il est requis lorsqu'plus d'une instance est en cours d'exécution — sans lui, chaque instance possède un état de session en mémoire isolé et les utilisateurs perdent leur session lors des événements de passage à l'échelle.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  ```

### F. Réseau et ingress {#f-networking--ingress}

Le service est accessible via son URL `run.app` par défaut. Un équilibreur de charge HTTPS externe doté d'un domaine personnalisé, de Cloud CDN et de Cloud Armor peut être superposé ; les paramètres d'entrée (ingress) et de sortie VPC contrôlent la connectivité.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les logs des conteneurs affluent vers Cloud Logging ; les métriques Cloud Run affluent vers Cloud Monitoring, avec des tests de disponibilité (uptime checks) et des politiques d'alerte facultatifs.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application LibreChat {#3-librechat-application-behaviour}

- **Aucun job de migration de base de données.** LibreChat migre automatiquement son schéma MongoDB au premier démarrage ; aucun job d'initialisation séparé n'est nécessaire.
- **Sidecar MongoDB intégré au pod par défaut.** `mongodb_uri` est défini par défaut à `mongodb://127.0.0.1:27017/LibreChat`, pointant vers un conteneur officiel `mongo:7` ajouté en tant qu'entrée `additional_containers` dans le même service Cloud Run ; son répertoire de données réside sur le volume NFS partagé, c'est pourquoi le service est configuré par défaut en tant que singleton `min = max = 1`.
- **Pas de Firestore.** Un `mongodb_uri` vide est refusé avec un message : LibreChat ne démarre pas sur Firestore.
- **Clés d'API des fournisseurs d'IA.** LibreChat se connecte aux API des fournisseurs d'IA (OpenAI, Anthropic, etc.) au moment de la requête. Injectez les clés des fournisseurs via `secret_environment_variables`, qui référence des secrets Secret Manager préexistants. Ne transmettez pas les clés en tant que `environment_variables` en clair — elles apparaîtraient dans les métadonnées de révision Cloud Run et dans les logs d'audit GCP.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent toutes deux `/` (la racine de LibreChat), qui renvoie le code HTTP 200 une fois que l'application est entièrement initialisée et connectée à MongoDB. La sonde de démarrage dispose d'un seuil d'échec généreux pour permettre l'établissement de la connexion MongoDB lors du premier démarrage.
- **Continuité SSE et WebSocket.** LibreChat utilise les Server-Sent Events (SSE) pour le streaming des réponses d'IA. Assurez-vous que `timeout_seconds` est défini à une valeur suffisamment élevée (600 s par défaut) pour éviter de tronquer les réponses d'IA longues en milieu de flux.
- **L'administrateur est créé avant que le site ne soit public.** Sur un site ne comportant aucun compte, le script de démarrage crée `admin_email` (par défaut `admin@example.com`) en tant qu'administrateur, avec le mot de passe généré issu du secret Secret Manager se terminant par `-admin-password`. LibreChat ne modifie un mot de passe que par e-mail, par conséquent, sans paramètres SMTP, protégez l'accès à ce secret. Si les comptes ne peuvent pas être lus, rien n'est modifié et le site ne démarre pas.
- **Les inscriptions sont fermées sur un nouveau site.** Un site existant conserve son paramètre : définissez `registration = "closed"` sur celui-ci et vérifiez ses comptes pour détecter les tiers non autorisés, en commençant par les administrateurs. Pour permettre aux utilisateurs de s'inscrire, définissez `registration = "open"`. `allow_registration = false` les ferme systématiquement.
- **Variables d'environnement injectées automatiquement.** Les éléments suivants sont toujours définis par le module et n'ont pas besoin d'être fournis manuellement :

  | Variable | Valeur | Objectif |
  |---|---|---|
  | `HOST` | `0.0.0.0` | Écouter sur toutes les interfaces à l'intérieur du conteneur |
  | `NODE_ENV` | `production` | Optimisations de production |
  | `TRUST_PROXY` | `1` | Express lit `X-Forwarded-For` correctement derrière l'ingress de Cloud Run |
  | `APP_TITLE` | `var.app_title` | Titre de l'en-tête de l'interface utilisateur |
  | `DOMAIN_CLIENT` / `DOMAIN_SERVER` | URL du service | URI de redirection OAuth et liens de courriel |
  | `ALLOW_REGISTRATION` | `var.allow_registration` | Indicateur d'auto-inscription |

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques à LibreChat ou notables sont répertoriés ; tous les autres paramètres d'entrée sont hérités de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |
| `firestore_mongodb_host` | `""` | Non utilisé : LibreChat ne fonctionne pas avec Firestore. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | E-mails ayant accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `librechat` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_display_name` | `LibreChat AI Chat` | Nom convivial affiché dans la console. |
| `application_description` | _(défini)_ | Description du service. |
| `application_version` | `latest` | Tag de version de l'image LibreChat — **épinglez une version spécifique en production**. |
| `mongodb_uri` | `mongodb://127.0.0.1:27017/LibreChat` | URI de connexion MongoDB (sensible). Par défaut, utilise le sidecar `mongo:7` au sein du pod. Ne doit pas être vide. Saisissez l'adresse complète pour utiliser votre propre instance MongoDB. |
| `app_title` | `LibreChat` | Titre affiché dans l'en-tête de l'interface utilisateur de LibreChat et dans l'onglet du navigateur. |
| `registration` | `auto` | `auto` : fermé sur un nouveau site, inchangé sur un site existant ; `closed` ; `open`. |
| `admin_email` | `admin@example.com` | Premier administrateur. Utilisé une seule fois, sur un site ne comportant aucun compte. |
| `allow_registration` | `true` | `false` ferme les inscriptions, peu importe ce que dit `registration`. |
| `allow_social_login` | `false` | Activer les fournisseurs de connexion sociale OAuth. Nécessite la configuration d'une application OAuth dans `librechat.yaml`. |
| `allow_social_registration` | `null` | Autoriser la création de compte via la connexion sociale. Utilise par défaut la valeur de `allow_social_login`. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `custom` | `custom` (par défaut) ajoute le script de démarrage qui crée l'administrateur d'un nouveau site. Avec `prebuilt`, le premier visiteur qui s'inscrit devient administrateur. |
| `container_image` | `ghcr.io/danny-avila/librechat` | URI de l'image de conteneur. |
| `container_resources` | `{ cpu_limit = "2000m", memory_limit = "2Gi" }` | vCPU et mémoire par instance ; 2 vCPU / 2 Go minimum. |
| `container_port` | `3080` | Port HTTP natif de LibreChat. |
| `execution_environment` | `gen2` | Gen2 requis pour les montages NFS et GCS Fuse. |
| `timeout_seconds` | `600` | Durée maximale des requêtes ; à augmenter pour les backends LLM lents ou les réponses longues de l'IA. |
| `min_instance_count` | `1` | Instances minimales. Maintenir à ≥ 1 pour éviter les démarrages à froid (cold starts) et la coupure des flux SSE. |
| `max_instance_count` | `1` | Instances maximales. **Maintenir à `1` lors de l'utilisation du sidecar MongoDB intégré.** |
| `enable_cloudsql_volume` | `false` | **Doit rester à `false`.** LibreChat n'utilise pas Cloud SQL. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image GHCR vers Artifact Registry — évite les limites de taux (rate limits). |
| `traffic_split` | `[]` | Allocation du trafic canary / bleu-vert entre les révisions. |

### Groupe 5 — Contrôle d'accès et d'ingress {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | `all` — internet public ; `internal` — VPC uniquement ; `internal-and-cloud-load-balancing` — via l'équilibreur de charge HTTPS (HTTPS LB). |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Comment le trafic sortant est acheminé via le connecteur VPC. |
| `enable_iap` | `false` | Exiger la connexion Google via Identity-Aware Proxy. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder via IAP. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires. Les variables de base de LibreChat sont définies automatiquement. |
| `secret_environment_variables` | `{}` | Correspondance entre variable d'environnement et nom de secret dans Secret Manager. **Utilisez ceci pour les clés API des fournisseurs d'IA.** |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence de notification de rotation de Secret Manager. |

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde NFS automatisé (UTC). Le job `SERVICE-files-export` s'exécute pendant que l'application tourne et n'affecte pas la base MongoDB en cours d'exécution. Avec la base MongoDB intégrée, l'archive contient un **dump** (`helper_files/mongodb/dump.archive.gz`) ainsi que les fichiers conservés par LibreChat sur le disque partagé ; les fichiers de la base de données en direct sont exclus. Voir « La base MongoDB intégrée dans une sauvegarde » ci-dessous et [App_CloudRun](App_CloudRun.md). |
| `backup_retention_days` | `7` | Rétention ; augmenter pour la production/conformité. |

**La base MongoDB intégrée dans une sauvegarde.** La base MongoDB s'exécute à l'intérieur du site, où un job ne peut pas l'atteindre, et sur Cloud Run, elle ne dispose d'aucun temps processeur entre les requêtes ; elle ne peut donc pas non plus effectuer de dumps selon un calendrier. Le job de sauvegarde comprend par conséquent un deuxième conteneur doté de la même image MongoDB que le site. Il copie les fichiers de base de données depuis le disque partagé, qu'il a monté en lecture seule, démarre sa propre instance MongoDB sur cette copie (laquelle répare la copie à partir de son journal, comme après une coupure de courant), exécute `validate` sur chaque collection et effectue un dump à partir de celle-ci avec `mongodump`. Une copie qui ne peut pas être ouverte ou qui contient une collection invalide est refaite ; après trois tentatives, la sauvegarde échoue et aucune archive n'est enregistrée. Ce que contient la sauvegarde est ce que le site avait accepté au moment du lancement du job ; ce qui est écrit pendant l'exécution du job peut s'y trouver ou non.

- **Limite de taille : 1 Go de fichiers de base de données.** La copie réside dans la mémoire du deuxième conteneur du job, aux côtés de la base MongoDB qui la vérifie et du dump ; ce conteneur dispose de 4 Gio pour cela. Un nouveau site possède environ 300 Mo de fichiers de base de données, dont la majeure partie est constituée du journal propre à MongoDB. Lorsque les fichiers dépassent 1 Go, la sauvegarde échoue et l'indique : à cette taille, utilisez une instance MongoDB dédiée (`mongodb_uri`), qui dispose de ses propres sauvegardes.
- **Restore** (Restauration) suit les étapes d'un site sans base de données SQL dans [App_CloudRun](App_CloudRun.md) : un nouveau site, l'archive copiée dans son bucket de sauvegardes, `enable_backup_import = true`. Le job de restauration replace les fichiers, puis son deuxième conteneur démarre un MongoDB sur le dossier vide du nouveau site, charge le dump, compare le nombre de documents avec la sauvegarde et s'arrête, le tout avant le démarrage de l'application. Les comptes se trouvant dans la base de données, ce sont les mots de passe de l'**ancien** site qui s'appliquent.
- **Les clés d'API enregistrées par les utilisateurs dans LibreChat ont besoin des clés de l'ancien site.** Celles-ci sont chiffrées avec `CREDS_KEY` / `CREDS_IV`, que chaque site génère pour son propre compte et qui ne figurent pas dans une sauvegarde. Une restauration dans un site doté d'autres clés s'arrête avant de modifier quoi que ce soit et le signale ; fournissez au nouveau site ses anciennes clés lors de son premier déploiement (`restore_data_keys`, voir « Clés après une restauration » ci-dessous). Restaurées sans elles, les clés enregistrées ne peuvent pas être lues et doivent être saisies à nouveau.
- Une archive créée avant cette modification (qui contient les fichiers de la base de données en direct et aucun dump) est toujours restaurée en tant que fichiers ; le job le signale.
- Avec un MongoDB externe (`mongodb_uri` défini), le job ne comporte pas de deuxième conteneur : cette base de données ne fait pas partie de la sauvegarde.

### Groupe 8 — CI/CD et Binary Authorization {#group-8--cicd--binary-authorization}

Intégration standard App_CloudRun Cloud Build / Cloud Deploy — voir
[App_CloudRun](App_CloudRun.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Group 9 — NFS Instance {#group-9--nfs-instance}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `nfs_instance_name` / `nfs_instance_base_name` | _(set)_ | Instance NFS existante / nom de base pour une instance intégrée (inline). Parmi celles-ci, `nfs_instance_base_name` n'a aucun effet et n'apparaît pas dans le formulaire. |

### Groupe 10 — Domaine, CDN, Cloud Armor et rétention d'images {#group-10--domain-cdn-cloud-armor--image-retention}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provisionner un équilibreur de charge HTTPS global + WAF Cloud Armor. |
| `admin_ip_ranges` | `[]` | CIDR exemptés des règles WAF. |
| `application_domains` | `[]` | Noms d'hôtes personnalisés pour l'équilibreur de charge externe. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend LB. Nécessite `enable_cloud_armor = true`. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(défini)_ | Politique de nettoyage d'Artifact Registry. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provisionner des buckets GCS supplémentaires. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Buckets supplémentaires. LibreChat ne les utilise pas de lui-même. |
| `enable_nfs` | `true` | Volume Filestore partagé ; **requis par le sidecar MongoDB intégré** (stocke `/data/db`). À désactiver uniquement lors de l'utilisation d'un MongoDB externe. |
| `nfs_mount_path` | `/mnt/nfs` | Chemin de montage à l'intérieur du conteneur. |
| `gcs_volumes` | `[]` | Buckets GCS à monter via GCS Fuse. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 12 — Base de données / MongoDB {#group-12--database--mongodb}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | **Fixe — ne pas modifier.** LibreChat n'utilise pas Cloud SQL. |
| `firestore_mongodb_database` | `LibreChat` | Non utilisé : LibreChat ne fonctionne pas avec Firestore. |
| `firestore_mongodb_username` | `""` | Non utilisé : LibreChat ne fonctionne pas avec Firestore. |
| `firestore_mongodb_password` | `""` | Non utilisé : LibreChat ne fonctionne pas avec Firestore. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide — LibreChat migre automatiquement MongoDB au démarrage. Ajoutez des tâches de configuration personnalisées si nécessaire. |
| `cron_jobs` | `[]` | Jobs récurrents déclenchés par Cloud Scheduler (nettoyage des données, préchauffage du cache, etc.). |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` / `startup_probe_config` | `{ path="/", initial_delay_seconds=30, failure_threshold=10 }` | Sonde HTTP laissant le temps nécessaire à la connexion à MongoDB et au chargement des ressources. |
| `liveness_probe` / `health_check_config` | `{ path="/", initial_delay_seconds=60, failure_threshold=3 }` | Sonde de vivacité ciblant le chemin racine de LibreChat. |
| `uptime_check_config` | `{ enabled=false, path="/" }` | Test de disponibilité Cloud Monitoring ; désactivé par défaut. |
| `alert_policies` | `[]` | Politiques d'alerte métrique. |

### Groupe 21 — Redis {#group-21--redis}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Activer Redis pour la gestion des sessions. **Requis pour les déploiements multi-instances.** |
| `redis_host` | `""` | Point de terminaison Redis. Requis lorsque `enable_redis = true`. |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis facultatif (sensible). |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

**Clés après une restauration.** Une partie des données conservées par cette application est stockée sous des clés générées par ce module et conservées dans les secrets du site (la sortie `data_key_secrets` les nomme) — `CREDS_KEY` : les clés d'API que les utilisateurs ont enregistrées dans LibreChat ; `CREDS_IV` : les clés d'API que les utilisateurs ont enregistrées dans LibreChat (utilisées conjointement avec CREDS_KEY). Elles ne figurent pas dans une sauvegarde. Chaque sauvegarde consigne une empreinte de chacune d'elles, et une restauration dans un site doté d'autres clés s'arrête avant de modifier quoi que ce soit et indique la marche à suivre. Conservez les valeurs là où vous stockez les copies de vos sauvegardes (`gcloud secrets versions access latest --secret=NAME`) et transmettez-les au site dans lequel vous effectuez la restauration lors de son premier déploiement : `restore_data_keys = { CREDS_KEY = "...", CREDS_IV = "..." }`. Une clé n'est prise en compte que lors de la création du secret du site ; sur un site existant, le paramètre ne modifie rien. Détails : le guide App_CloudRun, section « Clés après une restauration ».

---

## 5. Sorties {#5-outputs}

Retourné lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région dans laquelle le service s'exécute. |
| `stage_services` | URL de service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `storage_buckets` | Buckets Cloud Storage créés (inclut le bucket des uploads). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms de tous les jobs de configuration ayant été exécutés. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | État et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et état CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (connectez-vous avec admin_email, par défaut admin@example.com). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `CREDS_KEY` / `CREDS_IV` (généré automatiquement) | défini une seule fois | Critique | Clés AES-GCM pour les identifiants de fournisseurs d'IA enregistrés. Une rotation après que des utilisateurs ont enregistré des clés détruit tous les identifiants stockés — chaque utilisateur doit saisir à nouveau ses clés d'API. |
| `mongodb_uri` | laisser la valeur par défaut (sidecar) ou définir explicitement | Critique | LibreChat nécessite MongoDB. Le sidecar `mongo:7` intégré par défaut dans le pod nécessite l'activation de NFS pour son répertoire de données ; un `mongodb_uri` vide est refusé ; une adresse erronée arrête le conteneur au démarrage et le site ne dessert aucun trafic. |
| `enable_cloudsql_volume` | `false` | Critique | Doit rester `false`. L'activation injecte un sidecar Cloud SQL Auth Proxy inutile. |
| `database_type` | `NONE` | Critique | La définition sur un moteur SQL provisionne une instance Cloud SQL inutilisée à un coût supplémentaire. |
| `secret_environment_variables` (clés d'IA) | utiliser les secrets | Critique | Les clés de fournisseurs d'IA passées en tant que `environment_variables` en clair sont visibles dans les métadonnées des révisions Cloud Run et les journaux d'audit GCP. Utilisez toujours des références Secret Manager. |
| `registration` | `closed` sur un site existant | Élevé | Sur un site existant, il reste ouvert jusqu'à ce que vous le fermiez : toute personne disposant de l'URL peut créer un compte. |
| `enable_redis` | `true` pour le multi-instance | Élevé | Sans Redis, chaque instance possède un état de session en mémoire isolé ; les utilisateurs perdent leur session lors des événements de mise à l'échelle. |
| `redis_host` | point de terminaison explicite | Élevé | Requis lorsque `enable_redis = true`. S'il est vide, LibreChat ne peut pas se connecter à Redis. |
| `max_instance_count` | `1` avec MongoDB intégré | Élevé | Plusieurs instances écrivant dans le même répertoire de données MongoDB basé sur NFS risquent de corrompre la base de données. N'augmentez cette valeur que si vous utilisez un MongoDB externe. |
| `enable_nfs` | `true` avec MongoDB intégré | Élevé | Le sidecar MongoDB intégré stocke son répertoire de données (`/data/db`) sur NFS. La désactivation de NFS supprime le stockage persistant et les données MongoDB sont perdues en cas de redémarrage. |
| `timeout_seconds` | `600` | Élevé | Le streaming SSE pour les réponses longues de l'IA peut dépasser plusieurs minutes. Un délai d'attente insuffisant tronque les réponses en cours de route. |
| `min_instance_count` | `1` | Critique | La réduction à zéro (scale-to-zero) interrompt tous les flux SSE en cours et entraîne une latence de démarrage à froid lors de la réactivation. |
| `JWT_SECRET` (généré automatiquement) | défini une seule fois | Critique | La rotation invalide simultanément toutes les sessions actives. Planifiez la rotation pendant une fenêtre de maintenance. |
| `application_version` | version épinglée (pinned release) | Moyen | `latest` peut introduire des modifications incompatibles du schéma MongoDB ou des incompatibilités d'API lors de mises à niveau imprévues. |
| `enable_iap` / `enable_cloud_armor` | activer pour la production | Moyen | Sinon, LibreChat est directement accessible depuis l'internet public et n'est protégé que par une authentification au niveau de l'application. |
| `execution_environment` | `gen2` | Critique | Les montages NFS ne sont pas pris en charge dans la gen1. Utilisez toujours la gen2 pour les déploiements nécessitant NFS. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité de service, mise à l'échelle et concurrence, trafic entrant et répartition de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_CloudRun](App_CloudRun.md)**. La configuration d'application spécifique à LibreChat partagée avec la variante GKE est décrite dans **[LibreChat_Common](LibreChat_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : LibreChat sur Cloud Run](../labs/LibreChat_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [LibreChat sur GKE Autopilot](LibreChat_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [LibreChat Common — Configuration d'application partagée](LibreChat_Common.md) — la configuration partagée par les deux cibles de déploiement.
