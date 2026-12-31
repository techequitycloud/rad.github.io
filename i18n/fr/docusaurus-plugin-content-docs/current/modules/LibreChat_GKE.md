---
title: "LibreChat sur GKE Autopilot"
description: "Documentation de configuration pour déployer LibreChat sur GKE Autopilot avec le module RAD — variables, architecture, mise en réseau et opérations."
---

<!-- translated-from: docs/modules/LibreChat_GKE.md @ cd6b5825 sha256:411833f07af1 -->

# LibreChat sur GKE Autopilot {#librechat-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/LibreChat_GKE.png" alt="LibreChat on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

LibreChat est une interface de chat IA open source comptant plus de 20 000 étoiles sur GitHub qui reproduit et étend l'expérience ChatGPT sur plus de 20 fournisseurs de LLM (OpenAI, Anthropic, Google Gemini, Mistral, Groq, Ollama, etc.). Ce module déploie LibreChat sur **GKE Autopilot** au-dessus du socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par LibreChat et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, entrée (ingress), mise à l'échelle automatique, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte LibreChat sur RAD, et comparaison {#what-librechat-costs-on-rad-and-how-that-compares}

**LibreChat sur le module GKE Autopilot de RAD coûte environ 92 $ par mois dans un projet Google Cloud dont vous êtes propriétaire, plus des frais de module uniques de 75 crédits (7,50 $).** GKE convient à un LibreChat hébergé en continu pour une organisation ; pour un coût minimal, le [module Cloud Run](LibreChat_CloudRun.md) exécute le même LibreChat pour environ 46 $ par mois. Si vous n'en avez besoin qu'occasionnellement, un projet géré par RAD peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires, ce qui ramène ces 92 $ à quelques dollars par mois. Consultez la section **Suspendre gratuitement** ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 75 crédits (7,50 $ US au prix de la recharge) | 67,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **92 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Comptabilisé par heure en crédits ; RAD publie **113 crédits par jour**, soit environ 3 390 par mois (environ 339 $ au prix de la recharge ; estimé à partir des prix publics de Google et incluant les frais de cluster) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

**Pourquoi les deux colonnes diffèrent.** Le chiffre géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ US par mois) et la fondation partagée du projet. Dans votre propre projet, le niveau gratuit de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que le chiffre du projet propre suppose. Il est estimé à partir des prix catalogue de Google, car il n'y a pas encore suffisamment d'historique GKE géré par RAD pour le mesurer, de sorte que la confirmation de déploiement ne le cite pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins sur une formule mensuelle. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas de deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 2x vCPU / 2 Gio | 72,16 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5,00 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ US |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ si c'est votre seul cluster, sinon ~73 $ |
| **Total** | **environ 92 $** |

### Comment cela se compare {#how-it-compares}

