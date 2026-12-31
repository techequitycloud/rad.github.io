---
title: "Zitadel sur GKE Autopilot"
description: "Documentation de configuration pour le déploiement de Zitadel sur GKE Autopilot avec le module RAD — variables, architecture, réseau et exploitation."
---

# Zitadel sur GKE Autopilot {#zitadel-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Zitadel_GKE.png" alt="Zitadel sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Zitadel est une plateforme open source et cloud-native de gestion des identités et des accès (IAM)
qui fournit OpenID Connect, OAuth 2.0, SAML et la gestion des utilisateurs et des organisations. Ce
module déploie Zitadel sur **GKE Autopilot** par-dessus le module socle [App_GKE](App_GKE.md),
qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Zitadel, ainsi que sur la manière de les explorer
et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs
à toutes les applications GKE — Workload Identity, ingress, autoscaling, CI/CD, Cloud
Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie
des déploiements —, consultez le [guide du module socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Zitadel sur RAD et comparaison {#what-zitadel-costs-on-rad-and-how-that-compares}

**Faire tourner des pods Zitadel sur GKE Autopilot dans votre propre projet Google Cloud coûte environ 136,37 $/mois en frais Google Cloud**, en plus de frais de module RAD uniques de 175 crédits prélevés au moment du déploiement. Zitadel nécessite une base de données PostgreSQL en arrière-plan, qui compose, avec le pod lui-même, les 136,37 $ ci-dessus. Dans un projet géré par RAD, les frais de module tombent à 157,5 crédits (10 % de moins) et le coût de fonctionnement est facturé à l'heure en crédits au lieu d'être facturé directement par Google — voir [Suspendre gratuitement](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous pour l'avantage unique d'un projet géré par RAD qu'un VPS auto-hébergé ne peut égaler —, ou consultez le [guide Cloud Run](Zitadel_CloudRun.md) pour l'alternative.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module (unique) | 175 crédits | 157,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civil UTC) gratuites puis 2 crédits chacune, et rien en cas de suppression ou de build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients constituent l'exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût de fonctionnement Google Cloud | 136,37 $/mois, facturé par Google au tarif public | ~135 crédits/jour, facturés au tarif public majoré de la marge de RAD |

**Coût de fonctionnement par défaut dans votre propre projet**

| Ressource | US$/mois (tarif public Google, us-central1) |
|---|---|
| Pod GKE Autopilot, 2 vCPU / 4 Go | 79,35 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, SSD de 10 Go | 51,02 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ |
| Frais de gestion du cluster GKE | partagés entre chaque application GKE du projet ; 0 $ s'il s'agit de votre unique cluster, sinon ~73 |
| **Total** | **136,37 $** |

*Les frais de gestion du cluster GKE sont exclus du total ci-dessus car ils sont partagés entre toutes les applications GKE du projet — 0 $ s'il s'agit de la seule, sinon environ 73 $/mois répartis entre le nombre d'applications que vous exécutez.*

### Comparaison {#how-it-compares}

- ZITADEL, l'éditeur à l'origine de ce projet open source, vend également une version cloud hébergée : sa [page de tarification](https://zitadel.com/pricing) (consultée le 8 octobre 2026) indique un palier Gratuit à 0 $/mois pour un maximum de 100 utilisateurs actifs quotidiens (DAU) et un palier Pro à 100 $/mois pour un maximum de 25 000 utilisateurs actifs quotidiens, avec un tarif sur mesure Enterprise au-delà.
- Pour un petit déploiement (quelques applications internes, bien en deçà de 100 DAU), le palier gratuit de ZITADEL Cloud l'emporte sur le coût de fonctionnement de 136,37 $/mois de RAD en termes de trésorerie ; le module RAD devient la meilleure option dès lors que vous souhaitez votre propre instance Postgres dédiée, un contrôle total de l'infrastructure ou une utilisation dépassant le plafond de DAU du palier gratuit sans facture SaaS récurrente.
- Une alternative sur VPS nu fonctionne également : une instance GCP Compute Engine e2-standard-2 (2 vCPU / 8 Go) à environ 49 $/mois, ou une machine de taille similaire chez Hetzner / DigitalOcean à environ 24 $/mois, peut auto-héberger Zitadel et Postgres ensemble — moins cher que RAD en termes de trésorerie, sans bénéficier des sauvegardes gérées, des correctifs ou de la surveillance fournis par RAD.

### Suspendre gratuitement : supprimer un projet géré par RAD, le restaurer lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

C'est l'avantage phare d'un projet géré par RAD, et cela ne coûte rien tant qu'il est suspendu.
Supprimer un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer
purement et simplement le projet — il s'agit de la suppression logique (soft delete) récupérable de 30 jours propre à Google. Contrairement à la suppression d'un module unique, cela ne supprime **pas** Cloud SQL, une machine virtuelle ou une ressource de calcul une par une : tout le projet s'arrête simplement, et rien n'est facturé pendant cette période d'attente, la facturation étant déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; on ne peut donc pas compter sur la restauration comme moyen infaillible de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, réalisable dans les 30 jours et uniquement par le propriétaire du projet, demande à Google de restaurer le
projet et rattache son compte de facturation, puis vous invite à exécuter un apply sur chaque déploiement pour
confirmer que tout est revenu en place. Rien n'ayant été individuellement détruit, cet apply constate que les
mêmes ressources sont déjà présentes — il s'agit d'une vérification et non d'un rebuild, et un apply ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Ce que cela implique : vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez le
restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement —, et la restauration est traitée comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours couvrir le seuil minimum du palier (100 crédits pour le palier bac à sable utilisé pour la plupart des études et démonstrations conviennent). Google indique que la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.

Un réel inconvénient : les sauvegardes nocturnes sont écrites dans un seau (bucket) à l'intérieur du projet, et ce seau ne conserve
les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module), ne comptez donc
pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si
vous avez personnalisé Zitadel et souhaitez conserver ce travail, copiez une sauvegarde en dehors (vers Google Drive ou un seau
extérieur au projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable,
cela n'a pas d'importance.

### Ne payer que pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois les 30 jours écoulés sur un projet géré par RAD, il n'y a pas de pause gratuite —
la suppression supprime définitivement les ressources, et ramener Zitadel implique un redéployement
partant de zéro. Cela coûte 175 crédits (les frais de module ; les builds sont inclus).

La suppression ne permet de faire des économies que si Zitadel devait autrement rester inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son propre coût de fonctionnement — pour Zitadel, cela représente environ 4 jours ou plus.
La majeure partie de ce coût de fonctionnement provient généralement de la base de données — elle ne s'arrête que lorsque plus rien d'autre dans le projet ne l'utilise, de sorte que supprimer cette application alors qu'une autre partage le projet n'économise que sa propre part de calcul.

Préservez d'abord les données : les sauvegardes nocturnes vont dans un seau à l'intérieur du déploiement et sont supprimées avec lui,
pensez donc à copier la dernière sauvegarde en dehors avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

Sessions de lab, pour la formation : un formateur lance une session pour une classe. Chaque participant obtient
l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans le cadre d'un quota défini par
le formateur. Alternativement, le formateur construit un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque emplacement, soit chaque participant paie pour le sien.
Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.

Environnements gérés, pour les cabinets de conseil : un partenaire exécute l'application pour un client à partir d'un
portefeuille isolé qu'il alimente, et règle directement avec le client. Si le portefeuille s'épuise,
la facturation s'interrompt et les données sont conservées, de sorte que personne ne reçoit de facture inattendue. À la fin, le
partenaire remet le projet et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 monnaies, notamment XAF, XOF, NGN, GHS, KES et ZAR,
par carte, virement bancaire ou mobile money.

**Sources (8 octobre 2026) :** prix publics de l'API Google Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les propres tarifs de RAD et les estimations de crédits journaliers ; [documentation Google sur la suppression et la restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les affirmations concernant la pause et la restauration. Prix ZITADEL Cloud tirés de [zitadel.com/pricing](https://zitadel.com/pricing), vérifiés le 8 octobre 2026.

## 1. Vue d'ensemble {#1-overview}

Zitadel s'exécute comme une application web Go unique. Le déploiement connecte un ensemble ciblé
de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pods Go, 2 vCPU / 4 Go par défaut, mise à l'échelle horizontale automatique |
| Base de données | Cloud SQL pour PostgreSQL 15 | Obligatoire — Zitadel ne prend en charge que PostgreSQL ; MySQL est rejeté lors de l'apply |
| Stockage d'objets | Cloud Storage | Un seau provisionné automatiquement (usage opérateur ; l'état principal réside dans Postgres) |
| Cache & file d'attente | Aucun | Zitadel stocke tout son état dans PostgreSQL — pas de Redis, pas de file d'attente |
| Secrets | Secret Manager | `ZITADEL_MASTERKEY` généré automatiquement, mot de passe administrateur initial et mot de passe de base de données |
| Ingress | Cloud Load Balancing | LoadBalancer externe avec affinité `ClientIP` ; domaine personnalisé optionnel + certificat géré |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL est obligatoire.** `database_type = POSTGRES_15` par défaut ; une règle de
  validation lors de l'apply rejette MySQL et tout moteur autre que Postgres. PostgreSQL 13/14 sont également
  acceptés.
- **`ZITADEL_MASTERKEY` est généré automatiquement et immuable.** Il fait exactement 32
  octets et chiffre toutes les données sensibles au repos. **Ne le faites jamais pivoter après le premier démarrage** —
  cela rendrait illisibles les données chiffrées précédemment (secrets clients, matériel de clés).
- **Zitadel exécute sa propre configuration et ses migrations.** Le conteneur exécute d'abord
  `zitadel init` et `zitadel setup`, qui créent le schéma et appliquent les migrations
  de manière idempotente au premier démarrage — il n'y a pas de job de migration séparé.
- **Un administrateur de première instance est créé au premier démarrage.** L'organisation `ZITADEL` et l'administrateur humain
  `zitadel-admin` sont initialisés avec un mot de passe généré provenant de Secret Manager
  (`PASSWORDCHANGEREQUIRED = false`), vous permettant de vous connecter immédiatement.
- **HTTP/2 avec TLS terminé en amont.** `ZITADEL_EXTERNALSECURE = true`,
  `ZITADEL_EXTERNALPORT = 443`, `ZITADEL_TLS_ENABLED = false`. Zitadel sert du HTTP/2 en clair
  sur le port 8080 et fait confiance au LoadBalancer GKE pour terminer TLS sur `:443`. Définissez
  `container_protocol = "h2c"` si vous avez besoin de HTTP/2 de bout en bout pour les clients de l'API gRPC.
- **`ZITADEL_EXTERNALDOMAIN` doit être défini pour l'accès externe.** Sur GKE, le point d'entrée
  le déduit de l'URL de service injectée, qui correspond à l'adresse interne au cluster ; derrière une
  adresse IP externe ou un domaine personnalisé, vous devez remplacer `ZITADEL_EXTERNALDOMAIN` par l'hôte
  public (voir le tableau des pièges) sous peine de casser les redirections OIDC et de la Console.
- **L'affinité de session est `ClientIP`.** Les requêtes d'un même client restent sur le même
  pod — ce qui est utile pour le flux de session de l'interface de la Console.
- **Un minimum de 1 réplica est maintenu** (GKE ne prend pas en charge la mise à l'échelle à zéro) avec
  `max_instance_count = 5` ; une IP externe statique est réservée par défaut afin que l'adresse
  survive aux redéploiements.
- **Le NFS est désactivé par défaut.** Zitadel conserve tout son état dans PostgreSQL et n'écrit jamais
  sur le point de montage (`enable_nfs = false`).

---

## 2. Services Google Cloud & comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Zitadel {#a-gke-autopilot--the-zitadel-workload}

Les pods Zitadel sont planifiés sur Autopilot, qui facture le processeur et la mémoire réellement
demandés par les pods. Le composant Horizontal Pod Autoscaler dimensionne le déploiement entre les nombres
minimum et maximum de réplicas. Un sidecar Cloud SQL Auth Proxy s'exécute aux côtés du conteneur.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Zitadel pour afficher les pods,
  les révisions et les événements. Kubernetes Engine → Services & Ingress affiche l'IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> -c zitadel --tail=100
  kubectl logs -n "$NAMESPACE" deploy/<service-name> -c zitadel | grep cloud-entrypoint
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail (Deployment
ou StatefulSet) sont gérés.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Zitadel stocke toutes les données de l'application (organisations, utilisateurs, projets, applications,
sessions, clés) dans une instance Cloud SQL pour PostgreSQL 15 gérée. Les pods y accèdent
de manière privée via le sidecar **Cloud SQL Auth Proxy** sur `127.0.0.1` ; aucune IP publique n'est
exposée. Lors du premier déploiement, un job d'initialisation crée la base de données de l'application et un
rôle avec `CREATEDB`/`CREATEROLE` ; Zitadel crée ensuite son propre schéma via
`start-from-init`.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT" --filter="name~zitadel"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, le nom de la base de données, l'utilisateur et le secret Secret Manager contenant le
mot de passe apparaissent tous dans les [Sorties](#5-outputs). Pour le modèle de connexion,
les sauvegardes automatisées et la rotation des mots de passe, consultez [App_GKE](App_GKE.md).

### C. Cloud Storage {#c-cloud-storage}

Un seau **Cloud Storage** est provisionné automatiquement (la prévention de l'accès public est activée),
et le compte de service de la charge de travail se voit accorder l'accès. Zitadel conserve son état
principal dans PostgreSQL, de sorte que le seau est disponible pour un usage opérateur. Des seaux supplémentaires peuvent
être déclarés via `storage_buckets`.

- **Console :** Cloud Storage → Buckets (Seaux).
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<bucket>/          # bucket name is in the Outputs
  ```

Consultez [App_GKE](App_GKE.md) pour les options CMEK et les montages GCS Fuse.

### D. Secret Manager {#d-secret-manager}

Deux secrets sont générés automatiquement et stockés dans Secret Manager : `ZITADEL_MASTERKEY`
(chiffre toutes les données au repos) et le mot de passe administrateur initial (initialise l'humain de première instance au démarrage). Ils sont transmis au pod via le pilote Secret Store CSI. Le
mot de passe de la base de données est géré séparément par le module socle.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~zitadel"
  # Read the initial admin password to log in the first time:
  gcloud secrets versions access latest \
    --secret="secret-<resource_prefix>-zitadel-admin-password" --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour l'intégration et la rotation de Secret Store CSI, et
[Zitadel_Common](Zitadel_Common.md) pour la criticité de la clé maîtresse (masterkey). Notez que
la CRD GKE SecretSync rejette `__` dans les clés synchronisées — les clés secrètes de Zitadel
(`ZITADEL_MASTERKEY`, `ZITADEL_FIRSTINSTANCE_ORG_HUMAN_PASSWORD`) utilisent des
tirets bas simples et ne sont pas affectées.

### E. Réseau & ingress {#e-networking--ingress}

Par défaut, la charge de travail est exposée via une IP Cloud Load Balancing externe avec une
adresse statique réservée. Un domaine personnalisé avec un certificat géré par Google peut être
activé. Comme Zitadel sert gRPC et REST sur HTTP/2, définissez `container_protocol = "h2c"`
pour du HTTP/2 de bout en bout lorsque cela est nécessaire.

- **Console :** Network services (Services réseau) → Load balancing (Équilibrage de charge) ; VPC network (Réseau VPC) → IP addresses (Adresses IP).
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails des adresses IP statiques.

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

La sortie standard et l'erreur standard (stdout/stderr) des pods sont acheminées vers Cloud Logging ; les métriques GKE et Cloud SQL sont acheminées vers Cloud Monitoring. Des tests de disponibilité et des politiques d'alerte facultatifs sont disponibles. Les
lignes de journal `[cloud-entrypoint]` indiquent le mode SSL de la base de données résolu et le domaine externe.

- **Console :** Logging → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards (Tableaux de bord) / Alerting (Alertes).
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Zitadel {#3-zitadel-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation exécute `db-init.sh` en utilisant
  `postgres:15-alpine`. Il se connecte via le sidecar Cloud SQL Auth Proxy et
  crée de manière idempotente la base de données de l'application et un rôle avec `LOGIN CREATEDB
  CREATEROLE`, accorde les privilèges sur la base de données et le schéma `public`, puis indique au
  proxy de s'arrêter pour que le pod de job se termine. Le job peut être reléssé en toute sécurité et ne
  crée **pas** le schéma de Zitadel — Zitadel s'en charge lui-même.
- **Configuration et migrations au démarrage.** Le conteneur exécute `zitadel init` et `zitadel setup` avant
  `zitadel start` : ils créent le schéma et appliquent les migrations de manière idempotente à chaque démarrage. La mise à niveau de
  la version de l'application applique les modifications de schéma sans étape de migration séparée.
- **Version 4, avec les pages de connexion intégrées à Zitadel.** Le module installe la version 4 et conserve
  ses pages de connexion intégrées (`/ui/login`). Les pages plus récentes de Zitadel, "Login V2", nécessitent un second
  service que le module n'installe pas, n'activez donc pas la fonctionnalité `loginV2` dans la
  Console : la connexion mènerait alors vers une page absente.
- **Mise à jour d'un site depuis la version 2 ou 3.** `application_version = "latest"` installe la version 4 sur un nouveau
  site uniquement. Un site existant reste sur sa version majeure (`v2.71.19` ou `v3.4.15`), et le plan le
  précise. Pour le faire évoluer, effectuez une sauvegarde, puis définissez `application_version` sur `v4.23.2`. Ensuite,
  `latest` le maintient sur la version 4. Chaque mise à jour demande à la fois le libellé `zitadel-major` sur le secret contenant la
  clé maîtresse et le site en cours d'exécution de concorders. S'ils sont en désaccord, ou si aucun ne donne de réponse, `latest` est refusé et vous devez nommer
  la version. C'est également le cas après une migration vers la version 4 qui a échoué : le libellé indique `to-4` jusqu'à ce qu'une mise à jour ait
  vu la version 4 servir le site.
  Zitadel ne prend cela en charge qu'au travers de la version 3.4, de sorte que le conteneur exécute d'abord les
  étapes de base de données de la version 3.4, une seule fois, puis démarre la version 4 ; vous n'avez pas besoin d'installer la version 3.4 vous-même.
  Les utilisateurs, projets et applications sont conservés. Tout le monde devra peut-être se reconnecter une fois de plus,
  car la version 4 signe ses jetons avec de nouvelles clés
  ([avis de Zitadel](https://zitadel.com/docs/support/advisory/a10017)). Il n'y a pas de retour possible vers la
  version 2 autrement qu'en restaurant une sauvegarde, veillez donc à en faire une au préalable.
- **Licence.** Depuis la version 3, Zitadel est sous licence AGPL 3.0 (la version 2 était sous licence Apache 2.0). L'exécuter
  sans modification ne vous impose rien ; quiconque modifie son code et le propose à des tiers via un réseau
  doit leur proposer le code modifié.
- **`ZITADEL_MASTERKEY` est immuable après le premier démarrage.** Il est généré une seule fois (exactement
  32 octets) et écrit dans Secret Manager. Le modifier rend illisibles toutes les données
  chiffrées précédemment. Ne le touchez que dans le cadre d'une migration planifiée et maîtrisée.
- **Administrateur du premier lancement.** Connectez-vous avec le nom de connexion complet `zitadel-admin@zitadel.<external domain>` (sur un
  site sans domaine propre, il s'agit de l'hôte de son adresse ; le nom court seul renvoie "User could not be
  found") et le mot de passe
  provenant de Secret Manager :
  ```bash
  gcloud secrets versions access latest \
    --secret="secret-<resource_prefix>-zitadel-admin-password" --project "$PROJECT"
  ```
  Créez ensuite un véritable administrateur, désactivez ou restreignez le compte initialisé, et configurez vos
  organisations, projets et applications OIDC/SAML dans la Console.
- **Le domaine externe doit correspondre à l'hôte du navigateur.** L'émetteur (issuer) OIDC et les URI de redirection
  de la Console sont construits à partir de `ZITADEL_EXTERNALDOMAIN`. Sur GKE, le point d'entrée le déduit
  de l'URL de service injectée (interne au cluster), de sorte que pour un accès externe, vous **devez** définir
  `ZITADEL_EXTERNALDOMAIN` (via `environment_variables`) sur l'hôte de l'IP du LoadBalancer ou
  sur le domaine personnalisé — sinon les connexions et l'échange de jetons échoueront. Mettez à jour un
  déploiement en cours d'exécution si l'IP a été attribuée après le déploiement :
  ```bash
  kubectl set env deploy/<service-name> -n "$NAMESPACE" \
    ZITADEL_EXTERNALDOMAIN=zitadel.example.com
  ```
- **Chemin de santé (health path).** Les sondes de démarrage, de vivacité et de disponibilité (readiness) ciblent `/debug/healthz` — un
  point de terminaison `200` non authentifié. Prévoyez environ 7 à 8 minutes au premier démarrage pour l'installation et les migrations.
- **Inspecter la configuration en cours d'exécution / les jobs :**
  ```bash
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -c zitadel -- env | grep ZITADEL_
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres
spécifiques ou notables pour Zitadel sont répertoriés ; chaque autre entrée est héritée du module socle
[App_GKE](App_GKE.md) avec son comportement et ses valeurs par défaut standard.

### Groupe 1 — Projet & Identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | Adresses électroniques ayant accès au projet et recevant les alertes de surveillance. |
| `resource_labels` | `{}` | Libellés appliqués à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `zitadel` | Nom de base des ressources. Ne le modifiez pas après le premier déploiement. |
| `application_display_name` | `Zitadel` | Nom explicite affiché dans la Console. |
| `application_version` | `latest` | Tag de l'image Zitadel. `latest` est la version `v4.23.2` épinglée pour un nouveau site ; un site existant reste sur sa version majeure. |

### Groupe 4 — Exécution & Mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `custom` | Zitadel est un build personnalisé léger À PARTIR de l'image ghcr — laissez sur `custom`. |
| `container_resources` | `{ cpu_limit = "2000m", memory_limit = "4Gi" }` | CPU / mémoire par pod. |
| `container_port` | `8080` | Zitadel sert gRPC + REST sur HTTP/2 sur le port 8080. |
| `container_protocol` | `http1` | Définissez `h2c` pour du HTTP/2 de bout en bout vers les clients de l'API gRPC. |
| `min_instance_count` | `1` | Nombre minimum de réplicas ; GKE maintient ≥ 1 (pas de mise à l'échelle à zéro). |
| `max_instance_count` | `5` | Nombre maximum de réplicas ; peut être augmenté en toute sécurité — tout l'état réside dans PostgreSQL. |
| `enable_cloudsql_volume` | `true` | Sidecar Cloud SQL Auth Proxy (garder `true` sur GKE). |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image construite dans Artifact Registry. |
| `timeout_seconds` | `300` | Durée maximale des requêtes. |

### Groupe 5 — Variables d'environnement & Secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres `ZITADEL_*` supplémentaires — définissez `ZITADEL_EXTERNALDOMAIN` ici pour l'accès externe. Les valeurs de base pour la base de données, TLS et la clé maîtresse sont définies automatiquement. |
| `secret_environment_variables` | `{}` | Table de correspondance entre variable d'env et nom de secret Secret Manager (évitez `__` dans les clés). |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence des notifications de rotation. **N'activez pas la rotation de la clé maîtresse.** |

### Groupe 6 — Backend GKE & Cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | LoadBalancer externe pour la Console et les points de terminaison OIDC. |
| `workload_type` | `null` → Deployment | Deployment sans état (stateless) ; Zitadel conserve tout son état dans PostgreSQL. |
| `session_affinity` | `ClientIP` | Routage persistant pour le flux de session de l'interface de la Console. |
| `namespace_name` | `""` (généré automatiquement) | Espace de noms Kubernetes pour la charge de travail. |
| `termination_grace_period_seconds` | `60` | Secondes à attendre après SIGTERM avant SIGKILL. |
| `enable_network_segmentation` | `false` | Créer des ressources NetworkPolicy Kubernetes. |

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` (désactivé) | Inutile — Zitadel stocke tout son état dans PostgreSQL et non sur disque. |

### Groupe 9 — Politiques de fiabilité {#group-9--reliability-policies}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protéger la disponibilité lors des mises à niveau de nœuds. |
| `pdb_min_available` | `1` | Nombre minimum de pods disponibles lors des perturbations volontaires. |

### Groupe 10 — Observabilité & Santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/debug/healthz`, délai de 60s | Sonde de démarrage (startup). Prévoyez environ 7 à 8 minutes au premier démarrage. |
| `liveness_probe` | HTTP `/debug/healthz`, délai de 60s | Sonde de vivacité (liveness). |
| `uptime_check_config` | _(défini)_ | Test de disponibilité Cloud Monitoring optionnel. |
| `alert_policies` | `[]` | Politiques d'alerte sur métriques optionnelles. |

### Groupe 11 — Jobs & Tâches planifiées {#group-11--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour utiliser le job `db-init` intégré. |
| `cron_jobs` | `[]` | Non utilisé — Zitadel n'a pas de tâches périodiques planifiées par la plateforme. |
| `additional_services` | `[]` | Sidecars ou services d'assistance (aucun requis pour Zitadel). |

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | Désactivé par défaut : Zitadel repose entièrement sur PostgreSQL et n'écrit jamais sur le point de montage. |
| `nfs_mount_path` | `/opt/zitadel/storage` | Chemin de montage à l'intérieur du conteneur (inutilisé). |

### Groupe 14 — Cloud Storage & Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Créer le ou les seaux GCS déclarés. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Un seau `data` est déclaré par défaut ; étendez la liste pour des seaux supplémentaires. |
| `gcs_volumes` | `[]` | Montages de volumes GCS Fuse via le pilote CSI. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(défini)_ | Politique de nettoyage d'Artifact Registry. |

### Groupe 15 — Redis {#group-15--redis}

Zitadel n'utilise pas Redis (tout l'état réside dans PostgreSQL). `enable_redis` prend par défaut
la valeur `false` et doit rester désactivé ; les entrées `redis_*` sont inactives pour ce module.

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | PostgreSQL uniquement (13/14/15). MySQL est rejeté lors de l'apply. |
| `application_database_name` | `zitadel` | Nom de la base de données PostgreSQL. Immuable après le premier déploiement. |
| `application_database_user` | `zitadel` | Utilisateur de la base de données de l'application (auquel sont accordés `CREATEDB`/`CREATEROLE`). Immuable après le premier déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré. |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | désactivé | Rotation du mot de passe de la base de données sans interruption (zero-downtime). |

### Groupe 17 — Sauvegarde & Maintenance {#group-17--backup--maintenance}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Expression cron des sauvegardes Cloud SQL automatisées (UTC). |
| `backup_retention_days` | `7` | Rétention ; augmentez à 30–90 pour la production ou la conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | options de restauration | Restaurer à partir d'une sauvegarde lors du déploiement. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site dans lequel vous restaurez : les clés du site qui a réalisé la sauvegarde. Voir ci-dessous. |

**Clés après une restauration.** Une partie de ce que cette application conserve est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` l'indique) — `ZITADEL_MASTERKEY` : tout ce que Zitadel chiffre (clés de signature, secrets des fournisseurs de connexion et des applications, secrets d'authentification multifacteur). Cela ne figure pas dans une sauvegarde. Chaque sauvegarde consigne son empreinte, et une restauration dans un site doté d'une autre clé s'interrompt avant de modifier quoi que ce soit et indique la marche à suivre. Conservez la valeur là où vous conservez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et transmettez-la au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { ZITADEL_MASTERKEY = "..." }`. Une clé n'est capturée qu'au moment de la création du secret du site ; sur un site existant, le paramètre ne modifie rien. **Une sauvegarde de la version 2 ou 3 que vous restaurez dans un nouveau site sur `latest` aboutit sur la version 4** ; le site d'origine de la sauvegarde n'est pas touché. Pour rester sur l'ancienne version, indiquez-la dans `application_version` lors du premier déploiement. Détails : le guide App_GKE, section « Clés après une restauration ».

### Groupe 19 — Domaine personnalisé, IP statique & Réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionner un Ingress pour les noms d'hôtes personnalisés et un certificat géré (une passerelle (Gateway) avec une IP statique est provisionnée automatiquement). N'oubliez pas de configurer `ZITADEL_EXTERNALDOMAIN` pour que cela corresponde. |
| `application_domains` | `[]` | Noms d'hôtes à desservir. |
| `reserve_static_ip` | `true` | IP externe stable lors des redéploiements. |

### Groupe 20 — Identity-Aware Proxy (IAP) {#group-20--identity-aware-proxy-iap}

> **Avertissement :** L'activation d'IAP nécessite une authentification d'identité Google pour **toutes** les requêtes
> entrantes, y compris les clients OIDC/machine et les points de terminaison de jetons. N'activez IAP que pour une
> console entièrement privée.

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Exiger une connexion Google devant Zitadel. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Personnes autorisées à accéder. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Requis lorsque IAP est activé (sensible). |

> Une personne autorisée à accéder à une application protégée par IAP franchit également l'authentification Google des autres applications protégées par IAP dans le même projet :
> n'en prévoyez qu'une par projet, ou les mêmes personnes pour toutes. Plus de détails dans [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Groupe 21 — Cloud Armor {#group-21--cloud-armor}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attacher une politique Cloud Armor (WAF) au backend de l'Ingress. |
| `admin_ip_ranges` | `[]` | Plages CIDR bénéficiant d'un accès privilégié. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend de l'Ingress GKE. |

### Groupe 22 — VPC Service Controls & Journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | Plages CIDR du niveau d'accès / mode simulation (dry-run). |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés (Cloud Audit Logs). |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

---

---
title: Zitadel_GKE
description: Déployer et configurer Zitadel sur Google Kubernetes Engine (GKE) avec ce module RAD.
sidebar_label: Zitadel_GKE
---
<!-- translated-from: docs/modules/Zitadel_GKE.md @ 2ea88681 sha256:1de8d0bc8eac -->

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel la charge de travail s'exécute. |
| `service_cluster_ip` | Adresse ClusterIP intra-cluster. |
| `stage_service_cluster_ips` | Correspondance des ClusterIP pour les services spécifiques à chaque environnement (stage). |
| `service_external_ip` | IP externe du LoadBalancer (quand une IP statique est réservée). |
| `service_url` | URL pour accéder à Zitadel. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` | Nom de la base de données de l'application. |
| `database_user` | Utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (127.0.0.1 via l'Auth Proxy) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut et canaux de surveillance. |
| `initialization_jobs` / `db_import_job` | Noms des jobs de configuration (`db-init`) et (optionnel) d'importation. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails de la CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub pour la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Statut des journaux d'audit et de CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (nom d'utilisateur : zitadel-admin). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment du plan — un `database_type` non-Postgres, `enable_cloudsql_volume` avec `database_type = NONE`, IAP sans identifiants OAuth, `min_instance_count > max_instance_count`, Redis activé sans hôte résoluble, un `redis_port`/`backup_retention_days` hors limites, et `quota_memory_*` sans suffixe d'unité binaire. Une configuration non valide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment du apply ou à l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `ZITADEL_MASTERKEY` (généré automatiquement) | Ne jamais faire pivoter après le premier démarrage | Critique | Faire pivoter cette valeur rend illisible de manière permanente toutes les données précédemment chiffrées (secrets clients, matériel de clés). |
| `database_type` | `POSTGRES_15` | Critique | Zitadel prend uniquement en charge PostgreSQL ; MySQL ou un autre SGBD est rejeté au moment du plan, et un moteur incorrect empêche le démarrage. |
| `application_database_name` / `application_database_user` | À définir une seule fois | Critique | Immuable après le premier déploiement ; renommer recrée la base de données ou le rôle et détruit toutes les données d'identité. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | Activer cette option sans source de sauvegarde valide fait échouer le job d'importation. |
| `ZITADEL_EXTERNALDOMAIN` | Définir sur l'hôte externe | Critique | Sur GKE, la valeur par défaut est l'URL intra-cluster ; pour un accès externe, vous devez configurer l'hôte de l'IP du LoadBalancer ou un domaine personnalisé, sinon l'émetteur OIDC et les redirections de la console échoueront et toutes les connexions seront impossibles. |
| `enable_cloudsql_volume` | `true` | Élevé | Le sidecar Auth Proxy est requis pour la connectivité à PostgreSQL ; le désactiver alors qu'une base de données est configurée est bloqué par une règle de validation au moment du plan. |
| `min_instance_count` | `1` | Élevé | GKE exige un minimum ≥ 1 ; la règle de validation rejette les valeurs non valides. Conserver 1 garantit que l'IdP reste toujours joignable. |
| `enable_iap` | Uniquement pour les consoles privées | Élevé | IAP bloque toutes les requêtes non authentifiées, y compris les clients OIDC/machine et les points de terminaison de jetons. |
| `session_affinity` | `ClientIP` | Élevé | Sans affinité de session (stickiness), les sessions de l'interface de la Console peuvent basculer entre les pods en plein milieu d'un parcours. |
| `container_port` | `8080` | Élevé | Zitadel écoute sur le port 8080 ; un port incorrect empêche la charge de travail d'atteindre l'état Ready. |
| `quota_memory_requests` / `_limits` | Unités binaires (`4Gi`, `8192Mi`) | Critique | Les nombres entiers bruts sont interprétés comme des octets et bloquent la planification de tous les pods dans l'espace de noms. |
| `application_version` | Épingler (pin) une version | Élevé | `latest` reste sur la version majeure du site ; nommer une version 4 sur un site en version 2 ou 3 modifie définitivement sa base de données, faites donc une sauvegarde au préalable. |
| `enable_nfs` | `false` (inutilisé) | Faible | Désactivé par défaut ; Zitadel ne stocke aucun état sur disque, l'activer ne fait donc que gaspiller un montage NFS. |
| `enable_pod_disruption_budget` | `true` | Moyen | Désactiver cette option permet à GKE d'évacuer tous les pods simultanément pendant la maintenance. |
| `backup_retention_days` | `7` (augmenter pour la production) | Moyen | Trop court pour la conservation des données d'identité exigée par la conformité. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_GKE](App_GKE.md)**. La configuration de l'application spécifique à Zitadel, partagée avec la variante Cloud Run, est décrite dans **[Zitadel_Common](Zitadel_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Zitadel sur GKE Autopilot](../labs/Zitadel_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Zitadel sur Google Cloud Run](Zitadel_CloudRun.md) — la même application sur Cloud Run, pour les cas où vous avez besoin de l'autre cible de déploiement.
- [Zitadel Common — Configuration d'application partagée](Zitadel_Common.md) — la configuration partagée par les deux cibles de déploiement.