- **Il n'existe pas de SaaS LibreChat hébergé officiel** — il est conçu pour être auto-hébergé.
- **Une instance GCE e2-standard-2 (2 vCPU/8 Go, environ 49 $ US/mois)** est la comparaison autogérée de taille la plus proche pour les 2 vCPU/2 Gio du pod GKE plus le serveur de fichiers, moins les sauvegardes gérées et l'autoscaling des pods inclus par RAD.
- Les appels aux fournisseurs de LLM sont facturés séparément de l'infrastructure dans les deux cas.
- Ou consultez le [guide Cloud Run](LibreChat_CloudRun.md) pour l'option la moins coûteuse.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si LibreChat s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une seconde option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer l'entité du projet et le restaurer dans les 30 jours pour presque rien.** Cela convient beaucoup mieux à un LibreChat dont vous n'avez besoin que occasionnellement — projet de cours, démo, évaluation de courte durée — que de le faire tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas le projet immédiatement : elle le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est appliqué pendant cette attente. Contrairement à la suppression d'un seul module, cela ne détruit pas un par un les VM ou le compute propre de LibreChat — tout le projet, et tout ce qu'il contient, s'arrête simplement.
- **La restauration est une vérification, pas une reconstruction.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google de récupérer le projet et de rattacher son compte de facturation, puis vous demande d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Comme rien n'a été détruit individuellement, cette mise à jour trouve les mêmes ressources déjà présentes — c'est une vérification, pas une reconstruction, et une mise à jour ne facture jamais les frais de module à nouveau. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), donc une restauration ne coûte normalement aucun crédit.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (pas un projet que vous apportez et dont RAD ne gère que la facturation), et vous le restaurez vous-même dans les 30 jours — après cela, Google le supprime définitivement. La restauration est admise comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours dépasser le seuil du palier (100 crédits pour le palier sandbox qui convient à la plupart des utilisations d'étude et de démonstration). Google indique que la plupart des services sont de nouveau pleinement fonctionnels dans les 36 heures suivant une restauration.
- **Une vraie lacune : le bucket de sauvegarde ne survit pas.** Les sauvegardes nocturnes de LibreChat sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression douce Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé LibreChat et souhaitez conserver ce travail, copiez une sauvegarde (sur Google Drive ou dans un bucket hors du projet) avant la suppression, de la même manière que pour le workflow de redéploiement ci-dessous. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

GKE maintient au moins un pod en cours d'exécution, il ne se met donc jamais à l'échelle zéro de lui-même. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la fenêtre de 30 jours passée, la façon d'arrêter de payer est de supprimer le déploiement et de le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 75 crédits (7,50 $ US), car RAD recrée le projet et les services partagés avant LibreChat. La suppression ne fait faire des économies que si LibreChat devait autrement rester inutilisé pendant environ trois jours ou plus dans votre propre projet (environ 3,05 $ US par jour), ou environ un jour ou plus dans un projet géré par RAD (113 crédits par jour).
- **Supprimer tout ce que LibreChat utilise.** La majeure partie du coût d'exécution provient généralement de la VM de fichiers/cache partagée. Elle ne s'arrête que lorsque plus rien d'autre dans le projet ne l'utilise, de sorte que supprimer LibreChat alors qu'un autre élément partage le projet n'économise que la partie compute propre à LibreChat.
- **Conservez d'abord vos données.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session LibreChat pour une classe. Chaque participant obtient LibreChat dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque emplacement à l'avance, soit chaque participant paie pour le sien. Tout est supprimé à la fin de la session, et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute LibreChat pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille s'épuise, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin de la mission, le partenaire transmet le projet et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** prix publics de Google Cloud provenant de l'API Cloud Billing Catalog ; frais RAD et estimation journalière de 89 crédits provenant de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de récupération de 30 jours et ce qui est indiqué concernant les objets Cloud Storage sans suppression douce (soft delete). Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

LibreChat s'exécute en tant que charge de travail web Node.js. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pods Node.js, 2 vCPU / 2 Gio par défaut, mise à l'échelle horizontale automatique |
| Base de données | MongoDB (service d'assistance `mongo:7` intégré à l'espace de noms par défaut) | Cloud SQL n'est pas utilisé ; la compatibilité MongoDB de Firestore est une option alternative |
| Fichiers importés | Disque partagé (NFS) | Dans le dossier `librechat-files` ; le bucket `uploads` est créé mais n'est pas utilisé par LibreChat |
| Secrets | Secret Manager | Clés JWT, clés de chiffrement des identifiants et URI MongoDB générés automatiquement |
| Cache et sessions | Redis (optionnel) | Requis pour les déploiements à réplicas multiples afin de maintenir la cohérence des sessions |
| Ingress | Cloud Load Balancing | LoadBalancer externe, domaine personnalisé facultatif + certificat géré |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Pas de Cloud SQL.** LibreChat utilise MongoDB. `mongodb_uri` utilise par défaut `""`, mais `main.tf` substitue l'URI d'un service d'assistance `mongo:7` calculé et intégré à l'espace de noms (`mongodb://<service>-mongo.<namespace>.svc.cluster.local:27017/LibreChat`) avant même d'appeler `LibreChat_Common` — ce **service d'assistance MongoDB intégré à l'espace de noms est la base de données par défaut**, ce qui reflète le side-car intégré au pod de `LibreChat_CloudRun`. Firestore ENTERPRISE avec la compatibilité MongoDB est une **option alternative** : le provisionnement automatique de `LibreChat_Common` ne se déclenche que lorsqu'il reçoit un `mongodb_uri` véritablement vide et un `firestore_mongodb_host` vide, une combinaison que la configuration par défaut de ce module ne produit jamais. Définissez `mongodb_uri` explicitement (sur un hôte MongoDB externe, Atlas ou Firestore) pour quitter le service d'assistance par défaut.
- **Le service d'assistance MongoDB par défaut requiert NFS.** Son répertoire de données `/data/db` est monté à partir du volume Filestore (NFS) partagé, de sorte que `enable_nfs` utilise `true` par défaut. Laissez cette option active sauf si vous remplacez `mongodb_uri` par une instance MongoDB externe — sans NFS, le service d'assistance n'a aucun volume à monter et LibreChat tourne en boucle de plantage (crash-loop).
- **Une base de données Firestore (lorsqu'elle est activée) n'est jamais supprimée lors de la destruction.** La base de données est conservée pour éviter toute perte de données ; supprimez-la manuellement si vous n'en avez plus besoin.
- **Les secrets JWT et d'identifiants sont générés automatiquement** lors du premier déploiement et stockés dans Secret Manager. La rotation de `CREDS_KEY` ou de `CREDS_IV` après que les utilisateurs ont enregistré des identifiants de fournisseurs d'IA rend tous les identifiants stockés indéchiffrables.
- **Redis est désactivé par défaut.** Activez-le pour tout déploiement comportant plus d'un réplica — sans Redis, l'état des sessions est isolé par pod et les utilisateurs perdent leurs sessions lors des redémarrages de pods.
- **L'affinité de session est `ClientIP`.** LibreChat utilise des connexions WebSocket ; le routage persistant (sticky routing) maintient le trafic d'un utilisateur sur le même pod.
- **Le délai d'attente (timeout) est défini par défaut à 600 secondes.** Les réponses d'IA de longue durée transmises via le streaming SSE nécessitent un délai d'attente généreux.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définies. L'espace de noms et les autres identifiants sont indiqués dans la section [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail LibreChat {#a-gke-autopilot--the-librechat-workload}

Les pods LibreChat sont planifiés sur Autopilot, qui facture le processeur et la mémoire réellement demandés par les pods. L'autoscaling horizontal des pods (Horizontal Pod Autoscaling) dimensionne le déploiement entre les nombres de réplicas minimal et maximal.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail LibreChat pour voir les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche l'adresse IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail (Deployment ou StatefulSet) sont gérés.

### B. Service d'assistance MongoDB intégré à l'espace de noms — la base de données LibreChat {#b-in-namespace-mongodb-helper--the-librechat-database}

LibreChat stocke tout l'historique des discussions, les comptes utilisateurs et la configuration dans MongoDB. Par défaut, le bloc `librechat_additional_services` de `main.tf` exécute l'image officielle `mongo:7` en tant que service d'assistance singleton (`min=max=1`) intégré à l'espace de noms `Deployment`+`Service`, accessible via le DNS du cluster à l'adresse `<service>-mongo.<namespace>.svc.cluster.local:27017`. Cela reflète le side-car `mongo:7` intégré au pod de `LibreChat_CloudRun`, mais sur GKE, le service d'assistance est une charge de travail distincte plutôt qu'un conteneur dans le même pod — car LibreChat est conçu autour de MongoDB standard et que l'API compatible Mongo de Firestore supprime les commandes de démarrage de LibreChat. Le répertoire de données du service d'assistance (`/data/db`) est monté à partir du volume Filestore (NFS) partagé ; le nombre de réplicas singleton évite les problèmes de verrouillage de fichiers multi-écrivains que MongoDB rencontre sur NFS. `mongodb_uri` (par défaut `""`) est résolu automatiquement vers l'URI de ce service d'assistance — définissez-le explicitement pour le remplacer par MongoDB Atlas ou toute instance MongoDB autogérée accessible depuis le VPC.

Vous pouvez également effacer la configuration effective pour opter pour une **base de données Firestore ENTERPRISE avec compatibilité MongoDB** — cela ne se produit que lorsque `LibreChat_Common` lui-même reçoit un `mongodb_uri` vide et un `firestore_mongodb_host` vide, ce qui nécessite de remplacer le câblage par défaut de ce module (le wrapper `librechat.tf` substitue toujours l'URI du service d'assistance lorsque `var.mongodb_uri == ""`).

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → le déploiement `<service>-mongo` affiche le pod, les journaux et les événements du service d'assistance. Firestore → sélectionnez la base de données (uniquement lorsque le mode Firestore est utilisé ; l'ID correspond à `firestore_mongodb_database`, par défaut : `LibreChat`).
- **CLI :**
  ```bash
  # Inspect the default MongoDB helper and its NFS-backed data directory:
  kubectl get pods,svc -n "$NAMESPACE" -l component=mongo
  kubectl logs -n "$NAMESPACE" deploy/<service-name>-mongo --tail=100

  # If using Firestore mode instead (opt-in only):
  gcloud firestore databases list --project "$PROJECT"
  gcloud firestore databases describe LibreChat --project "$PROJECT"
  ```

Récupérez l'URI MongoDB résolu depuis Secret Manager pour vérifier la connectivité :

```bash
gcloud secrets list --project "$PROJECT" --filter="name~mongo-uri"
gcloud secrets versions access latest --secret=<mongo-uri-secret> --project "$PROJECT"
```

### C. Fichiers téléversés {#c-uploaded-files}

Les images et les documents importés par les utilisateurs sont conservés sur le disque partagé, dans le dossier `librechat-files` (`enable_nfs = true`, par défaut). Ils survivent aux redémarrages et aux mises à jour. Avec `enable_nfs = false`, ils restent à l'intérieur du conteneur et sont perdus lors de son prochain redémarrage.

Les fichiers importés avant cette version étaient conservés uniquement à l'intérieur du conteneur. La première mise à jour les supprime, comme le faisait chaque redémarrage auparavant ; les discussions sont conservées. Pour conserver ceux qui s'y trouvent encore, copiez-les sur le disque partagé pendant que l'ancienne version s'exécute, puis mettez à jour :

```bash
kubectl -n <service> exec deploy/<service> -- sh -c 'umask 000; T=/mnt/nfs/librechat-files; mkdir -p $T
  for d in /app/client/public/images /app/uploads; do [ -d $d ] && cp -R $d $T/; done; find $T -user $(id -u) -exec chmod a+rwX {} +'
```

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

Voir [App_GKE](App_GKE.md) pour l'intégration et la rotation de Secret Store CSI.

### E. Cache Redis (optionnel) {#e-redis-cache-optional}

Redis prend en charge la gestion des sessions de LibreChat et la mise en file d'attente des messages en temps réel. Il est requis lorsqu'plus d'un réplica de pod est en cours d'exécution — sans lui, chaque pod dispose d'un état de session en mémoire isolé et les utilisateurs perdent leurs sessions lorsque les requêtes sont acheminées vers un autre pod.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  # From inside the cluster:
  kubectl run redis-check --rm -it --image=redis --restart=Never -- redis-cli -h <redis-host> ping
  ```

### F. Réseau et ingress {#f-networking--ingress}

Par défaut, la charge de travail est exposée par le biais d'une adresse IP externe Cloud Load Balancing. Un domaine personnalisé doté d'un certificat géré par Google peut être activé, et une adresse IP statique peut être réservée afin que l'adresse survive aux redéploiements.

- **Console :** Services réseau → Équilibrage de charge ; Réseau VPC → Adresses IP.
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails des adresses IP statiques.

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

La sortie standard (stdout/stderr) des pods est acheminée vers Cloud Logging ; les métriques GKE sont acheminées vers Cloud Monitoring. Des tests de disponibilité et des stratégies d'alerte optionnels sont disponibles.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud logging read \
    'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application LibreChat {#3-librechat-application-behaviour}

- **Aucun job de migration de base de données.** LibreChat migre automatiquement son schéma MongoDB au premier démarrage ; aucun job d'initialisation séparé n'est nécessaire.
- **Helper in-namespace `mongo:7` par défaut, et non Firestore.** `mongodb_uri` utilise par défaut `""`,
  mais `main.tf` remplace cette valeur par l'URI d'un service d'assistance `mongo:7` calculé au sein de l'espace de noms avant même d'appeler `LibreChat_Common` — voir §1 et §2.B. Le provisionnement automatique de Firestore ENTERPRISE (découverte ou création, plus provisionnement automatique d'utilisateurs SCRAM) constitue une alternative facultative activée uniquement lorsque la valeur effective de `mongodb_uri` passée à `LibreChat_Common` est vide, ce qui nécessite de remplacer le câblage par défaut de ce module. En mode Firestore, la base de données n'est jamais détruite avec le module.
- **Clés d'API des fournisseurs d'IA.** LibreChat se connecte lui-même aux API des fournisseurs d'IA au moment des requêtes.
  Injectez les clés des fournisseurs (OpenAI, Anthropic, etc.) via `secret_environment_variables`, qui
  référence des secrets préexistants de Secret Manager. Ne transmettez pas les clés en clair dans `environment_variables`
  — elles apparaîtraient dans les spécifications des pods visibles via `kubectl describe pod`.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent toutes deux `/` (la racine de LibreChat), qui renvoie le code HTTP 200 une fois que l'application est entièrement initialisée et connectée à MongoDB. La sonde de démarrage dispose d'un seuil d'échec généreux pour permettre l'établissement de la connexion MongoDB lors du premier démarrage.
- **Continuité des WebSockets et du SSE.** LibreChat utilise des Server-Sent Events (SSE) pour diffuser les réponses d'IA en continu et des WebSockets pour les mises à jour en temps réel. L'affinité de session (`ClientIP`) maintient la connexion d'un utilisateur sur le même pod. Assurez-vous que `timeout_seconds` est défini à une valeur suffisamment élevée (600 s par défaut) pour éviter d'interrompre les longues réponses d'IA en cours de diffusion.
- **L'administrateur est créé avant que le site ne soit public.** Sur un site ne comportant aucun compte, le script de démarrage crée `admin_email` (par défaut `admin@example.com`) en tant qu'administrateur, avec le mot de passe généré issu du secret Secret Manager se terminant par `-admin-password`. LibreChat ne modifie un mot de passe que par e-mail, par conséquent, sans paramètres SMTP, protégez l'accès à ce secret. Si les comptes ne peuvent pas être lus, rien n'est modifié et le site ne démarre pas.
- **Les inscriptions sont fermées sur un nouveau site.** Un site existant conserve son paramètre : définissez `registration = "closed"` sur celui-ci et vérifiez ses comptes pour détecter les tiers non autorisés, en commençant par les administrateurs. Pour permettre aux utilisateurs de s'inscrire, définissez `registration = "open"`. `allow_registration = false` les ferme systématiquement.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement de la même manière que sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour LibreChat sont listés ; tous les autres paramètres sont hérités de [App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standards.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |
| `firestore_mongodb_host` | `""` | Hôte de l'endpoint Firestore MongoDB (surcharge manuelle). Laissez vide pour la découverte automatique. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | E-mails ayant accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources pour le suivi des coûts/propriétés. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `librechat` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_display_name` | `LibreChat AI Chat` | Nom convivial affiché dans la console. |
| `application_description` | _(défini)_ | Annotation de description de la charge de travail. |
| `application_version` | `latest` | Tag de version de l'image LibreChat — **épinglez une version spécifique en production**. |
| `mongodb_uri` | `""` | URI de connexion MongoDB (sensible). Conservez la valeur par défaut `""` pour utiliser le service d'assistance `mongo:7` intégré à l'espace de noms que `main.tf` calcule automatiquement — le provisionnement automatique Firestore est un parcours facultatif distinct (voir §2.B), et non le résultat du fait de laisser ce champ vide. |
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
| `container_resources` | `{ cpu_limit = "2000m", memory_limit = "2Gi" }` | CPU et mémoire par pod ; 2 vCPU / 2 Go minimum. |
| `container_port` | `3080` | Port HTTP natif de LibreChat. |
| `min_instance_count` | `1` | Réplicas minimum. Maintenez ≥ 1 pour éviter les démarrages à froid et la perte de flux SSE. |
| `max_instance_count` | `5` | Réplicas maximum (limite HPA). |
| `timeout_seconds` | `600` | Délai d'attente des requêtes (timeout) ; augmentez cette valeur pour les backends LLM lents ou les longues réponses d'IA. |
| `enable_cloudsql_volume` | `false` | **Doit rester à `false`.** LibreChat n'utilise pas Cloud SQL. |
| `enable_vertical_pod_autoscaling` | `false` | Laisser Autopilot ajuster automatiquement les requêtes de ressources. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image GHCR vers Artifact Registry — évite les limites de taux (rate limits). |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires. Les variables de base de LibreChat sont définies automatiquement. |
| `secret_environment_variables` | `{}` | Correspondance entre variable d'environnement et nom de secret dans Secret Manager. **Utilisez ceci pour les clés API des fournisseurs d'IA.** |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence de notification de rotation de Secret Manager. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Comment le service Kubernetes est exposé. |
| `session_affinity` | `ClientIP` | Routage persistant (sticky routing) pour la continuité des WebSockets et du SSE. |
| `workload_type` | `null` | Se résout automatiquement en `StatefulSet` lorsque le stockage par réplica (pod) est activé. |
| `network_tags` | `['nfsserver']` | Tags des nœuds/réplicas (pods) ; `nfsserver` est requis pour la connectivité NFS. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les tags de ses machines. |
| `termination_grace_period_seconds` | `60` | Secondes à attendre après un signal SIGTERM avant une interruption forcée ; augmentez cette valeur pour les requêtes d'IA en cours (in-flight). |

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Activer les PVC par pod. Sélectionne automatiquement `StatefulSet`. |
| `stateful_pvc_size` | `10Gi` | Taille de stockage pour chaque PVC. |
| `stateful_pvc_mount_path` | `/data` | Chemin du conteneur pour le PVC. |
| `stateful_pvc_storage_class` | `standard-rwo` | Kubernetes StorageClass pour les PVC. |

### Groupe 8 — Quota de ressources {#group-8--resource-quota}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_resource_quota` | `false` | Plafonner les comptes de CPU/mémoire/objets de l'espace de noms. |
| `quota_memory_requests` / `quota_memory_limits` | `""` | **Doit utiliser des unités binaires (`4Gi`, `8192Mi`)** — les entiers nus sont lus comme des octets et bloquent toute planification. |

### Groupe 9 — Politiques de fiabilité {#group-9--reliability-policies}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `false` | Créer un objet PodDisruptionBudget (désactivé par défaut car le nombre maximal de réplicas est de 1 pod par défaut). |
| `pdb_min_available` | `1` | Augmenter `min_instance_count` au-dessus de 1 si vous avez besoin d'une marge d'éviction. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe_config` | `{ path="/", initial_delay_seconds=30, failure_threshold=12 }` | Sonde HTTP laissant le temps nécessaire à la connexion MongoDB et au chargement des ressources. |
| `health_check_config` | `{ path="/", initial_delay_seconds=60, failure_threshold=3 }` | Sonde de vivacité ciblant le chemin racine de LibreChat. |
| `uptime_check_config` | disabled, `/` | Test de disponibilité (uptime check) Cloud Monitoring facultatif. |
| `alert_policies` | `[]` | Politiques d'alerte métrique facultatives. |

### Groupe 11 — Jobs et tâches planifiées {#group-11--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide — LibreChat migre automatiquement MongoDB au démarrage. Ajoutez des tâches de configuration personnalisées si nécessaire. |
| `cron_jobs` | `[]` | Kubernetes CronJobs planifiés pour les tâches périodiques (nettoyage des données, préchauffage du cache, etc.). |

### Groupe 12 — CI/CD et intégration GitHub {#group-12--cicd--github-integration}

Intégration standard App_GKE Cloud Build / Cloud Deploy — voir
[App_GKE](App_GKE.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Provisionner un volume NFS Filestore partagé entre tous les réplicas. Requis par le service d'assistance MongoDB par défaut. |
| `nfs_mount_path` | `/mnt/nfs` | Chemin de montage à l'intérieur du conteneur. |

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provisionner des buckets GCS supplémentaires. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Buckets supplémentaires. LibreChat ne les utilise pas de lui-même. |
| `gcs_volumes` | `[]` | Buckets GCS à monter via le pilote CSI GCS Fuse. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(défini)_ | Politique de nettoyage d'Artifact Registry. |

### Groupe 15 — Redis {#group-15--redis}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Activer Redis pour la gestion des sessions. **Requis pour les déploiements à plusieurs réplicas.** |
| `redis_host` | `""` | Point de terminaison Redis. Requis lorsque `enable_redis = true`. |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis facultatif (sensible). |

### Groupe 16 — Base de données / MongoDB {#group-16--database--mongodb}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | **Fixe — ne pas modifier.** LibreChat n'utilise pas Cloud SQL. |
| `firestore_mongodb_database` | `LibreChat` | ID de base de données Firestore / nom de base de données MongoDB. |
| `firestore_mongodb_username` | `""` | Nom d'utilisateur SCRAM pour l'authentification Firestore. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le module crée l'utilisateur de la base de données. |
| `firestore_mongodb_password` | `""` | Mot de passe SCRAM (sensible). Généré automatiquement s'il n'est pas défini. |

### Groupe 17 — Sauvegarde et maintenance {#group-17--backup--maintenance}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Expression Cron (UTC) du CronJob `SERVICE-files-export`. Il s'exécute pendant que LibreChat et MongoDB fonctionnent et n'affecte ni ne redémarre aucun des deux. Avec la base MongoDB intégrée, l'archive (`backups/backup-<time>.tar.gz`) contient un **dump** (`helper_files/mongodb/dump.archive.gz`) ainsi que les fichiers que LibreChat conserve sur le disque partagé ; les fichiers de la base de données en direct en sont exclus. Les buckets sont copiés vers `files/<bucket>/`. Voir "La base MongoDB intégrée dans une sauvegarde" ci-dessous et [App_GKE](App_GKE.md), Group 17. |
| `backup_retention_days` | `7` | Nombre de jours pendant lesquels le job de sauvegarde conserve ses archives (les plus anciennes sont supprimées une fois qu'une nouvelle est terminée ; les trois plus récentes sont conservées) ; augmentez cette valeur à 30–90 pour la production ou la conformité. |

**La base MongoDB intégrée dans une sauvegarde.** MongoDB constitue une charge de travail à part entière aux côtés de LibreChat (`SERVICE-mongo`), et ses fichiers résident dans le dossier du site sur le disque partagé. Le job de sauvegarde comporte par conséquent un second conteneur, `helper`, doté de la même image MongoDB que le site. Il copie les fichiers de base de données depuis le disque partagé, démarre sa propre instance MongoDB sur cette copie (laquelle répare la copie à partir de son journal, comme après une coupure de courant), exécute `validate` sur chaque collection et effectue un dump de ces dernières à l'aide de `mongodump`. Une copie qui ne peut pas être ouverte, ou dont une collection n'est pas valide, est refaite ; après trois tentatives, la sauvegarde échoue et aucune archive n'est enregistrée. Ce que contient la sauvegarde correspond à l'état accepté par le site au moment du lancement du job ; ce qui est écrit pendant l'exécution du job peut s'y trouver ou non.

- **Ce que contient l'archive :** `helper_files/mongodb/dump.archive.gz` et `contents.txt`, ainsi que les fichiers que LibreChat conserve lui-même (`librechat-files/`). Les fichiers de la base de données en direct ne sont pas inclus.
- **Limite de taille : 1 Go de fichiers de base de données** (1024 Mo). La copie réside sur le disque du nœud et non en mémoire comme sur Cloud Run ; le service d'assistance demande 3 Gio de stockage éphémère à cet effet. Un nouveau site dispose d'environ 300 Mo de fichiers de base de données, dont la majeure partie est constituée du propre journal de MongoDB. Lorsque la taille des fichiers dépasse la limite, la sauvegarde échoue et l'indique : dans ce cas, utilisez votre propre instance MongoDB (`mongodb_uri`), qui dispose de ses propres sauvegardes.
- **Restore** se fait dans un nouveau site. Déployez-le avec `deploy_application = false` ; copiez
  `backups/backup-<time>.tar.gz` dans son bucket de sauvegardes ; définissez `deploy_application = true`,
  `enable_backup_import = true` et `backup_file = "backups/backup-<time>.tar.gz"` ; faites un apply. Un job
  `SERVICE-files-import` (deux conteneurs, `files-import` et `helper`) s'exécute avant que la charge de travail
  MongoDB et LibreChat ne soient créés ; les deux ne sont créés qu'une fois qu'il s'est terminé avec succès. Il décompresse les
  fichiers dans le dossier vide, démarre un MongoDB sur le dossier, charge le dump, compare le nombre
  de collections et de documents avec la sauvegarde et arrête proprement le serveur. Ensuite, MongoDB et
  LibreChat démarrent dessus. Le job s'exécute une fois par sauvegarde (une note dans le bucket des sauvegardes) ; un apply ultérieur
  ne le relance pas.
- **Les comptes après une restauration sont ceux de la sauvegarde.** Les utilisateurs se connectent avec les mots de passe de l'**ancien** site ; le mot de passe administrateur dans le secret du nouveau site ne permet pas de se connecter.
- **Les clés d'API enregistrées par les utilisateurs dans LibreChat ont besoin des clés de l'ancien site.** Celles-ci sont chiffrées avec `CREDS_KEY` / `CREDS_IV`, que chaque site génère pour son propre compte et qui ne figurent pas dans une sauvegarde. Une restauration dans un site doté d'autres clés s'arrête avant de modifier quoi que ce soit et le signale ; fournissez au nouveau site ses anciennes clés lors de son premier déploiement (`restore_data_keys`, voir « Clés après une restauration » ci-dessous). Restaurées sans elles, les clés enregistrées ne peuvent pas être lues et doivent être saisies à nouveau.
- Une archive réalisée avant cela (qui contient les fichiers de la base de données en direct et aucun dump) est toujours restaurée, en tant que fichiers. Le job indique « WARNING: this backup holds nothing for the helper container ... The files were restored as they were read from the disk », et MongoDB les répare à son démarrage, comme après une coupure de courant.
- Avec votre propre MongoDB (`mongodb_uri` défini), le job n'a pas de deuxième conteneur : la sauvegarde ne
  contient alors que les fichiers de LibreChat, et c'est à vous de sauvegarder la base de données.
- Avant cette modification, l'archive contenait les fichiers en direct du MongoDB en cours d'exécution, et une restauration par le
  module était refusée (« already holds files »), car MongoDB démarrait avec l'application et écrivait
  dans le dossier en premier.

*Observé en direct le 26 décembre 2026.* Un site existant mis à jour vers ce code a conservé tous ses enregistrements
par la suite (3 presets sur 3, 51 sur 51, l'image importée). Une exécution de sauvegarde a pris 36 secondes : « MongoDB
files: 303 MB », « dump made from a copy that was opened and checked: 38 collections, 110 documents,
all valid » ; l'archive faisait 77 869 octets avec 13 entrées et aucun fichier de base de données en direct ; aucun pod n'a redémarré. Une restauration dans un nouveau site : le job a pris 61 secondes, « Files and folders restored: 7 of 7 »,
« In the backup: collections 38, documents 110. Loaded: collections 38, documents 110 », « MongoDB dump
loaded and the server stopped cleanly » ; MongoDB a démarré 6 secondes après la fin du job et LibreChat
14 secondes après. Une archive de l'ancien type restaurée par le même job : « 294 of 294 », l'ancien
mot de passe permet la connexion, 3 presets sur 3. Connu et inchangé : après le remplacement d'un pod, la passerelle renvoie
503 pendant environ une minute.

### Groupe 18 — Scripts SQL personnalisés {#group-18--custom-sql-scripts}

Non applicable — LibreChat n'utilise pas Cloud SQL. Voir [App_GKE](App_GKE.md) pour
les mécanismes partagés.

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionner la passerelle Kubernetes pour des noms d'hôte personnalisés + un certificat géré. |
| `application_domains` | `[]` | Noms d'hôtes à servir. |
| `reserve_static_ip` | `true` | IP externe stable sur les redéploiements. |

### Groupe 20 — Identity-Aware Proxy (IAP) {#group-20--identity-aware-proxy-iap}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Exiger une connexion Google devant LibreChat. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Requis lorsque IAP est activé (sensible). |
| `iap_support_email` | `""` | Affiché sur l'écran de consentement OAuth. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

> Une personne autorisée à accéder à une application protégée par IAP réussit également la connexion Google des autres applications protégées par IAP dans le même projet :
> n'en prévoyez qu'une par projet, ou les mêmes personnes pour toutes. Plus de détails dans [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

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

**Clés après une restauration.** Une partie de ce que cette application conserve est stockée sous des clés que ce module génère et conserve dans les secrets du site (la sortie `data_key_secrets` les nomme) — `CREDS_KEY` : les clés API que les utilisateurs ont enregistrées dans LibreChat ; `CREDS_IV` : les clés API que les utilisateurs ont enregistrées dans LibreChat (utilisées conjointement avec CREDS_KEY). Elles ne se trouvent pas dans une sauvegarde. Chaque sauvegarde consigne l'empreinte de chacune d'elles, et une restauration dans un site possédant d'autres clés s'arrête avant de modifier quoi que ce soit et indique la marche à suivre. Conservez les valeurs là où vous gardez des copies de vos sauvegardes (`gcloud secrets versions access latest --secret=NAME`) et fournissez-les au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { CREDS_KEY = "...", CREDS_IV = "..." }`. Une clé n'est prise en compte que lors de la création du secret du site ; sur un site existant, le paramètre ne change rien. Détails : le guide App_GKE, « Clés après une restauration ».

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel la charge de travail s'exécute. |
| `service_cluster_ip` | ClusterIP intra-cluster. |
| `stage_service_cluster_ips` | Mappage des ClusterIP pour les services spécifiques à l'étape (Cloud Deploy). |
| `service_external_ip` | IP externe du LoadBalancer (lorsqu'une IP statique est réservée). |
| `service_url` | URL pour accéder à LibreChat. |
| `storage_buckets` | Buckets Cloud Storage créés (inclut le bucket des uploads). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | État et canaux de surveillance. |
| `initialization_jobs` | Noms de tous les jobs de configuration ayant été exécutés. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | État et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Si le cluster et la charge de travail sont prêts. Faux lors du premier apply d'un nouveau cluster intégré — relancez l'apply pour terminer. |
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
| `mongodb_uri` | laisser la valeur par défaut (assistant `mongo:7` dans l'espace de noms) ou définir explicitement | Critique | LibreChat nécessite MongoDB. L'assistant `mongo:7` par défaut dans l'espace de noms nécessite `enable_nfs = true` pour son répertoire de données ; surcharger `mongodb_uri` par `""` lors de l'appel `LibreChat_Common` (en contournant le câblage par défaut de ce module) avec une configuration Firestore/Atlas incorrecte fait planter le pod au démarrage et ne sert aucun trafic. |
| `enable_cloudsql_volume` | `false` | Critique | Doit rester `false`. L'activation injecte un sidecar Cloud SQL Auth Proxy qui entre en conflit avec le routage de connexion propre à MongoDB. |
| `database_type` | `NONE` | Critique | Définir sur un moteur SQL provisionne une instance Cloud SQL inutilisée à un coût supplémentaire sans apporter de bénéfice à LibreChat. |
| `secret_environment_variables` (clés AI) | utiliser des secrets | Critique | Les clés de fournisseur d'IA passées en tant que `environment_variables` en clair sont visibles dans `kubectl describe pod` et les journaux d'audit GCP. Utilisez toujours des références Secret Manager. |
| `iap_oauth_client_id` / `_secret` | définir lorsque l'IAP est activé | Critique | Requis lorsque `enable_iap = true`. Si non fourni, la passerelle IAP ne parvient pas à s'initialiser et le service devient inaccessible. |
| `quota_memory_requests` / `_limits` | unités binaires | Critique | Les entiers bruts sont des octets et bloquent toute planification. |
| `registration` | `closed` sur un site existant | Élevé | Sur un site existant, il reste ouvert jusqu'à ce que vous le fermiez : toute personne disposant de l'URL peut créer un compte. |
| `enable_redis` | `true` pour le multi-réplica | Élevé | Sans Redis, les redémarrages de pods et les replannifications suppriment toutes les sessions actives et les flux SSE acheminés vers ce pod. |
| `redis_host` | point de terminaison explicite | Élevé | Requis lorsque `enable_redis = true`. S'il est vide, LibreChat ne parvient pas à se connecter à Redis au démarrage. |
| `timeout_seconds` | `600` | Élevé | Le streaming SSE pour les réponses longues de l'IA peut dépasser plusieurs minutes. Un délai d'attente insuffisant tronque les réponses en cours de route. |
| `min_instance_count` | `1` | Critique | La réduction à zéro (scale-to-zero) interrompt tous les flux SSE en cours et entraîne une latence de démarrage à froid lors de la réactivation. |
| `JWT_SECRET` (généré automatiquement) | défini une seule fois | Critique | La rotation invalide simultanément toutes les sessions actives. Planifiez la rotation pendant une fenêtre de maintenance. |
| `enable_nfs` | `true` (la valeur par défaut) avec l'assistant MongoDB par défaut | Élevé | L'assistant `mongo:7` dans l'espace de noms (le backend de base de données par défaut) monte son répertoire de données (`/data/db`) à partir du volume NFS — désactiver `enable_nfs` alors que l'assistant est actif le prive de volume à monter. Également nécessaire pour les déploiements à réplicas multiples afin que les fichiers importés ne soient pas locaux au pod. |
| `backup_schedule` | activé pour la production | Élevé | Sans cela, rien ne copie le disque partagé ou les buckets vers le bucket de sauvegarde. Lorsqu'il est activé, le MongoDB intégré est inclus dans l'archive sous forme de dump vérifié (jusqu'à 1 Go de fichiers de base de données) ; un Firestore ou un MongoDB personnel (`mongodb_uri`) n'est pas pris en charge. |
| `application_version` | version épinglée (pinned release) | Moyen | `latest` peut introduire des modifications incompatibles du schéma MongoDB ou des incompatibilités d'API lors de mises à niveau imprévues. |
| `enable_iap` / `enable_cloud_armor` | activer pour la production | Moyen | Sinon, LibreChat est directement accessible depuis l'internet public et n'est protégé que par une authentification au niveau de l'application. |
| `pdb_min_available` vs `min_instance_count` | laisser de la marge | Moyen | `1`/`1` peut bloquer les mises à niveau de nœuds (un seul pod ne peut pas être évincé). |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, trafic entrant (ingress) et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_GKE](App_GKE.md)**. La configuration de l'application spécifique à LibreChat partagée avec la variante Cloud Run est décrite dans **[LibreChat_Common](LibreChat_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : LibreChat sur GKE Autopilot](../labs/LibreChat_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase.
- [LibreChat sur Google Cloud Run](LibreChat_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [LibreChat Common — Configuration d'application partagée](LibreChat_Common.md) — la configuration partagée par les deux cibles de déploiement.
